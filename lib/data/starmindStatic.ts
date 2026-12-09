import type { CitedFigure } from "@/lib/data/gpuSpecs";

// Manually maintained. Starmind has no live telemetry or deployment data
// yet — these are the publicly confirmed program facts only. Do not add
// numeric power/compute/satellite-count figures here until SpaceX/Nvidia
// disclose them; the UI should show those fields as locked/pending.
//
// `factory`, `satelliteSpecs`, and `perSatelliteHardware` below use
// `CitedFigure` (unlike the older plain fields above them) because, unlike
// the FCC filing, these facts come from press coverage of SpaceX's live
// Aug 2026 reveal rather than one single filing/announcement — each number
// needs its own citation. Several of these figures (satellite power, in
// particular) have already been revised upward once by SpaceX; per policy
// here, only the latest confirmed figure is shown, with no mention of the
// superseded one.
const kyberGalaxyAnnouncement = {
  source: "https://nvidianews.nvidia.com/news/nvidia-launches-vera-rubin-nvl72-space-computing-platform-in-partnership-with-spacex",
  sourceLabel: "NVIDIA — Kyber Galaxy announcement, December 1, 2026",
};

export const starmind = {
  lastUpdated: "2026-12-08",
  status: "PRE-DEPLOYMENT" as const,
  confirmedDate: "2026-06-24",
  partner: "Nvidia",
  partnershipAnnounced: "2026-08-04",
  hardware: {
    gpu: "Nvidia Rubin",
    cpu: "Nvidia Vera",
  },
  prototype: {
    name: "AI1",
    targetLaunch: "Early 2027",
    massProductionStart: "Late 2027",
    factory: "Gigasat",
    satellitesPerStarshipMission: "30-50",
  },
  fccFiling: {
    filedDate: "2026-01-30",
    fileNumber: "SAT-LOA-20260108-00016",
    callSign: "S00798",
  },
  fccAuthorization: {
    decisionDate: "2026-11-25",
    decision: "Granted in part, deferred in part",
    order: "DA 26-1273",
    source: "https://docs.fcc.gov/public/attachments/DA-26-1273A1.pdf",
    maxSatellites: 1_000_000,
    altitudeRangeKm: [500, 1_002] as const,
    inclinations: "Sun-synchronous and 30°",
    milestones: [
      { year: 2033, satellites: 1 },
      { year: 2035, satellites: 100_000 },
      { year: 2038, satellites: 500_000 },
      { year: 2040, satellites: 1_000_000 },
    ],
    condition: "A final orbital debris mitigation plan is required before deploying above 600 km.",
  },
  factory: {
    location: "Bastrop, Texas",
    sizeSqFt: {
      value: 11_000_000,
      source:
        "https://www.tomshardware.com/tech-industry/big-tech/spacex-unveils-11-million-square-foot-gigasat-factory-a-new-manufacturing-facility-for-space-based-data-centers-aims-for-1-gw-year-of-space-ai-compute-by-late-2027-from-its-satellites",
      sourceLabel: "Tom's Hardware — Gigasat Factory coverage",
      note: "Up to 11M sq ft across 1,000+ acres; vertically integrated from solar ingots/wafers to assembled satellites",
    } as CitedFigure<number>,
    computeTargetGwPerYear: {
      value: 1,
      source:
        "https://www.tomshardware.com/tech-industry/big-tech/spacex-unveils-11-million-square-foot-gigasat-factory-a-new-manufacturing-facility-for-space-based-data-centers-aims-for-1-gw-year-of-space-ai-compute-by-late-2027-from-its-satellites",
      sourceLabel: "Tom's Hardware — Gigasat Factory coverage",
      note: "SpaceX's stated target: 1 GW/year of orbital AI compute capacity by late 2027, scaling roughly 10x/year thereafter",
    } as CitedFigure<number>,
    targetYear: "2027",
  },
  satelliteSpecs: {
    heightM: {
      value: 20,
      source:
        "https://www.notebookcheck.net/SpaceX-lists-AI1-satellite-cooling-specs-for-Starmind-data-center-in-space.1340218.0.html",
      sourceLabel: "Notebookcheck, citing SpaceX's Starmind site",
      note: "Fully deployed height",
    } as CitedFigure<number>,
    wingspanM: {
      value: 70,
      source:
        "https://www.notebookcheck.net/SpaceX-lists-AI1-satellite-cooling-specs-for-Starmind-data-center-in-space.1340218.0.html",
      sourceLabel: "Notebookcheck, citing SpaceX's Starmind site",
      note: "Fully unfolded solar array wingspan",
    } as CitedFigure<number>,
    orbitAltitudeKm: {
      value: 600,
      source:
        "https://www.notebookcheck.net/SpaceX-lists-AI1-satellite-cooling-specs-for-Starmind-data-center-in-space.1340218.0.html",
      sourceLabel: "Notebookcheck, citing SpaceX's Starmind site",
      note: "AI1 prototype's stated operating altitude, sun-synchronous orbit",
    } as CitedFigure<number>,
    avgPowerKw: {
      value: 160,
      source: "https://financefeeds.com/spacex-partners-with-nvidia-to-build-starmind-orbital-ai-data-center-satellites/",
      sourceLabel: "FinanceFeeds — Starmind orbital AI data center coverage",
      note: "Average AI processing power draw, as of SpaceX's Aug 2026 update",
    } as CitedFigure<number>,
    peakPowerKw: {
      value: 250,
      source:
        "https://www.sahmcapital.com/news/content/nvidia-nvda-secures-exclusive-chips-role-in-orbital-ai-data-centers-2026-08-08",
      sourceLabel: "Sahm Capital — Nvidia exclusive chips role coverage",
      note: "Peak power, as of SpaceX's Aug 2026 update — enough to support a full Vera Rubin NVL72 rack",
    } as CitedFigure<number>,
    solarArrayKw: {
      value: 210,
      source: "https://financefeeds.com/spacex-partners-with-nvidia-to-build-starmind-orbital-ai-data-center-satellites/",
      sourceLabel: "FinanceFeeds — Starmind orbital AI data center coverage",
    } as CitedFigure<number>,
    radiatorAreaM2: {
      value: 110,
      source:
        "https://www.notebookcheck.net/SpaceX-lists-AI1-satellite-cooling-specs-for-Starmind-data-center-in-space.1340218.0.html",
      sourceLabel: "Notebookcheck, citing SpaceX's Starmind site",
      note: "Liquid radiators, redundant pumped loops, with micrometeoroid/debris shielding — rejects heat into vacuum since there's no convection in orbit",
    } as CitedFigure<number>,
  },
  deployment: {
    orbitalLaunchTarget: {
      value: "Q4 2027",
      source:
        "https://www.lightreading.com/satellite/with-nvidia-on-board-spacex-orbital-data-centers-to-hit-significant-scale-in-2028",
      sourceLabel: "Light Reading — orbital data centers to hit 'significant scale' in 2028",
      note: "Musk, Aug 2026: the space-optimized Vera Rubin NVL72 system is designed for launch to orbit in Q4 2027 — distinct from the AI1 prototype test targeted for early 2027. NVIDIA reaffirmed a 2027 launch target when it unveiled Kyber Galaxy on December 1.",
    } as CitedFigure<string>,
    significantScaleYear: {
      value: "2029 (company target)",
      source:
        "https://www.investing.com/news/transcripts/spacex-at-wells-fargo-tmt-summit-scale-reusability-and-ai-push-93CH-5075153",
      sourceLabel: "Investing.com — Bret Johnsen at Wells Fargo TMT Summit, December 8, 2026",
      note: "At the December 8 summit, CFO Bret Johnsen forecast orbital compute in 2028, becoming meaningful in 2029. This updates the earlier 2028 scale forecast. SpaceX's event and replay are at https://ir.spacex.com/events/event-details/2026/Wells-Fargo-10th-Annual-TMT-Summit-2026-_5XyDQC5fT/default.aspx.",
    } as CitedFigure<string>,
  },
  perSatelliteHardware: {
    rubinGpuCount: {
      value: 72,
      ...kyberGalaxyAnnouncement,
      note: "72 Rubin GPUs per Kyber Galaxy system, linked to the Vera CPUs via NVLink.",
    } as CitedFigure<number>,
    veraCpuCount: {
      value: 36,
      ...kyberGalaxyAnnouncement,
    } as CitedFigure<number>,
    configDescription: "NVIDIA Kyber Galaxy (Vera Rubin NVL72)",
  },
  description:
    "Starmind is SpaceX’s orbital AI data center program. SpaceX and NVIDIA co-designed Kyber Galaxy, a compact Vera Rubin NVL72 system with 72 Rubin GPUs and 36 Vera CPUs per system. The satellites are designed to run AI inference in orbit using solar power and deployable radiators.",
};
