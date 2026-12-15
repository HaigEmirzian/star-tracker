# Starmind / Starlink Tracker

A live tracker for SpaceX's space infrastructure: the **Starlink** broadband
constellation and **Starmind**, SpaceX's orbital AI data center program built
with Nvidia. A **Deals** tab tracks SpaceX's third-party AI compute contracts
(Colossus data center leases), and a **Scale** tab visualizes the Kardashev
scale (planet → star → galaxy) as a scroll-driven zoom through two short
videos.

## Data sources

- **Starlink satellite count & orbital shells** — [CelesTrak](https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=json)
  (live TLE/orbital-element data, rate-limited to updates every ~2 hours).
- **Launch history & manifest** — [Launch Library 2](https://thespacedevs.com/llapi) (TheSpaceDevs).
- **FCC authorization figures** — manually maintained in `lib/data/fccStatic.ts`
  (no reliable free live API for these; update as filings change).
- **Starmind program facts** — manually maintained in `lib/data/starmindStatic.ts`.
  Starmind has no live telemetry yet; deployment metrics (satellites, power,
  compute) are intentionally shown as locked/pending until SpaceX discloses
  real numbers. Do not add fabricated figures to that file.
- **AI compute deal terms** — manually maintained in `lib/data/dealsStatic.ts`
  (Anthropic, Google, and Reflection AI Colossus leases, plus the Cursor
  acquisition; no live API for these — update by hand as new deals land).
- **Kardashev scale figures** — manually maintained in `lib/data/kardashev.ts`,
  citing Kardashev's original 1964 thresholds as restated by Britannica/
  Space.com. The Scale tab's videos/poster images live under `public/videos/`
  and `public/images/kardashev/` rather than in this data file.

None of the "manual" files should ever contain invented numbers — only
publicly confirmed facts, with a `lastUpdated` date.

## Getting started

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Feature flags

The SpaceX and Tesla trackers are public by default. Use `futureFeaturesEnabled`
in `lib/flags.ts` to gate unreleased features and their feature-specific data
requests. Keep the flag `false` on `main`; set it to `true` in a development
branch to review gated work. Release a feature by removing its gate. No
environment variable or Vercel configuration is required.

## Notes

- No database — all data is fetched server-side and cached via Next.js ISR
  (`next: { revalidate: ... }` on each `fetch`), so this deploys for free on
  Vercel's Hobby tier with zero extra infra.
- CelesTrak throttles repeat requests per dataset; the fetch helper in
  `lib/data/celestrak.ts` treats a non-2xx response as "temporarily
  unavailable" and falls back gracefully rather than erroring the page.

## Deploy

Push to GitHub and import the repo at [vercel.com/new](https://vercel.com/new) — no environment variables or database setup required for v1.

## Subprojects

- [SEC EDGAR monitor](./sec-edgar-monitor/monitor.py) — run this standalone Python script to open setup, enter your email and SMTP app password, and start monitoring Tesla and SpaceX filings. Requires Python 3.9+ with tkinter; no additional packages. Keep the window open and PC awake. Filing history and logs are saved in `state/` beside the script.

### Tesla and Robotaxi iOS update diffs

The [Tesla](./ios-updates/tesla_app_version_diff.py) and
[Robotaxi](./ios-updates/robotaxi_app_version_diff.py) scripts download the
current iPhone IPA and compare it with the local baseline. The goal is to
compare consecutive releases of each app and identify what was added, removed,
or changed in the shipped code and resources.

**macOS (Terminal or VS Code):** Install `ipatool` with
[Homebrew](https://formulae.brew.sh/formula/ipatool).

```bash
brew install ipatool
ipatool --version
```

**Windows (Git Bash):** Download the Windows build from the
[ipatool releases](https://github.com/majd/ipatool/releases) and put
`ipatool.exe` in a folder on your `PATH`. If Git Bash cannot find it, add the
installation folder for the current terminal. Adjust the path if you installed
it elsewhere.

```bash
export PATH="$HOME/AppData/Local/Programs/ipatool:$PATH"
ipatool --version
```

On either platform, sign in with your Apple Account the first time. On Windows,
choose a local keychain passphrase when prompted. Run the scripts from the
repository root with Python 3.9 or later.

```bash
ipatool auth login
python3 ios-updates/tesla_app_version_diff.py
python3 ios-updates/robotaxi_app_version_diff.py
```

In Windows Git Bash, use `py -3` if that's how you launch Python. New packages
use `App_version_bBuild.ipa` names, for example `Robotaxi_26.12.0_b7830.ipa`.
The scripts read version and build from `Info.plist`, so manually named IPAs
also work. Version parts are compared as integers, so `1.10.0` follows `1.9.0`.
For the same version, a higher build number is a newer release.

Use `--local` to compare the two newest local releases for the selected app
without downloading. The report in `ios-updates/reports/` starts with a brief
covering app components, main app settings, new English string keys, and asset
groups. Plists whose only decoded change is `BuildMachineOSBuild` share one
expandable entry per OS build transition. The component totals and full
inventory still include those files, with SHA-256 hashes for every added,
removed, or modified file. Signing and distribution changes have their own row
in the summary.
To see syntax highlighting, open the report in VS Code's Markdown Preview
(`Ctrl+Shift+V` on Windows or `Cmd+Shift+V` on macOS). Expand a file under
**Configuration and localization details** to see its added (`+`) and removed
(`-`) lines.

Both IPAs are kept by default. Add `--delete-old` to permanently delete the
older IPA in the comparison after the finished report is saved. If report
generation fails, both IPAs stay available for a retry with `--local`.

For a manual download, use the commands below when the named output paths are
free. Keep two different releases in `ios-updates/ipas` to run a local diff.

```bash
mkdir -p ios-updates/ipas
ipatool download --app-id 582007913 --platform iphone --output ios-updates/ipas/Tesla.ipa
ipatool download --app-id 6744257048 --platform iphone --output ios-updates/ipas/Robotaxi.ipa
```

An IPA contains compiled code. Describe findings in terms of the artifacts
that changed and use runtime evidence to confirm whether a feature is active.
