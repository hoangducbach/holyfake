import { Compare } from "./compare";
import { Features } from "./features";
import { FinalCta } from "./final-cta";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { LandingFooter, LandingHeader } from "./landing-frame";
import { landingCss } from "./palette";
import { Split } from "./split";
import { Sponsors } from "./sponsors";
import { Ticker } from "./ticker";

/** The page at `/`: hero with the live-looking chart, then one short section per idea. */
export function LandingPage() {
  return (
    <div className="hf-landing flex flex-1 flex-col">
      <style href="hf-landing" precedence="default">
        {landingCss}
      </style>
      <LandingHeader />
      <main className="flex-1 overflow-x-clip" id="main">
        <Hero />
        <Ticker />
        <HowItWorks />
        <Features />
        <Compare />
        <Split />
        <Sponsors />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
