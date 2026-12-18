import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../app/api/schedules/ios-app-updates/route.ts";

const baseRun = {
  id: 99,
  display_title: "App Store check (Both)",
  status: "completed",
  conclusion: "success",
  created_at: "2026-12-18T14:17:56Z",
};

async function invoke(t, { now = "2026-12-18T15:17:00Z", runs = [], dispatchStatus = 200, authorized = true } = {}) {
  const calls = [];
  t.mock.method(Date, "now", () => Date.parse(now));
  t.mock.method(console, "info", () => {});
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    if (url.includes("/runs?")) return Response.json({ workflow_runs: runs });
    if (dispatchStatus === 204) return new Response(null, { status: 204 });
    return Response.json({ workflow_run_id: 100 }, { status: dispatchStatus });
  });

  const response = await POST(new Request("http://localhost/api/schedules/ios-app-updates", {
    method: "POST",
    headers: authorized ? { authorization: "Bearer schedule-test" } : {},
  }));
  return { status: response.status, body: await response.json(), calls };
}

process.env.CRON_SECRET = "schedule-test";
process.env.IOS_APP_UPDATES_GITHUB_TOKEN = "github-test";

test("dispatches the next slot even though the previous run is less than an hour old", async (t) => {
  const { status, body, calls } = await invoke(t, { runs: [baseRun] });
  assert.equal(status, 200);
  assert.deepEqual(body, {
    result: "dispatched",
    slot: "2026-12-18T15:17:00.000Z",
    runId: 100,
    runUrl: "https://github.com/HaigEmirzian/star-tracker/actions/runs/100",
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), { ref: "main", inputs: { app: "Both" } });
});

test("skips a successful Both run already in the same slot, including a delayed delivery", async (t) => {
  const { body, calls } = await invoke(t, {
    now: "2026-12-18T15:31:00Z",
    runs: [{ ...baseRun, created_at: "2026-12-18T15:17:00Z" }],
  });
  assert.equal(body.result, "slot-success");
  assert.equal(body.runId, 99);
  assert.equal(calls.length, 1);
});

for (const status of ["queued", "in_progress"]) {
  test("skips when a Both run is " + status + " even from the prior slot", async (t) => {
    const { body, calls } = await invoke(t, { runs: [{ ...baseRun, status, conclusion: null }] });
    assert.equal(body.result, "already-active");
    assert.equal(calls.length, 1);
  });
}

test("a failed Both run or a single-app success does not cover the slot", async (t) => {
  const created_at = "2026-12-18T15:17:05Z";
  const { body } = await invoke(t, {
    now: "2026-12-18T15:25:00Z",
    runs: [
      { ...baseRun, created_at, conclusion: "failure" },
      { ...baseRun, created_at, display_title: "App Store check (Tesla)" },
    ],
  });
  assert.equal(body.result, "dispatched");
});

test("a slot can cross midnight UTC", async (t) => {
  const { body } = await invoke(t, {
    now: "2026-12-19T00:05:00Z",
    runs: [{ ...baseRun, created_at: "2026-12-18T23:17:56Z" }],
  });
  assert.equal(body.slot, "2026-12-18T23:17:00.000Z");
  assert.equal(body.result, "slot-success");
});

test("an accepted dispatch without a body does not retry", async (t) => {
  const { body, calls } = await invoke(t, { dispatchStatus: 204 });
  assert.equal(body.result, "dispatched");
  assert.equal(body.runId, null);
  assert.equal(calls.length, 2);
});

test("returns an error on a rejected dispatch without retrying", async (t) => {
  const { status, calls } = await invoke(t, { dispatchStatus: 403 });
  assert.equal(status, 502);
  assert.equal(calls.length, 2);
});

test("rejects unauthorized callers before contacting GitHub", async (t) => {
  const { status, calls } = await invoke(t, { authorized: false });
  assert.equal(status, 401);
  assert.equal(calls.length, 0);
});
