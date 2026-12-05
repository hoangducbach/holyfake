import { landingLabels } from "@/data/landing-labels";
import { SolanaMark } from "./marks";
import { tone } from "./palette";

const colors = [tone.greenInk, tone.violetText, tone.redInk, tone.tealText];

/** A meme ribbon under the hero. Decorative: everything in it is said elsewhere on the page. */
export function Ticker() {
  return (
    <div aria-hidden className="overflow-hidden border-y border-border bg-surface py-4">
      <div className="hf-ticker flex w-max">
        {[0, 1].map((copy) => (
          <ul key={copy} className="flex shrink-0 items-center gap-8 pr-8">
            {landingLabels.ticker.map((item, i) => (
              <li
                key={item}
                className={`flex items-center gap-8 text-xl font-semibold whitespace-nowrap ${colors[i % colors.length]}`}
              >
                {item}
                <SolanaMark className="size-5" />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}
