import { buildTransactionMessage } from "@holyfake/client";
import {
  address,
  compileTransaction,
  createNoopSigner,
  getBase58Decoder,
  getBase64Decoder,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  type Instruction,
  type Signature,
  type TransactionSigner,
} from "@solana/kit";
import { rpc } from "./chain";

/** The connected wallet, reduced to the one signing path it offers. */
export type WalletSigner =
  | { address: string; mode: "sign"; sign: (transaction: Uint8Array) => Promise<Uint8Array> }
  | {
      address: string;
      mode: "signAndSend";
      signAndSend: (transaction: Uint8Array) => Promise<Uint8Array>;
    };

/** The simulation refused the transaction; the wallet was never asked. */
export class SimulationFailed extends Error {
  constructor(
    readonly err: unknown,
    readonly logs: readonly string[],
  ) {
    super("simulation failed");
    this.name = "SimulationFailed";
  }
}

/** The transaction landed and failed. */
export class TransactionFailed extends Error {
  constructor(readonly err: unknown) {
    super("transaction failed");
    this.name = "TransactionFailed";
  }
}

/** The blockhash expired before the transaction was confirmed. */
export class TransactionExpired extends Error {
  constructor() {
    super("transaction expired");
    this.name = "TransactionExpired";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Build, simulate, sign, send and confirm. The simulation runs before the wallet opens, so a
 * transaction that would fail (price moved, not enough USDC or SOL, market closed) never asks
 * for a signature. `build` gets a stand-in signer with the wallet's address: the wallet signs the
 * compiled bytes itself.
 */
export async function signAndConfirm(
  signer: WalletSigner,
  build: (user: TransactionSigner) => Promise<Instruction[]>,
): Promise<Signature> {
  const user = createNoopSigner(address(signer.address));
  const instructions = await build(user);
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const transaction = compileTransaction(buildTransactionMessage(user, instructions, latest));
  const wire = getBase64EncodedWireTransaction(transaction);

  const { value: simulation } = await rpc
    .simulateTransaction(wire, {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash: true,
      commitment: "confirmed",
    })
    .send();
  if (simulation.err) throw new SimulationFailed(simulation.err, simulation.logs ?? []);

  const bytes = new Uint8Array(getTransactionEncoder().encode(transaction));
  let signature: Signature;
  if (signer.mode === "signAndSend") {
    signature = getBase58Decoder().decode(await signer.signAndSend(bytes)) as Signature;
  } else {
    const signed = await signer.sign(bytes);
    signature = getSignatureFromTransaction(getTransactionDecoder().decode(signed));
    await rpc
      .sendTransaction(
        getBase64Decoder().decode(signed) as Parameters<typeof rpc.sendTransaction>[0],
        {
          encoding: "base64",
          preflightCommitment: "confirmed",
        },
      )
      .send();
  }

  // One status read a second; the expiry check only every fifth poll, to go easy on the public RPC.
  for (let poll = 1; ; poll++) {
    await sleep(1_000);
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const status = value[0];
    if (status?.err) throw new TransactionFailed(status.err);
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return signature;
    }
    if (poll % 5 === 0) {
      const height = await rpc.getBlockHeight({ commitment: "confirmed" }).send();
      if (height > latest.lastValidBlockHeight) throw new TransactionExpired();
    }
  }
}
