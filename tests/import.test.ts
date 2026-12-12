import test from "node:test";
import assert from "node:assert/strict";
import { parseAircraft, parsePeople, parseTable, suggestUsername, PEOPLE_TEMPLATE, AIRCRAFT_TEMPLATE } from "../src/lib/import/table";

test("CSV: quotes, escaped quotes, commas and newlines inside quotes, CRLF, BOM, blank lines", () => {
  const t = parseTable('﻿Name,Notes\r\n"Rivera, Jamie","said ""hi""\nthen left"\r\n\r\nSam,ok\r\n');
  assert.deepEqual(t, [["Name", "Notes"], ["Rivera, Jamie", 'said "hi"\nthen left'], ["Sam", "ok"]]);
});

test("pasted from Excel / Google Sheets (tabs) and semicolon CSV", () => {
  assert.deepEqual(parseTable("Name\tEmail\nJamie\tj@x.co\n"), [["Name", "Email"], ["Jamie", "j@x.co"]]);
  assert.deepEqual(parseTable("Name;Email\nJamie;j@x.co"), [["Name", "Email"], ["Jamie", "j@x.co"]]);
});

test("people: headers matched by meaning, first+last joined, roles understood, problems explained", () => {
  const csv = [
    "First Name,Last Name,E-mail,Cell Phone,Type",
    "Jamie,Rivera,Jamie@Example.com,608.555.0101,Student",
    "Sarah,King,sarah@example.com,,CFII",
    "Pat,Lee,not-an-email,,student",
    "Dana,Fox,jamie@example.com,,student",
    "Kim,Ono,kim@example.com,555,student",
    "Lou,Ray,lou@example.com,,mechanic",
    ",,nobody@example.com,,",
  ].join("\n");
  const p = parsePeople(csv, "student");
  assert.deepEqual(p.missing, []);
  assert.deepEqual(p.rows.map((r) => r.error), [null, null, "Email doesn't look right", "Same email as an earlier row", "Phone doesn't look right", 'Unknown role "mechanic" (use student, instructor or dispatcher)', "No name"]);
  assert.deepEqual(p.rows[0].value, { line: 2, fullName: "Jamie Rivera", email: "jamie@example.com", phone: "+16085550101", role: "student", username: "" });
  assert.equal(p.rows[1].value!.role, "cfi");
  assert.equal(p.rows[1].value!.phone, "");
});

test("people: a missing role column uses the chosen default; missing email column is reported", () => {
  assert.equal(parsePeople("Name,Email\nSarah King,s@x.co", "cfi").rows[0].value!.role, "cfi");
  const p = parsePeople("Name,Phone\nSarah,6085550101", "student");
  assert.deepEqual(p.missing, ["Email"]);
  assert.equal(p.rows[0].error, "Missing columns");
});

test("usernames are suggested from names", () => {
  assert.equal(suggestUsername("Jamie Lee Rivera"), "jrivera");
  assert.equal(suggestUsername("José Núñez"), "jnunez");
  assert.equal(suggestUsername("Al"), "alpilot");
  assert.equal(suggestUsername("O'Brien"), "obrien");
});

test("aircraft: tails normalized, numbers and $ rates parsed, duplicates and junk flagged", () => {
  const csv = "N-Number,Type,Hobbs,Tach,Hourly Rate\nn172sp,Cessna 172S,\"2,184.3\",1850.1,$165/hr\nN28PA,Piper Archer,,,\nN172SP,dup,1,1,1\nN9,x,abc,1,1\n,x,1,1,1";
  const p = parseAircraft(csv);
  assert.deepEqual(p.rows.map((r) => r.error), [null, null, "Same tail as an earlier row", "Hobbs isn't a number", "No tail number"]);
  assert.deepEqual(p.rows[0].value, { line: 2, tailNumber: "N172SP", makeModel: "Cessna 172S", hobbs: 2184.3, tach: 1850.1, hourlyRateCents: 16500 });
  assert.deepEqual(p.rows[1].value, { line: 3, tailNumber: "N28PA", makeModel: "Piper Archer", hobbs: 0, tach: 0, hourlyRateCents: null });
});

test("the downloadable templates import cleanly", () => {
  assert.ok(parsePeople(PEOPLE_TEMPLATE, "student").rows.every((r) => r.error === null));
  assert.ok(parseAircraft(AIRCRAFT_TEMPLATE).rows.every((r) => r.error === null));
});
