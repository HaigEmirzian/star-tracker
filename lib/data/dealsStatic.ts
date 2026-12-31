import type { CitedFigure } from "@/lib/data/gpuSpecs";

const q3EarningsSource = {
  source: "https://www.sec.gov/Archives/edgar/data/1181412/000162828026066482/spaceexplorationtechnologi.htm",
  sourceLabel: "SpaceX - Q3 2026 earnings release (SEC Exhibit 99.1)",
};

// October 31 company forecasts, cross-checked against reporting reproducing
// Musk's posts. These targets do not establish an updated installed total.
const colossusBuildout: CitedFigure<string> = {
  value: "Musk's Oct 31 targets: Gun Range - 220K GB300s for training, operational by end of November; Spam - about 200K GB300s for inference, in December. He also targets around 1.2M Blackwell GPUs at Colossus 2 by year-end. These are forecasts, not confirmed operational capacity. On Dec 30, Musk reported that SpaceX had more than 1.2M operational Blackwell GPUs, including 1M GB300s. He did not give a site breakdown or confirm commissioning of Gun Range or Spam.",
  source: "https://x.com/elonmusk/status/2116587474021691629",
  sourceLabel: "Elon Musk - Oct 31 Gun Range and Spam buildout targets",
};

const colossusYearEndTarget: CitedFigure<string> = {
  value: "Around 1.2M Blackwell GPUs at Colossus 2 by end of 2026 (company target)",
  source: "https://x.com/elonmusk/status/2116596535433871630",
  sourceLabel: "Elon Musk - Oct 31 Colossus 2 year-end target",
};

const colossus2ItPowerForecast: CitedFigure<string> = {
  value: "Separately, on Dec 6 Musk forecast roughly 2.5 GW of IT power at Colossus 2 alone within about 30 days.",
  source: "https://x.com/elonmusk/status/2129507934644396418",
  sourceLabel: "Elon Musk - Dec 6 Colossus 2 IT power forecast",
  note: "Musk forecast roughly double the 1,246 MW estimated by Epoch AI (https://epoch.ai/data/ai-data-centers/directory/colossus-2). He did not specify which buildings the forecast includes or confirm commissioning.",
};

const southavenPowerTransition: CitedFigure<string> = {
  value: "On Dec. 31, SpaceXSI said it plans to retire 25 of 69 temporary Southaven turbines by mid-January 2027 and remove the rest by July as it switches to permanent power.",
  source: "https://www.actionnews5.com/2026/12/31/spacexsi-64-wall-removal-temp-turbines-southaven-be-done-this-summer/",
  sourceLabel: "Action News 5 — Dec. 31 SpaceXSI statement",
};

// Manually maintained, cited data on SpaceX's third-party AI compute
// contracts (Colossus data center leases, plus the Cursor acquisition).
// Same discipline as starmindStatic.ts/fccStatic.ts: every dollar/capacity
// figure below MUST carry a real source URL - never estimate, round beyond
// what the source states, or infer a number the source doesn't give. These
// deals move fast (new ones land every few weeks); update `dealsLastUpdated`
// whenever a figure below changes.

export interface ComputeDeal {
  id: string;
  counterparty: string;
  counterpartyType: "AI lab" | "hyperscaler" | "acquisition";
  dealType: "compute lease" | "acquisition";
  facility: string;
  monthlyFee?: CitedFigure<number>; // USD
  fullRateStartDate?: string;
  rampStartDate?: string;
  expansion?: {
    monthlyFee: CitedFigure<number>;
    maximumContractValue: CitedFigure<number>;
    expectedFullRateStart: string;
    // The amended agreements extend into 2029, but exact expiry months are undisclosed.
    lastFullCalendarYear: number;
  };
  totalContractValue: CitedFigure<number>; // USD
  gpuCount?: CitedFigure<number>;
  capacityMw?: CitedFigure<number>;
  startDate: string;
  endDate: string | null; // null = open-ended / not yet stated
  notes: string;
}

