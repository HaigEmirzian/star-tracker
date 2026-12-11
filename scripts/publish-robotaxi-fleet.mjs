import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const eventDirectory = "reports/robotaxi/events";
const examplePath = "reports/robotaxi/example.json";
const eventIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const postingUrl = "https://api.x.com/2/tweets";
const types = {
  "authorization-roster": "authorization roster",
  "registration-roster": "registration roster",
  "operator-fleet": "fleet",
};
const number = new Intl.NumberFormat("en-US");

function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || /\s/.test(value)) {
    throw new Error("Expected an HTTPS link without credentials.");
  }
  return url.href;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function formatPost(event, trackerUrl) {
  const { id, jurisdiction, type, date, added, total, models, sourceUrl, net = false } = event;
  if (typeof id !== "string" || id.length > 100 || !eventIdPattern.test(id) ||
      typeof jurisdiction !== "string" || !/^[A-Za-z][A-Za-z .'-]{1,39}$/.test(jurisdiction) ||
      !Object.hasOwn(types, type) || !validDate(date) || typeof net !== "boolean" ||
      !Number.isSafeInteger(added) || added < 1 ||
      !Number.isSafeInteger(total) || total < added) {
    throw new Error("Invalid Robotaxi fleet addition.");
  }

  if (!Array.isArray(models) || models.some(({ name, count }) =>
    typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9 -]{0,23}$/.test(name) ||
    !Number.isSafeInteger(count) || count < 1) ||
    new Set(models.map(({ name }) => name.toLowerCase())).size !== models.length ||
    models.reduce((sum, { count }) => sum + count, 0) > added) {
    throw new Error("Invalid Robotaxi model breakdown.");
  }

  const vehicle = added === 1 ? "vehicle" : "vehicles";
  const totalVehicles = total === 1 ? "vehicle" : "vehicles";
  const mix = models.map(({ name, count }) => `${number.format(count)} ${name}`).join(", ");
  const increase = net
    ? `Tesla Robotaxi's ${types[type]} grew by ${number.format(added)} ${vehicle}`
    : `Tesla Robotaxi added ${number.format(added)} ${vehicle} to its ${types[type]}`;
  const lines = [`${jurisdiction}: ${increase}. ${number.format(total)} ${totalVehicles} on ${date}.`];
  const links = [`Source: ${httpsUrl(sourceUrl)}`];
  if (trackerUrl) links.push(`Star Tracker: ${httpsUrl(trackerUrl)}`);

  // Body text is ASCII. X counts each URL as 23 characters.
  const linkWeight = links.reduce((sum, line) => sum + line.indexOf("https:") + 24, 0);
  if (mix && lines[0].length + linkWeight + mix.length + "Models: ".length + 1 <= 280) {
    lines.push(`Models: ${mix}`);
  }
  return [...lines, ...links].join("\n");
}

export async function exchangeXToken({ X_CLIENT_ID, X_CLIENT_SECRET }, params) {
  if (!X_CLIENT_ID || !X_CLIENT_SECRET) throw new Error("Set X_CLIENT_ID and X_CLIENT_SECRET.");
  const basic = Buffer.from(`${X_CLIENT_ID}:${X_CLIENT_SECRET}`).toString("base64");
  const response = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`X OAuth token exchange returned HTTP ${response.status}.`);
  const { access_token: accessToken, refresh_token: refreshToken } = await response.json();
  if (!accessToken) throw new Error("X returned no access token.");
  return { accessToken, refreshToken };
}

export function storeRefreshToken(repo, token, githubToken) {
  execFileSync("gh", ["secret", "set", "X_REFRESH_TOKEN", "--env", "robotaxi-x", "--repo", repo], {
    env: githubToken ? { ...process.env, GH_TOKEN: githubToken } : process.env,
    input: token,
    stdio: ["pipe", "ignore", "ignore"],
    timeout: 20_000,
  });
}

