const REPO = "HaigEmirzian/star-tracker";
const WORKFLOW_URL =
  `https://api.github.com/repos/${REPO}/actions/workflows/tesla-and-robotaxi-app-updates.yml`;
const BRANCH = "main";
const FULL_CHECK_TITLE = "App Store check (Both)";
const HOUR_MS = 60 * 60 * 1000;
// Keep this offset in sync with the :17 UTC cron in vercel.json.
const SLOT_OFFSET_MS = 17 * 60 * 1000;

function runLink(runId: number | null) {
  return { runId, runUrl: runId === null ? null : `https://github.com/${REPO}/actions/runs/${runId}` };
}

type WorkflowRun = {
  id: number;
  display_title: string;
  status: string;
  conclusion: string | null;
  created_at: string;
};

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = process.env.IOS_APP_UPDATES_GITHUB_TOKEN;
  if (!token) {
    return Response.json({ error: "GitHub token is missing" }, { status: 503 });
  }

  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2026-03-10",
  };

  // Capture the slot before any network delay from this invocation.
  const slotStart = Math.floor((Date.now() - SLOT_OFFSET_MS) / HOUR_MS) * HOUR_MS + SLOT_OFFSET_MS;
  const slot = new Date(slotStart).toISOString();

  try {
    const history = await fetch(
      `${WORKFLOW_URL}/runs?branch=${BRANCH}&event=workflow_dispatch&per_page=100`,
      { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    if (!history.ok) {
      console.error("Unable to list App Store workflow runs", history.status);
      return Response.json({ error: "GitHub run history is unavailable" }, { status: 502 });
    }

    const { workflow_runs: runs }: { workflow_runs: WorkflowRun[] } = await history.json();
    const fullRuns = runs.filter((run) => run.display_title === FULL_CHECK_TITLE);
    const active = fullRuns.find((run) => run.status !== "completed");
    const succeeded = fullRuns.find((run) => {
      const created = Date.parse(run.created_at);
      return run.conclusion === "success" && created >= slotStart && created < slotStart + HOUR_MS;
    });
    const covered = active ?? succeeded;
    if (covered) {
      const outcome = {
        result: active ? "already-active" : "slot-success",
        slot,
        ...runLink(covered.id),
      };
      console.info("App Store workflow schedule", outcome);
      return Response.json(outcome);
    }

    const dispatch = await fetch(`${WORKFLOW_URL}/dispatches`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ ref: BRANCH, inputs: { app: "Both" } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!dispatch.ok) {
      console.error("Unable to dispatch App Store workflow", dispatch.status);
      return Response.json({ error: "GitHub rejected the dispatch" }, { status: 502 });
    }

    // An accepted dispatch must not be retried just because its response lacks a run ID.
    const receipt = await dispatch.json().catch(() => null);
    const id = receipt?.workflow_run_id;
    const outcome = {
      result: "dispatched",
      slot,
      ...runLink(Number.isSafeInteger(id) && id > 0 ? id : null),
    };
    console.info("App Store workflow schedule", outcome);
    return Response.json(outcome);
  } catch (error) {
    console.error("App Store workflow trigger could not contact GitHub", error);
    return Response.json({ error: "GitHub request failed" }, { status: 502 });
  }
}
