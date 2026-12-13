import test from "node:test";
import assert from "node:assert/strict";
import { helpFileProblem, safeFileName } from "../src/lib/setup/help-request";
import { isDemoTenant } from "../src/lib/demo/tenant";

test("setup-help files: types, count and total size are checked", () => {
  assert.equal(helpFileProblem([]), "Attach at least one file.");
  assert.equal(helpFileProblem([{ name: "Students.XLSX", size: 1000 }, { name: "fleet.csv", size: 10 }]), null);
  assert.match(helpFileProblem([{ name: "setup.exe", size: 10 }])!, /isn't a file type/);
  assert.match(helpFileProblem([{ name: "noext", size: 10 }])!, /isn't a file type/);
  assert.match(helpFileProblem(Array.from({ length: 6 }, (_, i) => ({ name: `${i}.csv`, size: 1 })))!, /up to 5/);
  assert.match(helpFileProblem([{ name: "a.pdf", size: 3e6 }, { name: "b.pdf", size: 2e6 }])!, /over 4 MB/);
});

test("attachment names are made safe", () => {
  assert.equal(safeFileName("../../etc/<script>roster.csv"), "....etcscriptroster.csv");
  assert.equal(safeFileName("Student List (Fall).xlsx"), "Student List (Fall).xlsx");
  assert.equal(safeFileName("<>.csv"), "file.csv");
});

test("only demo tenant keys are demos", () => {
  assert.equal(isDemoTenant("demo_ab12cd34"), true);
  assert.equal(isDemoTenant("org_blex_1a2b"), false);
  assert.equal(isDemoTenant("org_demo_school_1a2b"), false); // a real school named "Demo School"
  assert.equal(isDemoTenant(null), false);
});
