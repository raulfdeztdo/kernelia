// Phase 9.F (AWS Amplify hosting, context-docs/amplify-hosting.md §3).
// @aws-amplifygen3/adapter-nextjs 1.1.0 takes the OpenNext path on
// Next < 16.2 and hardcodes `moduleSystem: "cjs"` in the server function's
// entrypoint, so it `require()`s the standalone `server.js`. This package is
// `"type": "module"`, so Next emits `server.js` as ESM and every cold start
// died with "require() of ES Module ... not supported" (HTTP 502).
// Switch that entrypoint to `import()`. Idempotent: an entrypoint already on
// "esm" passes. Anything else (file missing, other entry, other shape) exits
// 1, so an adapter upgrade cannot silently skip or break the patch. The
// middleware function needs nothing: it already loads `server.mjs` as ESM.
import { readFileSync, writeFileSync } from "node:fs";

const FILE = ".amplify/compute/default/proxy-entrypoint.mjs";

function fail(reason) {
  console.error(`[fix-esm-entry] ${FILE}: ${reason}; check the adapter output`);
  process.exit(1);
}

let src;
try {
  src = readFileSync(FILE, "utf8");
} catch {
  fail("not found");
}

if (src.match(/serverEntry: "([^"]+)"/)?.[1] !== "./server.js") {
  fail('serverEntry is not "./server.js"');
}

if (src.includes('moduleSystem: "esm"')) {
  console.log(`[fix-esm-entry] ${FILE}: already esm`);
} else if (src.includes('moduleSystem: "cjs"')) {
  writeFileSync(FILE, src.replace('moduleSystem: "cjs"', 'moduleSystem: "esm"'));
  console.log(`[fix-esm-entry] ${FILE}: moduleSystem cjs -> esm`);
} else {
  fail("no moduleSystem field");
}
