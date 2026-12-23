import test from "node:test";
import assert from "node:assert/strict";
import { fmtWhen, renderEmail } from "../src/lib/email/layout";

test("email layout escapes user text and builds a matching plain-text version", () => {
  const { html, text } = renderEmail({
    heading: "Receipt <script>",
    intro: 'Tom & "Jerry"',
    rows: [["Aircraft", "N172FL"]],
    lines: [{ label: "N172FL · 1.4 Hobbs hr", amount: "$231.00" }, { label: "Discount", amount: "-$10.00", strike: true }],
    total: { label: "Total", amount: "$221.00" },
    cta: { label: "View receipt", url: "https://app.example/receipt/1?a=1&b=2" },
    footer: "School · sent by Flightline",
  });
  assert.ok(!html.includes("<script>") && html.includes("Receipt &lt;script&gt;"));
  assert.ok(html.includes("Tom &amp; &quot;Jerry&quot;"));
  assert.ok(html.includes('href="https://app.example/receipt/1?a=1&amp;b=2"'));
  assert.ok(html.includes("line-through"));
  for (const s of ["Receipt <script>", "Aircraft: N172FL", "[void] Discount  -$10.00", "Total: $221.00", "View receipt: https://app.example/receipt/1?a=1&b=2"]) assert.ok(text.includes(s), s);
});

test("flight times are shown in the school's time zone", () => {
  const start = Date.UTC(2026, 11, 8, 19, 57); // 1:57 PM CST
  assert.equal(fmtWhen(start, start + 90 * 60e3, "America/Chicago"), "Tue, Dec 8 · 1:57 PM – 3:27 PM CST");
  assert.equal(fmtWhen(start, start + 90 * 60e3, "America/New_York"), "Tue, Dec 8 · 2:57 PM – 4:27 PM EST");
});

test("every email carries the copyright line", async () => {
  const { renderEmail } = await import("../src/lib/email/layout");
  const { html, text } = renderEmail({ preheader: "p", heading: "h", footer: "School · sent by Flightline" });
  const line = `© ${new Date().getFullYear()} Flightline OS. All rights reserved.`;
  assert.ok(html.includes(line));
  assert.ok(text.trimEnd().endsWith(line));
});
