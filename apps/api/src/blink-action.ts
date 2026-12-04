import type { OutcomeIndex } from "@holyfake/client";
import type { ActionGetResponse, Market } from "@holyfake/core";
import { ATTRIBUTION } from "./market-response";

/** The three things to bet on, in the order the buttons appear. `key` is the `outcome` query value. */
export const BLINK_OUTCOMES = [
  { key: "hold", index: 1, label: "Real pump" },
  { key: "fake", index: 2, label: "Fake pump" },
  { key: "miss", index: 0, label: "Never got there" },
] as const satisfies readonly { key: string; index: OutcomeIndex; label: string }[];

export type BlinkOutcomeKey = (typeof BLINK_OUTCOMES)[number]["key"];

export interface ActionView {
  /** Scheme and host the client reached the API at; the links in the response start with it. */
  origin: string;
  presetsUsdc: readonly number[];
  minUsdc: number;
  maxUsdc: number;
}

/** The spec allows an SVG, PNG or WebP icon at an absolute URL. Anything else is replaced by `fallback`. */
export function actionIcon(imageUrl: string | null, fallback: string): string {
  if (imageUrl === null) return fallback;
  try {
    const url = new URL(imageUrl);
    const extension = /\.([a-z0-9]+)$/.exec(url.pathname.toLowerCase())?.[1];
    // GeckoTerminal image URLs have no extension: they are kept, since nothing says they are not
    // WebP or PNG. A named type other than the three the spec allows is replaced.
    const typeOk = extension === undefined || ["png", "webp", "svg"].includes(extension);
    return url.protocol === "https:" && typeOk ? imageUrl : fallback;
  } catch {
    return fallback;
  }
}

function tokenName(market: Market): string {
  const { symbol, name } = market.token;
  if (symbol) return `$${symbol}`;
  return name ?? "this token";
}

function duration(sec: number): string {
  if (sec % 3600 === 0) return `${sec / 3600} h`;
  if (sec % 60 === 0) return `${sec / 60} min`;
  return `${sec} s`;
}

export function actionTitle(market: Market): string {
  const level = Number((market.kBps / 100).toFixed(2));
  return `Does ${tokenName(market)} reach +${level}% in ${duration(market.durationSec)}, and stay there?`;
}

export function actionDescription(market: Market): string {
  const { hold, fake, miss } = market.outcomePrices;
  const price = (p: string) => Number(p).toFixed(2);
  const parts = [
    `Real pump ${price(hold)}, Fake pump ${price(fake)}, Never got there ${price(miss)} USDC.`,
  ];
  if (market.dumpChance !== null) {
    parts.push(`${Math.round(Number(market.dumpChance) * 100)}% chance it dumps if it gets there.`);
  }
  parts.push(ATTRIBUTION.text);
  return parts.join(" ");
}

/**
 * The GET body: per outcome, one button for each preset amount and one with a number input for a
 * custom amount. `{amount}` in the custom href is filled in by the client, as the spec describes.
 */
export function buildActionGet(
  market: Market,
  { origin, presetsUsdc, minUsdc, maxUsdc }: ActionView,
  icon: string,
): ActionGetResponse {
  const buy = (outcome: BlinkOutcomeKey, amount: string) =>
    `${origin}/actions/markets/${market.id}/buy?outcome=${outcome}&amount=${amount}`;
  const actions = BLINK_OUTCOMES.flatMap(({ key, label }) => [
    ...presetsUsdc.map((usdc) => ({
      type: "transaction" as const,
      href: buy(key, String(usdc)),
      label: `${label} ${usdc} USDC`,
    })),
    {
      type: "transaction" as const,
      href: buy(key, "{amount}"),
      label,
      parameters: [
        {
          type: "number" as const,
          name: "amount",
          label: "USDC amount",
          required: true,
          min: minUsdc,
          max: maxUsdc,
        },
      ],
    },
  ]);
  return {
    type: "action",
    icon,
    title: actionTitle(market),
    description: actionDescription(market),
    label: "Pick an outcome",
    links: { actions },
  };
}
