/**
 * Sending from a server key (resolver, setup, faucet): build, sign, send, then poll the signature
 * status until it is confirmed. Polling needs only the HTTP RPC, no websocket.
 */
import {
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  type Instruction,
  type KeyPairSigner,
  pipe,
  type Rpc,
  type Signature,
  type SolanaRpcApi,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type TransactionSigner,
} from "@solana/kit";

export type SolanaRpc = Rpc<SolanaRpcApi>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A transaction that landed with an error, or never landed before its blockhash expired. */
export class TransactionFailedError extends Error {
  constructor(
    message: string,
    readonly signature: Signature,
  ) {
    super(message);
    this.name = "TransactionFailedError";
  }
}

/**
 * A v0 transaction message from instructions, for a wallet to sign. The web passes the wallet's
 * signer as `feePayer` and a fresh blockhash from `getLatestBlockhash`.
 */
export function buildTransactionMessage(
  feePayer: TransactionSigner,
  instructions: readonly Instruction[],
  latestBlockhash: { blockhash: string; lastValidBlockHeight: bigint },
) {
  return pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        latestBlockhash as Parameters<typeof setTransactionMessageLifetimeUsingBlockhash>[0],
        m,
      ),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
}

/**
 * Signs with every signer the instructions carry, sends, and waits for `confirmed`. Throws
 * TransactionFailedError if the transaction fails on chain or expires; a simulation failure
 * throws the RPC's error, which carries the program logs.
 */
export async function sendInstructions(
  rpc: SolanaRpc,
  feePayer: TransactionSigner,
  instructions: readonly Instruction[],
  options: { pollMs?: number } = {},
): Promise<Signature> {
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const signed = await signTransactionMessageWithSigners(
    buildTransactionMessage(feePayer, instructions, latest),
  );
  const signature = getSignatureFromTransaction(signed);
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), {
      encoding: "base64",
      preflightCommitment: "confirmed",
    })
    .send();
  // One status call per poll; the block height (for expiry) only every fifth poll, to spare the RPC.
  for (let poll = 1; ; poll++) {
    await sleep(options.pollMs ?? 1000);
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const status = value[0];
    if (status?.err) {
      throw new TransactionFailedError(
        `transaction ${signature} failed: ${JSON.stringify(status.err, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`,
        signature,
      );
    }
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return signature;
    }
    if (poll % 5 === 0) {
      const height = await rpc.getBlockHeight({ commitment: "confirmed" }).send();
      if (height > latest.lastValidBlockHeight) {
        throw new TransactionFailedError(`transaction ${signature} expired`, signature);
      }
    }
  }
}

/**
 * A signer from a keypair file's JSON array ("[12,34,...]"). The error never repeats the input,
 * so a malformed secret is not written to a log.
 */
export async function signerFromKeypairJson(json: string): Promise<KeyPairSigner> {
  let bytes: Uint8Array;
  try {
    const parsed: unknown = JSON.parse(json);
    if (
      !Array.isArray(parsed) ||
      parsed.length !== 64 ||
      !parsed.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    ) {
      throw new Error();
    }
    bytes = Uint8Array.from(parsed as number[]);
  } catch {
    throw new Error("keypair is not a JSON array of 64 bytes");
  }
  try {
    return await createKeyPairSignerFromBytes(bytes);
  } catch {
    throw new Error("keypair bytes are not a valid ed25519 keypair");
  }
}
