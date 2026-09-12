/**
 * Downloads a cover for each game that has an `igdb_url` and no `cover`.
 *
 * Usage: bun run scripts/cover-sync.ts
 *
 * Depends on backloggd.com and igdb.com.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const GAMES_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "content",
  "games",
);
const IGDB_URL =
  /^https:\/\/www\.igdb\.com\/games\/([a-z0-9-]+)\/?(?:[?#].*)?$/;
const OG_IMAGE =
  /property="og:image" content="https:\/\/images\.igdb\.com\/igdb\/image\/upload\/t_\w+\/(\w+)\.jpg"/;

type Outcome = "ok" | "skip" | "fail";
type Result = [Outcome, string];

const TAG: Record<Outcome, string> = {
  ok: "[ ok ]",
  skip: "[skip]",
  fail: "[fail]",
};

function readField(frontmatter: string, key: string): string | undefined {
  return frontmatter
    .match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1]
    ?.trim()
    .replace(/^["']|["']$/g, "");
}

async function sync(file: string): Promise<Result> {
  const path = join(GAMES_DIR, file);
  const source = await readFile(path, "utf8");
  const frontmatter = source.match(/^---\n([\s\S]*?)\n---/)?.[1];
  if (!frontmatter) return ["skip", "no frontmatter"];
  if (readField(frontmatter, "cover")) return ["skip", "cover exists"];

  const igdbUrl = readField(frontmatter, "igdb_url");
  if (!igdbUrl) return ["skip", "no igdb_url"];
  const igdbSlug = igdbUrl.match(IGDB_URL)?.[1];
  if (!igdbSlug) return ["fail", "igdb_url is not an IGDB game page"];

  const page = await fetch(`https://backloggd.com/games/${igdbSlug}/`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!page.ok) return ["fail", `Backloggd: HTTP ${page.status}`];
  const html = await page.text();
  if (!html.includes(`href="https://www.igdb.com/games/${igdbSlug}"`)) {
    return ["fail", "Backloggd page does not link to igdb_url"];
  }
  const imageId = html.match(OG_IMAGE)?.[1];
  if (!imageId) return ["fail", "no cover on the Backloggd page"];

  const image = await fetch(
    `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${imageId}.jpg`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!image.ok || !image.headers.get("content-type")?.startsWith("image/")) {
    return ["fail", `cover download: HTTP ${image.status}`];
  }

  const slug = basename(file, ".md");
  await writeFile(
    join(GAMES_DIR, `${slug}.jpg`),
    Buffer.from(await image.arrayBuffer()),
  );
  await writeFile(
    path,
    source.replace(/\n---/, `\ncover: "./${slug}.jpg"\n---`),
  );
  return ["ok", `saved ${imageId}`];
}

const files = (await readdir(GAMES_DIR)).filter((f) => f.endsWith(".md"));
const paths = files.map((f) => relative(process.cwd(), join(GAMES_DIR, f)));
const results = await Promise.all(
  files.map((f) => sync(f).catch((error): Result => ["fail", String(error)])),
);

const width = Math.max(0, ...paths.map((p) => p.length));
const count = (o: Outcome) => results.filter(([r]) => r === o).length;

console.log(
  [
    ...results.map(
      ([outcome, message], i) =>
        `${TAG[outcome]} ${paths[i].padEnd(width)}  ${message}`,
    ),
    "",
    `scanned ${files.length} · saved ${count("ok")} · ` +
      `skipped ${count("skip")} · failed ${count("fail")}`,
  ].join("\n"),
);