async function renewXAccess(env, saveRefreshToken) {
  const { GITHUB_REPOSITORY: repo, X_REFRESH_TOKEN: current, X_SECRET_WRITER_TOKEN: writer } = env;
  if (!current || !writer) throw new Error("Set X_REFRESH_TOKEN and X_SECRET_WRITER_TOKEN in robotaxi-x.");
  // Verify write access before redeeming a refresh token that X may rotate.
  saveRefreshToken(repo, current, writer);
  const { accessToken, refreshToken } = await exchangeXToken(env, {
    grant_type: "refresh_token",
    refresh_token: current,
  });
  if (refreshToken && refreshToken !== current) {
    try {
      saveRefreshToken(repo, refreshToken, writer);
    } catch {
      saveRefreshToken(repo, refreshToken, writer);
    }
  }
  return accessToken;
}

function refsEndpoint(env) {
  return `${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/git`;
}

async function eventIsReserved(id, env) {
  const existing = await fetch(`${refsEndpoint(env)}/ref/tags/robotaxi-x/${id}`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (existing.status === 404) return false;
  if (existing.ok) return true;
  throw new Error(`Could not check ${id} in GitHub (HTTP ${existing.status}).`);
}

async function reserveEvent(id, env) {
  const ref = `tags/robotaxi-x/${id}`;
  const endpoint = refsEndpoint(env);
  const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, "Content-Type": "application/json" };
  const response = await fetch(`${endpoint}/refs`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ref: `refs/${ref}`, sha: env.GITHUB_SHA }),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 201) return true;
  if (response.status === 409 || response.status === 422) {
    if (await eventIsReserved(id, env)) return false;
  }
  throw new Error(`Could not reserve ${id} in GitHub (HTTP ${response.status}).`);
}

function selectedFiles(env, input) {
  if (input === "example") return [examplePath];
  if (input) {
    if (input.length > 100 || !eventIdPattern.test(input)) throw new Error("Invalid event ID.");
    return [`${eventDirectory}/${input}.json`];
  }
  const { before } = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  if (!/^[a-f0-9]{40}$/.test(before ?? "") || /^0+$/.test(before)) {
    throw new Error("Expected a push to an existing branch.");
  }
  return execFileSync("git", ["diff", "--name-only", "--diff-filter=A", "--no-renames", "-z",
    before, env.GITHUB_SHA, "--", eventDirectory], { encoding: "utf8" })
    .split("\0").filter((file) => file.endsWith(".json"));
}

export async function main(env, saveRefreshToken = storeRefreshToken) {
  const publish = env.PUBLISH_ON_X === "true" && env.GITHUB_REF === "refs/heads/main";
  const files = selectedFiles(env, env.EVENT_ID);
  const events = files.map((file) => {
    const event = JSON.parse(readFileSync(file, "utf8"));
    if (file !== examplePath && file !== `${eventDirectory}/${event.id}.json`) {
      throw new Error(`Event ID must match its filename: ${file}`);
    }
    return { file, id: event.id, text: formatPost(event, env.STAR_TRACKER_URL) };
  });
  let accessToken;
  for (const { file, id, text } of events) {
    if (!publish || file === examplePath) {
      console.log(`Dry run for ${id}\n${text}\n`);
      if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### Dry run · ${id}\n\n~~~text\n${text}\n~~~\n\n`);
      continue;
    }
    if (await eventIsReserved(id, env)) {
      console.log(`Skipping ${id}. A previous run reserved this event.`);
      continue;
    }
    accessToken ??= await renewXAccess(env, saveRefreshToken);
    if (!(await reserveEvent(id, env))) {
      console.log(`Skipping ${id}. A previous run reserved this event.`);
      continue;
    }
    try {
      const response = await fetch(postingUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`X returned HTTP ${response.status}.`);
      const postId = (await response.json()).data?.id;
      if (typeof postId !== "string" || !/^\d+$/.test(postId)) throw new Error("X returned no post ID.");
      const postUrl = `https://x.com/i/web/status/${postId}`;
      console.log(`Published ${id}: ${postUrl}`);
      if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `- ${id} · ${postUrl}\n`);
    } catch (error) {
      throw new Error(`${id}: ${error.message} Check the X account before clearing tag robotaxi-x/${id}.`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.env).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
