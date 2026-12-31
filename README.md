# Star Tracker

Star Tracker covers SpaceX's space infrastructure and Tesla's Robotaxi rollout.
Use the site switcher to open either dashboard.

- **SpaceX** tracks the Starlink broadband constellation and Starmind, SpaceX's
  orbital AI data center program with Nvidia. The **Deals** tab tracks AI compute
  contracts, and **Scale** is a scroll-driven tour of the Kardashev scale.
- **Tesla** tracks Robotaxi service and testing by city, Texas fleet registrations,
  mileage, safety reports, news, and estimated economics.

## Tesla Robotaxi dashboard

Select **Tesla** in the site switcher to open the **Robotaxi** tab.

- The deployment map and **Cities & status** show where public rides are
  available and where Tesla has been testing, received permits, or announced
  plans.
- Fleet charts show Texas registrations, including the Cybercab count. The
  dashboard shows reported quarterly paid miles and separately labeled estimates
  for cumulative FSD and autonomous Robotaxi miles.
- **Safety & regulation** lists NHTSA incident reports, investigations, and
  permits. **News** pulls in recent publisher coverage, and **Economics** lets
  you explore estimated fares and costs.

### iOS release notes

**Tesla → iOS Updates** shows one iPhone release per app. Selecting a card
opens its report below both cards. Select the other app to switch reports or select
the same card again to close it. Development and production both use the
reader-facing pages in [public/ios-release-notes](./public/ios-release-notes/).
The full comparison is available on localhost during development at
[the local index](http://localhost:3000/local-ios-reports/index.html).

1. Download the encrypted artifact into the Git-ignored folder `ios-updates/reports/`.
   Decrypt and review it there. Keep the passphrase in the local GPG prompt.
2. Write a fresh summary in `tesla.html` or `robotaxi.html` and update the
   matching card in `index.html`. Give confirmed changes and features still
   in testing separate labels. Start each disclosure expanded with `<details open>`.
   List endpoint URL and path changes separately from named actions. State when
   the scan has no matches or incomplete coverage. Keep technical diffs, account-specific
   references and credentials in the ignored workspace.
3. Review all added media listed in the report, including files beyond the
   thumbnail limit. Clear the previous release’s gallery for that app. Put
   approved, metadata-free copies in `public/ios-release-notes/media/<app>/`. Use
   descriptive lowercase filenames with hyphens. Group image sizes with
   `@2x` and `@3x`. Preserve animation for GIFs and export videos as MP4 or WebM.
   Run `node scripts/ios-release-media.mjs robotaxi` or
   `node scripts/ios-release-media.mjs tesla` to refresh that app’s report.
   Each report links to its own gallery through **View all media**. Use an
   empty app folder for a release with no new media. Every file under
   `public/` is directly accessible.
4. Preview both cards with `npm run dev`. Review the entire staged diff before
   pushing a PR. Every line in the PR, including hidden HTML, is public.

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
- **Robotaxi fleet registrations** come from the Texas DMV registry via
  [FSD Database](https://fsddb.com/robotaxi?service=tesla-robotaxi). A cited
  snapshot is used when the feed is unavailable. Registration counts measure
  registered vehicles. The number actively carrying passengers is undisclosed.
- **Robotaxi safety and news** come from the
  [NHTSA automated-driving crash dataset](https://static.nhtsa.gov/odi/ffdd/sgo-2021-01/SGO-2021-01_Incident_Reports_ADS.csv)
  and publisher RSS feeds. [Safety fetcher](./lib/data/nhtsaRobotaxi.ts) ·
  [News fetcher](./lib/data/robotaxiNews.ts)
- **Robotaxi rollout, mileage, and economics** use cited public observations,
  filings, and model inputs. The mileage counters display projections from
  dated readings. [Rollout and mileage data](./lib/data/robotaxiStatic.ts) ·
  [Economics inputs](./lib/data/robotaxiEconomics.ts)

None of the "manual" files should ever contain invented numbers — only
publicly confirmed facts, with a `lastUpdated` date.

## Getting started

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and use the SpaceX and Tesla
buttons to switch dashboards.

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
current App Store IPA and compare it with the local baseline. Each script runs
independently and passes its app identifiers to the shared
[`ipa_diff.py`](./ios-updates/ipa_diff.py) module. The goal is to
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

The local scripts default to iPhone. Use `--local` to compare the two newest
iPhone builds for the selected app
without downloading. The report in `ios-updates/reports/` starts with a brief
covering app components, main app settings, new English string keys, and asset
groups. Plists whose only decoded change is `BuildMachineOSBuild` share one
expandable entry per OS build transition. The component totals and full
inventory still include those files, with SHA-256 hashes for every added,
removed, or modified file. Signing and distribution changes have their own row
in the summary.

The highlights include previews and links for images, GIFs, and videos added
as standalone files in the IPA. Expand **All added media files** for every
original, including size variants. Keep the report's companion `_media` folder
beside the Markdown file when moving the report. Compiled catalogs such as
`Assets.car` appear in the file inventory.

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

#### Scheduled GitHub Actions reports

The [Tesla and Robotaxi App Updates workflow](./.github/workflows/tesla-and-robotaxi-app-updates.yml)
checks only the US App Store iPhone IPA for each app. Vercel Schedules checks
hourly and dispatches both apps on `main` when there is no active full run or
successful full run started in the last hour. Failed runs and single-app manual
runs do not satisfy that check. Tesla and Robotaxi have independent jobs and
checkpoints. Each job can produce one encrypted iPhone artifact per run.

Once a checkpoint exists, each job reports every distinct build that Apple
has started serving since that checkpoint. App Store IDs that point to the
same version and build produce a single comparison. The first run, or a run
after a lost checkpoint, starts with the latest pair of distinct builds. When
Apple lists a newer ID before serving its IPA, the next check retries. Raw
IPAs stay in the runner's temporary directory. The cache holds only version
and build identifiers.

In **Settings → Environments**, create `ios-app-reports`. Under **Deployment
branches and tags**, choose **Selected branches and tags** and add a **Branch**
rule for `main`. Add the three values under that environment's **Environment
secrets**. If you previously added them as repository secrets, remove those
copies after setting the environment secrets so jobs outside the environment
cannot access them.

To prepare the workflow, sign into
`ipatool` with an Apple Account that has acquired both free apps. Use a
file-backed `ipatool` session, such as the Windows Git Bash or Linux setup. From
the repository root, run the following to load the session into GitHub
Secrets. Set `ipatool_state_dir` to your actual state directory if you use
`XDG_STATE_HOME` or `XDG_DATA_HOME`.

```bash
ipatool_state_dir="$HOME/.ipatool"
session_files=(account)
for file in cookies anisette-v4 kbsync-v1; do
  if [[ -f "$ipatool_state_dir/$file" ]]; then
    session_files+=("$file")
  fi
done
set -o pipefail
tar -czf - -C "$ipatool_state_dir" "${session_files[@]}" | base64 | tr -d '\n\r' | gh secret set IPATOOL_STATE_B64 --env ios-app-reports
gh secret set IPATOOL_KEYCHAIN_PASSPHRASE --env ios-app-reports
gh secret set IOS_IPA_REPORT_PASSPHRASE --env ios-app-reports
```

Use the `ipatool` keychain passphrase for the second secret and a separate
strong passphrase for the third. Run **Tesla and Robotaxi App Updates**
manually from the Actions tab to verify the jobs. If Apple asks you to sign in
again, refresh the saved session and replace `IPATOOL_STATE_B64`.

Before deploying the schedule, add two sensitive variables to the Vercel
project's **Production** environment. Set `CRON_SECRET` to a random secret
that Vercel will send to the schedule handler. Set `IOS_APP_UPDATES_GITHUB_TOKEN`
to a fine-grained GitHub token scoped to this repository with **Actions: Read
and write**. After deploying, open **Schedules → ios-app-updates** in Vercel
to run the schedule on demand, check its history, or pause automatic runs.

When a report is produced, download and unpack the corresponding iPhone
Actions artifact. Decrypt
the included `.tar.gz.gpg` file with the report passphrase and extract the
resulting archive. Keep the report and companion media together when opening
the Markdown preview.

```bash
gpg --output Tesla-iphone-report.tar.gz --decrypt Tesla-iphone-report.tar.gz.gpg
mkdir -p report
tar -xzf Tesla-iphone-report.tar.gz -C report
```
