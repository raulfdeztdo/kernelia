// SPIKE (Amplify hosting). @aws-amplifygen3/adapter-nextjs 1.1.0 takes the
// OpenNext path on Next < 16.2 and hardcodes `moduleSystem: "cjs"` in the
// compute entrypoint, so it `require()`s the standalone `server.js`. This
// package is `"type": "module"`, so Next emits `server.js` as ESM and every
// cold start dies with "require() of ES Module ... not supported" (HTTP 502).
// Switch the entrypoint to `import()`. Fails loudly if the adapter changes
// shape, so an upgrade cannot silently skip the patch.
import { readFileSync, writeFileSync } from "node:fs";

const files = [
  ".amplify/compute/default/proxy-entrypoint.mjs",
  ".amplify/compute/middleware/proxy-entrypoint.mjs",
];

let patched = 0;
for (const file of files) {
  let src;
  try {
    src = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (!src.includes('moduleSystem: "cjs"')) continue;
  const entry = src.match(/serverEntry: "([^"]+)"/)?.[1];
  if (entry !== "./server.js") continue;
  writeFileSync(file, src.replace('moduleSystem: "cjs"', 'moduleSystem: "esm"'));
  console.log(`[fix-esm-entry] ${file}: moduleSystem cjs -> esm`);
  patched++;
}

if (patched === 0) {
  console.error("[fix-esm-entry] no entrypoint matched; check the adapter output");
  process.exit(1);
}
