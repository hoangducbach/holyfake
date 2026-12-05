import type { ReactNode } from "react";
import { type DocsSectionId, docsLabels, docsSections } from "@/data/docs-labels";
import { Reveal } from "./reveal";

/** Secondary text that stays readable in light mode (the app's own pattern). */
export const mutedText = "text-muted [.light_&]:text-foreground";

/** One docs section: a title, one line, then pictures. Fits roughly one screen. */
export function Section({ id, children }: { id: DocsSectionId; children: ReactNode }) {
  const { title } = docsSections.find((s) => s.id === id) ?? { title: id };
  return (
    <section aria-labelledby={`${id}-title`} className="flex scroll-mt-20 flex-col gap-6" id={id}>
      <Reveal>
        <header className="flex flex-col gap-1">
          <h2 className="text-2xl font-semibold" id={`${id}-title`}>
            {title}
          </h2>
          <p className={mutedText}>{docsLabels.lead[id]}</p>
        </header>
      </Reveal>
      {children}
    </section>
  );
}

/** A numbered dot that ties a picture to its caption. */
export function NumberDot({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold tabular-nums text-accent-foreground"
    >
      {n}
    </span>
  );
}
