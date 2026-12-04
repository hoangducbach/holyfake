# Holyfake design system

Source of truth for every screen. Built from UI UX Pro Max lookups (product: Fintech/Crypto; style: Vibrant & Block-based; chart: Trading OHLC; UX: forms, feedback, live status) and fitted to the fixed HeroUI theme. The tool's automatic `--design-system` result (corporate gold and purple, Inter, "avoid playful") did not fit the product and was discarded.

## 1. Direction

A dark, calm trading surface with one loud idea per screen. Playful comes from the rounded Fredoka type, the green accent and the plain-spoken labels, not from decoration.

- Dark mode is the default and the one we design for first. Light mode must stay readable.
- One accent (green). Colour carries meaning, so it is spent on outcomes and the primary action only.
- Flat surfaces in three steps (`background` → `surface` → `surface-secondary`). No gradients, no glass blur, no glow, no emoji.
- Numbers are the content. Prices, percentages and countdowns are the largest things on a screen.

## 2. Tokens

Only the theme's semantic tokens, through Tailwind classes. No hex, oklch, px radius or font name in a component.

| Use | Token classes |
|---|---|
| Page | `bg-background text-foreground` |
| Card, panel | `bg-surface`, nested `bg-surface-secondary`, `bg-surface-tertiary` |
| Secondary text | `text-muted` |
| Lines | `border-border`, `bg-separator` |
| Primary action, focus | `accent` |
| States | `success`, `danger`, `warning`, `default` |

### Outcome colours (the one mapping every screen shares)

| Outcome | Label | HeroUI colour | Icon (lucide) |
|---|---|---|---|
| HOLD | Real pump | `success` | `TrendingUp` |
| FAKE | Fake pump | `danger` | `TrendingDown` |
| MISS | Never got there | `default` | `Minus` |
| TOUCH | Pumped | `warning` | `Zap` |

Colour is never the only signal: an outcome always shows its icon and its label.

### Type

Fredoka everywhere (`font-sans`). Use Tailwind's scale; body is `text-base`, never below `text-xs`. Numbers use `tabular-nums` so they do not jump when they change. Sizes: screen title `text-2xl font-semibold`; hero number `text-4xl`–`text-5xl font-semibold`; card title `text-lg font-medium`; meta `text-sm text-muted`.

### Space and shape

Tailwind spacing on a 4-point grid: `gap-2` inside a control group, `gap-4` inside a card, `gap-6` between cards, `gap-10` between sections. Page container `mx-auto w-full max-w-6xl px-4 sm:px-6`. Radius comes from the theme (`--radius`, `--field-radius`) through HeroUI components; do not set radius by hand.

## 3. Components

HeroUI v3 only, as compound components. Read the installed component's types and `docs/components/<name>.md` in `@heroui/react` before using it. Compose; do not rebuild.

| Need | HeroUI component |
|---|---|
| Market card, panels | `Card` (`Card.Header`, `Card.Title`, `Card.Description`, `Card.Content`, `Card.Footer`) |
| Outcome, state | `Chip` |
| Outcome picker in the buy flow | `ToggleButtonGroup` or `RadioGroup` |
| Filters (K level, duration) | `Tabs` or `ToggleButtonGroup` |
| Buy flow | `Modal` on desktop, `Drawer`/`Sheet` on mobile |
| Amount | `NumberField` inside `Form`, with `Label`, `Description`, `FieldError` |
| Price share of the three outcomes | `Meter` or `ProgressBar` |
| Time left | `ProgressBar` plus text |
| Proof | `Disclosure` (collapsed by default) |
| Definitions, ids | `Tooltip` opened from an info `Button` |
| Loading | `Skeleton` shaped like the content; `Spinner` only inside a button |
| No data | `EmptyState` |
| Errors and notices in place | `Alert` |
| Result of an action | `Toast` |
| Positions | `Table` on desktop, `Card` list on mobile |
| Token image | `Avatar` |
| Theme switch | `Switch` |

Two things HeroUI does not have: the candle chart (`lightweight-charts`, colours read from the theme's CSS variables at runtime) and the share-card image (`next/og`).

Icons: `lucide-react`, 16 or 20 px, `aria-hidden` when next to a label; an icon-only button has an `aria-label`.

## 4. Screens

| Route | Purpose | The loud idea |
|---|---|---|
| `/` | Open markets | the dump chance of each market |
| `/markets/[id]` | One market: chart, prices, buy | "x% chance it dumps if it gets there" |
| buy dialog (on the market page) | Pick an outcome, enter USDC, see cost and payout, sign | what you pay and what you get |
| `/markets/[id]` after the deadline | Result, proof, claim | the result |
| `/positions` | What I hold, what I can claim | the amount to claim |
| share card (dialog + image) | Show the win | "I called the fake pump" |

A market page has one layout for every state; the state changes the top panel: open → touched → awaiting result (with the time claims open) → final → under review → voided.

## 5. Words

All text comes from `apps/web/src/data/labels.ts`. Screens never write a string of their own.

1. Use the product's words: Market, Real pump, Fake pump, Never got there, Pumped, Touched, Under review, Claim.
2. Never show MISS, HOLD, FAKE, TOUCH, LMSR, vault, resolver, PDA, mint or program outside a tooltip or the collapsed Proof section.
3. A screen opens with its title and at most one line under it.
4. A message says what happened, then what to do next. No codes, addresses or hashes.
5. Addresses and hashes live in a tooltip or in Proof.
6. What a person needs to act is never in a tooltip: the cost, the payout, the time claims open, an error.
7. A button says what it does: "Buy Fake pump", "Sign with wallet", "Claim", "Share", "Connect wallet". Never "Submit", "Confirm" alone, or "Process".
8. Remove any sentence a person can do the task without.
9. "Data by CoinGecko API", with a link, wherever a price or candle is shown.

## 6. Behaviour

- Touch targets at least 44 px; 8 px between them. Nothing depends on hover.
- Every field has a visible label; an error appears next to its field and says how to fix it.
- A live value that changes (price, countdown, "Touched") does not move focus; announce state changes with one `role="status"` message, not every tick.
- Reserve space for anything that loads so the layout does not shift.
- Works at 375, 768, 1024 and 1440 px with no horizontal scroll.
- Contrast at least 4.5:1 for text in both themes; focus rings stay visible.
- Phase 1 has no animation beyond what HeroUI ships. Motion comes in phase 8 and must respect `prefers-reduced-motion`.
