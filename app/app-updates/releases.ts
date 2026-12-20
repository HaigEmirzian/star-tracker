export const appStoreSources = {
  tesla: { name: "Tesla", url: "https://apps.apple.com/us/app/tesla/id582007913" },
  robotaxi: { name: "Robotaxi", url: "https://apps.apple.com/us/app/tesla-robotaxi/id6744257048" },
};

type Release = {
  app: keyof typeof appStoreSources;
  version: string;
  previousVersion: string;
  title: string;
  summary: string;
  details: readonly { title: string; text: string }[];
};

// Add new reports first. Describe only what the linked public source confirms.
export const releases: readonly Release[] = [
  {
    app: "tesla",
    version: "4.64.0",
    previousVersion: "4.63.5",
    title: "Tesla adds Cybercab support to its iOS release notes",
    summary:
      "Cybercab support is the new item in Tesla’s App Store notes. The listing leaves availability and specific controls open.",
    details: [
      {
        title: "What changed in 4.64.0",
        text: "Tesla added Cybercab support to the public version history. The listing doesn’t specify which controls are available or who can use them.",
      },
      {
        title: "What carried over from 4.63.5",
        text: "The notes still list gamepad support for Tesla Arcade, the 2026 Passport and Recharged experiences, and sign-in, search, and playback for select streaming sources.",
      },
    ],
  },
  {
    app: "tesla",
    version: "4.63.5",
    previousVersion: "4.63.0",
    title: "Tesla highlights Arcade gamepads and its 2026 recaps",
    summary:
      "The iOS release notes highlight Tesla Arcade, the 2026 Passport and Recharged experiences, and streaming media.",
    details: [
      { title: "Tesla Arcade", text: "Tesla lists gamepad controller support for Arcade." },
      {
        title: "2026 Passport and Recharged",
        text: "The release notes name both experiences, with eligibility details left open.",
      },
      {
        title: "Streaming media",
        text: "Tesla lists sign-in, search, and playback for select streaming sources.",
      },
    ],
  },
  {
    app: "robotaxi",
    version: "26.12.0",
    previousVersion: "26.11.5",
    title: "Robotaxi 26.12.0 is a maintenance release",
    summary:
      "Tesla describes the update as fixes and improvements in the App Store, with no individual rider-facing changes listed.",
    details: [
      {
        title: "What Tesla confirmed",
        text: "Tesla published version 26.12.0 for iPhone and iPad. Its version history gives the same general maintenance description for 26.11.5.",
      },
      {
        title: "What the notes leave open",
        text: "Tesla left the specific screens and ride controls affected by this release unspecified.",
      },
    ],
  },
];

export function findRelease(app: string, version: string) {
  return releases.find((release) => release.app === app && release.version === version);
}
