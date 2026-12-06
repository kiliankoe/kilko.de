// Runs all importers (continuing past per-source failures), then regenerates
// the markdown under content/feed/. Order matters: Mastodon before Bluesky,
// since cross-post dedup matches new Bluesky posts against Mastodon items.

import { generateContent } from "./generate-content.ts";
import { importBluesky } from "./import/bluesky.ts";
import { importBookwyrm } from "./import/bookwyrm.ts";
import { importGithub } from "./import/github.ts";
import { importLetterboxd } from "./import/letterboxd.ts";
import { importMastodon } from "./import/mastodon.ts";

const importers: [string, () => Promise<void>][] = [
  ["mastodon", importMastodon],
  ["bluesky", importBluesky],
  ["github", importGithub],
  ["bookwyrm", importBookwyrm],
  ["letterboxd", importLetterboxd],
];

let failures = 0;
for (const [name, run] of importers) {
  try {
    await run();
  } catch (error) {
    failures++;
    console.error(`${name}: FAILED — ${error}`);
  }
}

generateContent();

if (failures === importers.length) process.exit(1);