export const computeDeals: ComputeDeal[] = [
  {
    id: "anthropic",
    counterparty: "Anthropic",
    counterpartyType: "AI lab",
    dealType: "compute lease",
    facility: "Colossus 1 and 2 (Memphis)",
    monthlyFee: {
      value: 1_250_000_000,
      source: "https://www.axios.com/2026/05/20/anthropic-spacex-compute",
      sourceLabel: "Axios - Anthropic paying SpaceX $15B/year",
    },
    fullRateStartDate: "2026-07",
    expansion: {
      monthlyFee: {
        value: 3_100_000_000,
        source: "https://ipo.anthropic.com/documents/us/prospectus.pdf",
        sourceLabel: "Anthropic November 2026 prospectus - SpaceXAI arrangements",
      },
      maximumContractValue: {
        value: 120_500_000_000,
        source: "https://ipo.anthropic.com/documents/us/prospectus.pdf",
        sourceLabel: "Anthropic November 2026 prospectus - SpaceXAI arrangements",
      },
      expectedFullRateStart: "2026-12",
      lastFullCalendarYear: 2028,
    },
    totalContractValue: {
      value: 45_000_000_000,
      source: "https://www.cnbc.com/2026/05/06/anthropic-spacex-data-center-capacity.html",
      sourceLabel: "CNBC - Anthropic/SpaceX compute deal",
      note: "Full contract term through May 2029, at the stated monthly rate",
    },
    gpuCount: {
      value: 325_000,
      source: "https://www.sec.gov/Archives/edgar/data/1181412/000162828026039276/spaceexplorationtechnologi.htm",
      sourceLabel: "SpaceX S-1 - original Anthropic compute agreements",
      note: "Approximate GPU count under the original agreements; expanded GPU count undisclosed.",
    },
    capacityMw: {
      value: 300,
      source: "https://www.cnbc.com/2026/05/06/anthropic-spacex-data-center-capacity.html",
      sourceLabel: "CNBC - Anthropic/SpaceX compute deal",
      note: "300MW+ of new capacity delivered within the announced month",
    },
    startDate: "2026-05",
    endDate: "2029-05",
    notes:
      "Expanded agreements target $3.1B/month from December 2026, subject to delivery; terms extend into 2029. Either party may cancel with 90 days' notice after initial periods.",
  },
  {
    id: "google",
    counterparty: "Google",
    counterpartyType: "hyperscaler",
    dealType: "compute lease",
    facility: "Colossus 2 (Memphis)",
    monthlyFee: {
      value: 920_000_000,
      source: "https://www.cnbc.com/2026/06/05/google-to-pay-spacex-920-million-a-month-for-xai-compute-capacity.html",
      sourceLabel: "CNBC - Google/SpaceX compute deal",
    },
    totalContractValue: {
      value: 30_000_000_000,
      source: "https://techcrunch.com/2026/06/05/google-will-pay-spacex-920m-per-month-for-compute/",
      sourceLabel: "TechCrunch - Google to pay SpaceX $920M/month",
      note: "Roughly $30B over the contract's lifetime (Oct 2026 through June 2029) at the stated monthly rate",
    },
    gpuCount: {
      value: 110_000,
      source: "https://www.cnbc.com/2026/06/05/google-to-pay-spacex-920-million-a-month-for-xai-compute-capacity.html",
      sourceLabel: "CNBC - Google/SpaceX compute deal",
      note: "110,000 Nvidia GPUs plus supporting CPUs/memory",
    },
    startDate: "2026-10",
    rampStartDate: "2026-06",
    endDate: "2029-06",
    notes:
      "Fees depend on GPU delivery; either party can cancel with 90 days' notice after December 2026.",
  },
  {
    id: "reflection-ai",
    counterparty: "Reflection AI",
    counterpartyType: "AI lab",
    dealType: "compute lease",
    facility: "Colossus 2 (Memphis)",
    monthlyFee: {
      value: 150_000_000,
      source: "https://www.cnbc.com/2026/06/22/spacex-ai-colossus-data-center-reflection.html",
      sourceLabel: "CNBC - SpaceX/Reflection AI compute deal",
    },
    totalContractValue: {
      value: 6_300_000_000,
      source: "https://mlq.ai/news/spacex-signs-63b-compute-deal-with-reflection-ai-for-colossus-data-center/",
      sourceLabel: "MLQ News - SpaceX $6.3B Reflection AI deal",
      note: "Total if the deal runs through 2029 at the stated monthly rate",
    },
    startDate: "2026-07",
    endDate: "2029-12",
    notes:
      "Uses Nvidia GB300 chips at Colossus 2. Either party can exit with 90 days' notice after an initial 3-month period.",
  },
  {
    id: "cursor",
    counterparty: "Cursor",
    counterpartyType: "acquisition",
    dealType: "acquisition",
    facility: "SpaceX GPU fleet (incl. Colossus)",
    totalContractValue: {
      value: 60_000_000_000,
      ...q3EarningsSource,
      note: "Implied equity value of the acquisition, not GAAP purchase consideration or compute-lease revenue",
    },
    startDate: "2026-08-14",
    endDate: null,
    notes:
      "SpaceX bought Cursor outright rather than leasing it capacity - Cursor now gets access to SpaceX's GPU fleet, including Colossus, to scale its own model training.",
  },
];

