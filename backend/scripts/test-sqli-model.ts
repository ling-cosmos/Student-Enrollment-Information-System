// Checks that the TypeScript detector gives the same scores as the Python model.
// Run: node --experimental-strip-types scripts/test-sqli-model.ts
import { readFileSync } from "node:fs";
import { createDetector, scanValues, type SqliModel } from "../lib/sqli/detector.ts";

const model = JSON.parse(readFileSync(new URL("../lib/sqli/model.json", import.meta.url), "utf8")) as SqliModel;
const reference = JSON.parse(readFileSync(new URL("../lib/sqli/model.reference.json", import.meta.url), "utf8")) as {text:string;score:number;confidence:number}[];
const detect = createDetector(model);
let failed = 0;
for (const row of reference) {
  const got = detect(row.text);
  const ok = Math.abs(got.score - row.score) < 1e-4 && Math.abs(got.confidence - row.confidence) < 1e-4;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${got.score.toFixed(4).padStart(8)} (python ${row.score.toFixed(4).padStart(8)})  ${(got.confidence * 100).toFixed(1).padStart(5)}%  ${JSON.stringify(row.text)}`);
}
const finding = scanValues(detect, Object.entries({ first_name: "Juan", password: "x' OR 1=1 --", address: { line: "1' AND SLEEP(5)#" } }));
if (finding?.field !== "address.line" || !finding.isAttack) { failed++; console.log("FAIL scanValues", finding); }
else console.log("ok   scanValues picks address.line and skips password");
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
