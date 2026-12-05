import { expect, test } from "bun:test";
import { join } from "node:path";
import type { JsonObject } from "../tools/src/json.ts";
import { writeKernelRecord, writeOperatorRecord } from "../tools/src/scaffold.ts";
import { entriesUnder, LIMITS, ledger, ledgerRefusal, ledgerWithRun } from "./support.ts";

const RUN = "projects/alpha/runs/first";
const CONTRACT = "projects/alpha/contracts/pr1";
const REQUEST = `${RUN}/requests/1.json`;
const request = { schema: "budget-request@1", date: "2026-12-05", goal: CONTRACT, amount: 600, reason: "one more attempt", spent: 3600 };
const decision = { schema: "budget-decision@1", date: "2026-12-05", request: REQUEST, outcome: "approved", ceiling: 40000, reason: "Worth finishing." };
const halt = { schema: "halt@1", date: "2026-12-05", cause: "operator-stop", goals: [CONTRACT] };
const ROUND = `${RUN}/goals/pr1/rounds/a1-r1.json`;
const vouch = { schema: "vouch@1", date: "2026-12-05", round: ROUND, seat: "security", cause: "no runtime", evidence: `${CONTRACT}/evidence/demo.md`, blob: "b".repeat(40), reason: "The demo stands in." };

// The message the operator's write refuses `record` at `path` with.
function refusal(root: string, path: string, record: JsonObject): string {
  return ledgerRefusal(() => writeOperatorRecord(root, { path, record }), path);
}

test("the operator's write puts each of their kinds inside a run, a budget decision beside a kernel's request, a vouch and a limits version, and the ledger stays valid", () => {
  const root = ledgerWithRun();
  writeKernelRecord(root, { path: REQUEST, record: request });
  const written: readonly (readonly [string, JsonObject])[] = [
    [`${RUN}/requests/1-decision.json`, decision],
    [`${RUN}/vouches/1.json`, vouch],
    [`${RUN}/limits/2.json`, LIMITS],
  ];
  for (const [path, record] of written) {
    expect(writeOperatorRecord(root, { path, record })).toBe(path);
    expect(ledger(["validate"], root)).toMatchObject({ code: 0, stdout: "the ledger is valid\n" });
  }
  expect(entriesUnder(join(root, RUN, "requests"))).toStrictEqual(["1-decision.json", "1.json"]);
});

test("the operator's write refuses a kernel's kinds, an invalid record, a path outside a run or already taken, and a write the ledger would not be valid with, writing nothing", () => {
  const root = ledgerWithRun();
  writeKernelRecord(root, { path: REQUEST, record: request });
  const before = entriesUnder(join(root, RUN));
  const writes = "which the operator does not write; the operator writes limits, budget-decision, vouch";
  const refusals: readonly (readonly [string, JsonObject, string])[] = [
    [`${RUN}/halt.json`, halt, `${RUN}/halt.json: schema: is a halt record, ${writes}`],
    [`${RUN}/requests/2.json`, request, `${RUN}/requests/2.json: schema: is a budget-request record, ${writes}`],
    [`${RUN}/requests/1-decision.json`, { ...decision, outcome: "maybe" }, `${RUN}/requests/1-decision.json: outcome: must be one of "approved", "denied"`],
    ["projects/alpha/plans/x.json", decision, "projects/alpha/plans/x.json is not inside a run"],
    [REQUEST, decision, `${REQUEST} already exists`],
    [`${RUN}/requests/2-decision.json`, { ...decision, links: ["projects/ghost"] }, `${RUN}/requests/2-decision.json would leave the ledger invalid: ${RUN}/requests/2-decision.json: links: no record at projects/ghost`],
  ];
  for (const [path, record, message] of refusals) {
    expect(refusal(root, path, record)).toBe(message);
    expect(entriesUnder(join(root, RUN))).toStrictEqual(before);
  }
  expect(ledger(["validate"], root)).toMatchObject({ code: 0, stdout: "the ledger is valid\n" });
});
