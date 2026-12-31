import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const output = join(root, "pages-dist");
const origin = "http://127.0.0.1:8081";
const publicOrigin = "https://swaggconsultingllc.github.io";

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(join(root, ".vercel/output/static"), output, { recursive: true });

const { CANON } = await import(pathToFileURL(join(root, "src/lib/canon.ts")).href);
const { bookPath } = await import(pathToFileURL(join(root, "src/lib/canon-paths.ts")).href);
const manifest = JSON.parse(await readFile(join(root, "public/texts/manifest.json"), "utf8"));

const sitemapResponse = await fetch(`${origin}/sitemap.xml`);
if (!sitemapResponse.ok) throw new Error(`Sitemap failed: ${sitemapResponse.status}`);
const sitemap = await sitemapResponse.text();
await writeFile(join(output, "sitemap.xml"), sitemap);
const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => {
  const url = new URL(match[1]);
  if (url.origin !== publicOrigin) throw new Error(`Wrong sitemap origin: ${url.origin}`);
  return url.pathname;
});

function directoryPath(pathname) {
  const url = new URL(pathname, publicOrigin);
  const lastSegment = url.pathname.split("/").pop() ?? "";
  if (!url.pathname.endsWith("/") && !lastSegment.includes(".")) url.pathname += "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

const paths = [...new Set(["/", "/canon/", ...CANON.map(bookPath), ...sitemapPaths].map(directoryPath))].sort();

const navigationGuard = `<script>document.addEventListener("click",function(event){const anchor=event.target.closest&&event.target.closest("a[href]");if(!anchor||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||anchor.target==="_blank")return;const url=new URL(anchor.href,location.href);if(url.origin!==location.origin)return;const lastSegment=url.pathname.split("/").pop()||"";if(!url.pathname.endsWith("/")&&!lastSegment.includes("."))url.pathname+="/";event.preventDefault();event.stopImmediatePropagation();location.assign(url.href)},true);</script>`;

function destination(pathname) {
  return pathname === "/" ? join(output, "index.html") : join(output, pathname.slice(1), "index.html");
}

function prepareHtml(html) {
  return html
    .replace('<script src="https://grok.com/grok-app-builder/extensions.js" defer></script>', "")
    .replace("</body>", `${navigationGuard}</body>`);
}

async function exportPage(pathname) {
  const response = await fetch(`${origin}${pathname}`);
  if (!response.ok) throw new Error(`${pathname}: HTTP ${response.status}`);
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("text/html")) throw new Error(`${pathname}: ${type}`);
  let html = await response.text();
  if (!html.includes("81 Canon")) throw new Error(`${pathname}: missing Canon content`);
  html = prepareHtml(html);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/);
  const expectedCanonical = new URL(directoryPath(pathname), publicOrigin).toString();
  if (canonical?.[1] !== expectedCanonical) {
    throw new Error(`${pathname}: canonical ${canonical?.[1] ?? "missing"} != ${expectedCanonical}`);
  }
  const target = destination(pathname);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
}

let cursor = 0;
async function worker() {
  while (cursor < paths.length) {
    const index = cursor++;
    await exportPage(paths[index]);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));

const notFound = await fetch(`${origin}/this-page-does-not-exist`);
if (notFound.status !== 404) throw new Error(`404 page returned ${notFound.status}`);
const notFoundHtml = prepareHtml(await notFound.text());
await writeFile(join(output, "404.html"), notFoundHtml);
await writeFile(join(output, ".nojekyll"), "");

const evidence = {
  publicOrigin,
  canonEntries: CANON.length,
  readableBooks: manifest.books.length,
  sitemapUrls: sitemapPaths.length,
  exportedHtmlPages: paths.length,
  freeAccess: true,
  price: 0,
};
await writeFile(join(output, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify(evidence, null, 2));
