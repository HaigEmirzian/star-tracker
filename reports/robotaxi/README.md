# Robotaxi Tracker

Track verified Tesla Robotaxi vehicle additions in the United States and publish reviewed findings to X. The existing **Tesla Robotaxi Watch** ChatGPT task handles hourly research. Star Tracker holds the evidence and runs the publisher.

## System plan

- Start with the [TxDMV Tesla vehicle roster](https://txmccs.txdmv.gov/truckstop/companies/81edcff1-8a6e-4ed0-be1f-60668515e223/automated-motor-vehicles) and cross-check against [TxDMV's AV program reports](https://www.txdmv.gov/AVprogram). A listing on the Texas authorization roster establishes authorization, and the notification identifies it as such.
- Establish the first complete, comparable observation per source as its baseline. Store the observation time, source date, URL, total, and verified model counts in an aggregate JSON file under `reports/robotaxi/baselines/`, named after the source, such as `texas-txdmv.json`. Use a baseline-only PR to establish or refresh that comparison point. Keep the last complete observation if access fails or returns partial data.
- Check hourly. Use official counts of additions or comparable complete observations that establish growth. If the source only establishes net growth, report net additions to the roster. Include model counts only where supported.
- Expand beyond Texas as primary sources establish vehicle additions. California and Florida were the other original pilot candidates. Add them when comparable fleet data becomes available. Permit caps, service launches, and sightings are outside this watch's scope.
- This repository is public. Store aggregate counts, dates, and public source links. Keep raw VINs and individual vehicle identifiers out of records, PRs, and posts.

## Scheduled task handoff

Once this setup is on `main`, retarget the existing hourly **Tesla Robotaxi Watch** task to `HaigEmirzian/star-tracker`. The task checks current baselines, event files, and open findings PRs before writing. On confirmed additions, it opens or updates a ready-for-review PR against `main` from a dedicated branch. It includes the new event and updated baseline in the same PR, and explains the comparison and links the evidence in the description. Reuse the same PR for the same event. If a PR is pending for that source, check its proposed baseline to avoid overlapping deltas. A complete observation showing only removals or corrected counts can update the baseline through a baseline-only PR. If GitHub access fails, report the verified finding and failed handoff in ChatGPT.

A publishable finding is a new file at `reports/robotaxi/events/<event-id>.json`. Use a stable lowercase hyphenated ID tied to the source and effective date or snapshot identifier. Match the ID to the filename, and preserve it for pending PR updates and corrections. Use the source's effective date or the observation date for an undated live roster.

| JSON field | Value |
| --- | --- |
| `id` | Stable ID matching the filename |
| `jurisdiction` | State or locality, such as `Texas` |
| `type` | `authorization-roster`, `registration-roster`, or `operator-fleet` |
| `date` | Source or observation date as `YYYY-MM-DD` |
| `added` | Positive integer for the verified additions |
| `total` | Comparable total after the addition |
| `models` | Array of supported `{"name":"Cybercab","count":12}` entries, or `[]` |
| `sourceUrl` | Public primary HTTPS source |
| `net` | Optional boolean. Set to `true` when the source establishes net growth |

The [sample event](./example.json) uses illustrative numbers. The publisher formats the jurisdiction, addition count, scope, date, new total, and source. It includes the verified model breakdown when it fits and appends the Star Tracker link when configured.

## Set up X publishing

1. Sign in at the [X Developer Console](https://console.x.com/) as the account that will publish. Create or select an app, enable **OAuth 2.0**, and choose **Automated App / Bot** or **Web App** as the confidential app type. Register `http://127.0.0.1:8787/callback` exactly as a callback URL. Copy the **Client ID** and **Client Secret**. If the app needs billing enabled, add credits and set a spending limit. [App setup](https://docs.x.com/fundamentals/developer-apps) · [X API billing](https://docs.x.com/x-api/getting-started/pricing)
2. In Star Tracker, open **Settings → Environments → New environment** and create `robotaxi-x`. Restrict deployment branches to `main`. In **Environment secrets**, add `X_CLIENT_ID` and `X_CLIENT_SECRET`. [GitHub environment secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets#creating-secrets-for-an-environment)
3. In GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**, create an expiring token restricted to `HaigEmirzian/star-tracker`. Grant **Environments: Read and write**. Add it to `robotaxi-x` as `X_SECRET_WRITER_TOKEN`. The workflow uses it to store the rotated `X_REFRESH_TOKEN`. Renew the GitHub token before it expires. [GitHub environment secret permissions](https://docs.github.com/en/rest/actions/secrets#create-or-update-an-environment-secret)
4. From the updated checkout with Node.js 22+ and GitHub CLI installed, run the following in PowerShell. Open the printed URL and authorize the intended X account. The script requests `tweet.read`, `tweet.write`, `users.read`, and `offline.access`, then saves `X_REFRESH_TOKEN` directly in GitHub. [X OAuth setup](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code)

   ```powershell
   $env:X_CLIENT_ID = Read-Host "X OAuth 2.0 Client ID"
   $env:X_CLIENT_SECRET = Read-Host "X OAuth 2.0 Client Secret" -MaskInput
   $env:GH_TOKEN = Read-Host "GitHub fine-grained token" -MaskInput
   node scripts/authorize-robotaxi-x.mjs
   Remove-Item Env:X_CLIENT_ID, Env:X_CLIENT_SECRET, Env:GH_TOKEN
   ```

5. Under **Settings → Secrets and variables → Actions → Variables**, optionally set `STAR_TRACKER_URL` to the public Star Tracker page. On **Actions → Publish Robotaxi fleet additions → Run workflow**, select `main`, leave `event_id` as `example` and `publish` off, and check the job summary.
6. When ready, set the repository variable `ROBOTAXI_X_PUBLISH_ENABLED` to `true`. Merging a PR with a new event file now runs the publisher for the X account authorized above. To preview a merged event or publish one that merged before activation, run the workflow on `main` with that event's ID. Leave `publish` off for a preview or switch it on to publish. The example always runs in preview mode.

## Retries

Each live attempt reserves the event with a Git tag named `robotaxi-x/<event-id>` before sending the post. Repeated runs with that ID skip the attempt. The workflow summary links to each successful post. If X rejects a request or the result is uncertain, check the target account before deleting the reservation tag and manually dispatching that ID again. If X authorization expires or token rotation fails, repeat step 4. To pause public posts, set `ROBOTAXI_X_PUBLISH_ENABLED` to `false`.
