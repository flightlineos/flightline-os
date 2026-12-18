import { test } from "node:test";
import assert from "node:assert/strict";
import { HQ_TTL_MS, checkFounderPassword, founderKeyOk, makeHqToken, readHqToken } from "../src/lib/founder/token";

const SECRET = "s".repeat(40);
const KEY = "correct-horse-battery-staple-42";
const NOW = 1_800_000_000_000;

test("founder password: exact match only, and must be long enough to be usable", () => {
  assert.equal(checkFounderPassword(KEY, KEY), true);
  assert.equal(checkFounderPassword(KEY + " ", KEY), false);
  assert.equal(checkFounderPassword("", KEY), false);
  assert.equal(founderKeyOk(undefined), false);
  assert.equal(founderKeyOk("short"), false);
  assert.equal(founderKeyOk(KEY), true);
});

test("hq token: valid until it expires; tampering, other keys and far-future expiries are rejected", () => {
  const t = makeHqToken(NOW, SECRET, KEY);
  assert.equal(readHqToken(t, NOW + 1000, SECRET, KEY), true);
  assert.equal(readHqToken(t, NOW + HQ_TTL_MS + 1, SECRET, KEY), false, "expired");
  assert.equal(readHqToken(t, NOW, SECRET, KEY + "x"), false, "changing FOUNDER_KEY signs everyone out");
  assert.equal(readHqToken(t, NOW, "t".repeat(40), KEY), false);
  const [exp, sig] = t.split(".");
  assert.equal(readHqToken(`${Number(exp) + 1}.${sig}`, NOW, SECRET, KEY), false, "edited expiry");
  const far = makeHqToken(NOW + 10 * HQ_TTL_MS, SECRET, KEY);
  assert.equal(readHqToken(far, NOW, SECRET, KEY), false, "expiry beyond the max lifetime");
  assert.equal(readHqToken(undefined, NOW, SECRET, KEY), false);
  assert.equal(readHqToken("garbage", NOW, SECRET, KEY), false);
});
