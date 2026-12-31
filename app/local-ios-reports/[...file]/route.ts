import { readFile } from "node:fs/promises";
import path from "node:path";

// Only the local reader needs the full comparison. Production serves static articles.
export async function GET(request: Request, context: { params: Promise<{ file: string[] }> }) {
  const host = request.headers.get("host") ?? "";
  if (process.env.NODE_ENV !== "development" || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) {
    return new Response(null, { status: 404 });
  }

  const { file } = await context.params;
  const name = file.join("/");
  const index = name === "index.html";
  const article = /^(tesla|robotaxi)-\d+(\.\d+)*\.html$/.test(name);
  const cover = name === "model-y.webp" || name === "cybercab.webp";
  const media = /^(tesla|robotaxi)-\d+(\.\d+)*_media\/[a-f0-9]{64}\.(png|jpe?g|webp|gif)$/;
  if (!index && !article && !cover && !media.test(name)) return new Response(null, { status: 404 });

  const type = name.endsWith(".jpg") ? "jpeg" : path.extname(name).slice(1);
  try {
    const filename = path.join(process.cwd(), "ios-updates", "reports", "local-view", name);
    return new Response(await readFile(filename), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": index || article ? "text/html; charset=utf-8" : "image/" + type,
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-popups",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    if (index) return Response.redirect(new URL("/ios-release-notes/index.html", request.url));
    return new Response(null, { status: 404 });
  }
}
