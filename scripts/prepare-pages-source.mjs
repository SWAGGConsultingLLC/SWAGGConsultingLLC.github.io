import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const publicOrigin = "https://swaggconsultingllc.github.io";
const description =
  "Explore the 81-book Ethiopian Orthodox Bible canon and read available public-domain English texts free online.";

async function update(relativePath, transform) {
  const path = join(root, relativePath);
  const before = await readFile(path, "utf8");
  const after = transform(before);
  if (after === before) throw new Error(`No static configuration applied to ${relativePath}`);
  await writeFile(path, after);
}

await update("src/lib/canon-paths.ts", (source) => {
  let next = source.replace(
    /export const SITE_URL = "[^"]+";/,
    `export const SITE_URL = "${publicOrigin}";`,
  );
  next = next.replace(
    /export function absoluteUrl\(path: string\): string \{[\s\S]*?\n\}/,
    `export function absoluteUrl(path: string): string {\n  const url = new URL(path, SITE_URL);\n  if (!url.pathname.endsWith("/")) url.pathname += "/";\n  return url.toString();\n}`,
  );
  if (!next.includes(publicOrigin) || !next.includes('url.pathname += "/"')) {
    throw new Error("Canonical URL configuration was not applied");
  }
  return next;
});

await update("public/robots.txt", (source) => {
  const next = source.replace(/^Sitemap: .+$/m, `Sitemap: ${publicOrigin}/sitemap.xml`);
  if (!next.includes(`Sitemap: ${publicOrigin}/sitemap.xml`)) {
    throw new Error("Sitemap origin was not applied");
  }
  return next;
});

await update("src/lib/og/site.json", (source) => {
  const site = JSON.parse(source);
  site.description = description;
  return `${JSON.stringify(site, null, 2)}\n`;
});
