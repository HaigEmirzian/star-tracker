import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { exchangeXToken, storeRefreshToken } from "./publish-robotaxi-fleet.mjs";

const redirect = new URL("http://127.0.0.1:8787/callback");
const repo = "HaigEmirzian/star-tracker";

async function authorize() {
  const { X_CLIENT_ID, X_CLIENT_SECRET } = process.env;
  if (!X_CLIENT_ID || !X_CLIENT_SECRET) throw new Error("Set X_CLIENT_ID and X_CLIENT_SECRET.");
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const authorizeUrl = new URL("https://x.com/i/oauth2/authorize");
  authorizeUrl.search = new URLSearchParams({
    response_type: "code",
    client_id: X_CLIENT_ID,
    redirect_uri: redirect.href,
    scope: "tweet.read tweet.write users.read offline.access",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });

  const code = await new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const callback = new URL(request.url, redirect);
      if (callback.pathname !== redirect.pathname || callback.searchParams.get("state") !== state) {
        response.writeHead(400, { "Content-Type": "text/plain" }).end("Invalid OAuth callback.");
        return;
      }
      const code = callback.searchParams.get("code");
      response.writeHead(code ? 200 : 400, { "Content-Type": "text/plain", "Cache-Control": "no-store" })
        .end(code ? "Authorization received. See your terminal for the result." : "X authorization did not complete.");
      clearTimeout(timer);
      server.close();
      if (code) resolve(code);
      else reject(new Error("X authorization did not complete."));
    });
    const timer = setTimeout(() => {
      server.close();
      reject(new Error("X authorization timed out."));
    }, 5 * 60_000);
    server.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    server.listen(Number(redirect.port), redirect.hostname, () => {
      console.log(`Open this URL while signed in to the X account that will publish posts:\n${authorizeUrl}`);
    });
  });

  const { refreshToken } = await exchangeXToken(process.env, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirect.href,
    code_verifier: verifier,
  });
  if (!refreshToken) throw new Error("X returned no refresh token. Check the offline.access scope.");
  storeRefreshToken(repo, refreshToken, process.env.GH_TOKEN);
  console.log("Saved X_REFRESH_TOKEN in Star Tracker's robotaxi-x GitHub environment.");
}

authorize().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
