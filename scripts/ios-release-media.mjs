// Render only media already reviewed for publication. Never read the private archive here.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const app = process.argv[2];
const apps = ["tesla", "robotaxi"];
if (!apps.includes(app)) {
  throw new Error("Usage: node scripts/ios-release-media.mjs tesla|robotaxi");
}

const root = fileURLToPath(new URL("../public/ios-release-notes/", import.meta.url));
const folder = join(root, "media", app);
mkdirSync(folder, { recursive: true });
const files = readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
const groups = new Map();
const videoExtensions = new Set(["mp4", "webm", "m4v"]);
for (const file of files) {
  const match = /^([a-z0-9-]+)(?:@([1-9])x)?\.(png|apng|webp|avif|jpe?g|gif|mp4|webm|m4v)$/.exec(file.name);
  if (!file.isFile() || !match) throw new Error("Check media filename: " + file.name);
  const [, slug, scale, ext] = match;
  const key = videoExtensions.has(ext) ? file.name : slug + "." + ext;
  if (!groups.has(key)) groups.set(key, { slug, ext, variants: [] });
  groups.get(key).variants.push({ src: "media/" + app + "/" + file.name, scale });
}

function card({ slug, ext, variants }) {
  const label = slug.replace(/-(light|dark)$/, " · $1").replaceAll("-", " ").replace(/^model y /, "Model Y ").replace(/^wifi /, "Wi-Fi ").replace(/^./, s => s.toUpperCase());
  const { src } = variants.at(-1);
  if (videoExtensions.has(ext)) {
    return [
      '          <figure class="tile">',
      '            <video controls playsinline preload="metadata" aria-label="' + label + '" src="' + src + '"></video>',
      '            <figcaption><a href="' + src + '" target="_blank" rel="noopener">' + label + ' ↗</a></figcaption>',
      '          </figure>',
    ].join("\n");
  }

  const id = "view-" + app + "-" + slug + "-" + ext;
  const small = variants[0].src;
  const links = variants.map(v =>
    '<a href="' + v.src + '" target="_blank" rel="noopener">' + (v.scale ? v.scale + '×' : 'Full size') + ' ↗</a>'
  ).join(" ");
  return [
    '          <button type="button" class="tile ' + (slug.endsWith("-light") ? "light" : "dark") + '" popovertarget="' + id + '">',
    '            <img src="' + small + '" alt="" loading="lazy">',
    '            <span>' + label + '</span>',
    '          </button>',
    '          <figure class="viewer" id="' + id + '" popover="auto">',
    '            <figcaption><strong>' + label + '</strong><button type="button" popovertarget="' + id + '" popovertargetaction="hide">Close</button></figcaption>',
    '            <img src="' + src + '" alt="' + label + '" loading="lazy">',
    '            <div>' + links + '</div>',
    '          </figure>',
  ].join("\n");
}

const article = join(root, app + ".html");
const html = readFileSync(article, "utf8");
const section = /      <section class="block" id="media">[\s\S]*?<\/section>/g;
if (html.match(section)?.length !== 1) throw new Error("Expected one added media section");
const contents = [
  '      <section class="block" id="media">',
  '        <h2>Added media <span class="total">· ' + files.length + '</span></h2>',
];
if (files.length) {
  if (groups.size !== files.length) contents.push('        <p>Each preview groups the available sizes of the same artwork.</p>');
  contents.push('        <div class="gallery">', ...Array.from(groups.values(), card), '        </div>');
} else {
  contents.push('        <p>No new standalone images, animations or videos appeared in this build.</p>');
}
contents.push('      </section>');
const title = html.match(/<title>([^<]+) · iOS Release Notes<\/title>/)?.[1];
if (!title) throw new Error("Expected a release title for " + app);

const galleryName = app + "-media.html";
const nav = [
  '  <nav>',
  '    <a href="/">Home</a>',
  '    <a href="index.html">iOS Release Notes</a>',
  '    <a href="' + galleryName + '">View all media</a>',
  '  </nav>',
];
const updated = html.replace(section, () => contents.join("\n"))
  .replace(/  <nav>[\s\S]*?<\/nav>/, () => nav.join("\n"));

const gallery = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'">
  <title>${title} media · iOS Release Notes</title>
  <link rel="stylesheet" href="notes.css">
</head>
<body>
  <nav>
    <a href="/">Home</a>
    <a href="index.html">iOS Release Notes</a>
    <a href="${app}.html">${title}</a>
  </nav>
  <main class="media-page">
    <h1>${title} media</h1>
${contents.join("\n")}
  </main>
</body>
</html>
`;
writeFileSync(article, updated);
writeFileSync(join(root, galleryName), gallery);
