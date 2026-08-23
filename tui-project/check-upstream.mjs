#!/usr/bin/env node
// Tracks the upstream PenguinHarness version this TUI build is based on.
//
// Compares the local baseline (the monorepo version in package.json — the upstream tag
// our tree was imported from) with the newest upstream tag, and prints the exact
// follow-up procedure when we are behind. Exit code 0 = current, 1 = behind/upstream
// unreachable (CI-friendly).
//
// Usage: node tui-project/check-upstream.mjs [--json]
import { readFile } from "node:fs/promises";

const UPSTREAM = "Prism-Shadow/penguin-harness";

const semver = (s) => (s.match(/^v?(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number);
const cmp = (a, b) => {
  const [x, y] = [semver(a), semver(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const local = pkg.version;

let upstream = null;
let error = null;
for (let attempt = 1; attempt <= 3 && upstream === null && error === null; attempt++) {
  try {
    const res = await fetch(`https://api.github.com/repos/${UPSTREAM}/tags?per_page=100`, {
      headers: {
        "User-Agent": "penguin-tui-upstream-check",
        Accept: "application/vnd.github+json",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const tags = (await res.json())
      .map((t) => t.name)
      .filter((n) => /^\d/.test(n.replace(/^v/, "")));
    if (tags.length === 0) throw new Error("no version tags found");
    upstream = tags.sort(cmp).at(-1).replace(/^v/, "");
  } catch (err) {
    if (attempt === 3) error = err.message;
    else await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify({
      local,
      upstream,
      error,
      status: error ? "unknown" : cmp(local, upstream) >= 0 ? "current" : "behind",
    }),
  );
} else if (error) {
  console.error(`upstream check failed: ${error}`);
  console.error(`local baseline: ${local} (cannot confirm it is current)`);
} else if (cmp(local, upstream) >= 0) {
  console.log(`up to date: local ${local} >= upstream ${upstream}`);
} else {
  console.log(`UPSTREAM MOVED: local baseline ${local}, upstream ${UPSTREAM}@${upstream}`);
  console.log(
    `
The TUI should be rebased before the on-disk formats drift. Procedure:

  1. git clone https://github.com/Prism-Shadow/penguin-harness.git upstream-check
     cd upstream-check && git checkout ${upstream}
  2. git apply <this repo>/tui-project/penguin-tui-feature.patch
     # resolve any conflicts (expected around i18n.ts / render.ts / chat.ts)
  3. Verify: corepack pnpm install --frozen-lockfile &&
             corepack pnpm -r typecheck && corepack pnpm -r test &&
             corepack pnpm --filter @prismshadow/penguin-cli build
  4. Redeploy the CLI overlay (INSTALL.md §3 path B) and re-run the e2e suites.
  5. Commit, tag tui-vX.Y.Z, update DEVLOG/ROADMAP/RELEASES, push.
`,
  );
}
process.exit(!error && upstream !== null && cmp(local, upstream) >= 0 ? 0 : 1);
