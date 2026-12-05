import { docsLabels } from "@/data/docs-labels";
import { PageHeader } from "../page-header";
import { CardSection } from "./card-section";
import { JumpMenu, SideNav } from "./docs-nav";
import { GlossarySection } from "./glossary-section";
import { LifecycleSection } from "./lifecycle-section";
import { MathsSection } from "./maths-section";
import { OutcomesSection } from "./outcomes-section";
import { PositionSection } from "./position-section";
import { ResultSection } from "./result-section";
import { StartSection } from "./start-section";

/** The user docs: pictures first, a few words each, formulas where numbers come from. */
export function DocsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader subtitle={docsLabels.subtitle} title={docsLabels.title} />
      <JumpMenu />
      <div className="flex gap-10">
        <SideNav />
        <div className="flex min-w-0 flex-1 flex-col gap-16">
          <StartSection />
          <OutcomesSection />
          <CardSection />
          <PositionSection />
          <ResultSection />
          <MathsSection />
          <LifecycleSection />
          <GlossarySection />
        </div>
      </div>
    </div>
  );
}