// Aggregate figures that don't belong to a single deal row.
export const dealsRollup = {
  combinedLeaseRevenue: {
    value: 80_000_000_000,
    source: "https://mlq.ai/news/spacex-signs-63b-compute-deal-with-reflection-ai-for-colossus-data-center/",
    sourceLabel: "MLQ News - SpaceX $6.3B Reflection AI deal",
    note: "Combined committed revenue from outside compute tenants (Anthropic, Google, Reflection, Cursor's prior lease) through 2029 - excludes the Cursor acquisition price itself",
  } as CitedFigure<number>,
  q3_2026Revenue: {
    value: 14_575_000_000,
    ...q3EarningsSource,
    note: "Total company revenue for the quarter ended September 30, 2026, up 161% year-over-year",
  } as CitedFigure<number>,
  colossusGpuCount: {
    value: 780_000,
    source: "https://x.com/elonmusk/status/2103329761690865846",
    sourceLabel: "Elon Musk - Colossus GPU inventory disclosure",
    note: `Last combined inventory snapshot, per Musk on Sep 25, 2026: 230,000 GPUs at Colossus 1 (150K H100, 50K H200, 30K GB200) plus 550,000 at Colossus 2 (110K GB200, 440K GB300). This is a dated snapshot, not a live count. ${colossusBuildout.value}`,
  } as CitedFigure<number>,
  // Included in the existing source list; the text appears in the GPU note.
  colossusBuildout,
  colossusYearEndTarget,
  colossusOperationalClaim: {
    value: "More than 1.2M operational Blackwell GPUs, including 1M GB300s (Musk, Dec 30)",
    source: "https://x.com/elonmusk/status/2138304895585329153",
    sourceLabel: "Elon Musk - Dec 30 reported operational Blackwell inventory",
    note: "Musk did not specify the site breakdown or confirm commissioning of Gun Range or Spam.",
  } as CitedFigure<string>,
  colossusTrainingPlan: {
    value: "On Dec. 5, 2026, Elon Musk said SpaceX is seeking outside compute for Grok inference so it can use unleased Colossus 2 capacity for model training.",
    source: "https://x.com/elonmusk/status/2129238004443009475",
    sourceLabel: "Elon Musk – Dec. 5 request for Grok inference capacity",
  } as CitedFigure<string>,
  colossus2ItPowerForecast,
  southavenPowerTransition,
  colossusCapacityGw: {
    value: 2,
    source: "https://www.teslarati.com/spacex-confirms-third-massive-compute-deal-colossus-memphis/",
    sourceLabel: "Teslarati - SpaceX third Colossus compute deal",
    note: "Planned total power capacity across the Memphis campus (Colossus 1, 2, and a third building)",
  } as CitedFigure<number>,
  target2027PowerGw: {
    value: 20,
    source: "https://www.teslarati.com/spacex-confirms-third-massive-compute-deal-colossus-memphis/",
    sourceLabel: "Teslarati - SpaceX third Colossus compute deal",
    note: "Elon Musk's stated target for power/cooling capacity online by end of 2027, per SpaceX's Q2 2026 earnings call",
  } as CitedFigure<number>,
};

export const dealsLastUpdated = "2026-12-31";
