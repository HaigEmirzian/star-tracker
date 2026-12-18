const WORKFLOW_URL =
  "https://api.github.com/repos/HaigEmirzian/star-tracker/actions/workflows/tesla-and-robotaxi-app-updates.yml";
const BRANCH = "main";
const FULL_CHECK_TITLE = "App Store check (Both)";
const HOUR_MS = 60 * 60 * 1000;

type WorkflowRun = {
  id: number;
  display_title: string;
  status: string;
  conclusion: string | null;
  run_started_at: string | null;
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
    const cutoff = Date.now() - HOUR_MS;
    const covered = runs.find((run) => {
      if (run.display_title !== FULL_CHECK_TITLE) return false;
      return run.status !== "completed" ||
        (run.conclusion === "success" &&
          run.run_started_at !== null && Date.parse(run.run_started_at) > cutoff);
    });
    if (covered) {
      return Response.json({
        result: covered.status === "completed" ? "recent-success" : "already-active",
        runId: covered.id,
      });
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

    return Response.json({ result: "dispatched" });
  } catch (error) {
    console.error("App Store workflow trigger could not contact GitHub", error);
    return Response.json({ error: "GitHub request failed" }, { status: 502 });
  }
}
