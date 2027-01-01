import test from "node:test";
import assert from "node:assert/strict";
import { ContactDetailsSchema, MedicalSchema, OwnDetailsSchema, normalizePhone } from "../src/lib/people/contact";

test("phone numbers are stored as E.164", () => {
  assert.equal(normalizePhone("(608) 555-1234"), "+16085551234");
  assert.equal(normalizePhone("608.555.1234"), "+16085551234");
  assert.equal(normalizePhone("1 608 555 1234"), "+16085551234");
  assert.equal(normalizePhone("+16085551234"), "+16085551234");
  assert.equal(normalizePhone("+44 20 7946 0958"), "+442079460958");
  assert.equal(normalizePhone(""), "");
  assert.equal(normalizePhone("555-1234"), null);
  assert.equal(normalizePhone("call me"), null);
});

test("contact details validation", () => {
  const ok = ContactDetailsSchema.safeParse({ fullName: "  Jamie R ", email: " Jamie@Example.com ", phone: "(608) 555-1234" });
  assert.ok(ok.success);
  assert.deepEqual(ok.data, { fullName: "Jamie R", email: "jamie@example.com", phone: "+16085551234" });
  assert.equal(ContactDetailsSchema.safeParse({ fullName: "Jamie", email: "", phone: "" }).success, false); // email required
  assert.equal(ContactDetailsSchema.safeParse({ fullName: "Jamie", email: "nope", phone: "" }).success, false);
  assert.equal(ContactDetailsSchema.safeParse({ fullName: " ", email: "a@b.co", phone: "" }).success, false);
  const own = OwnDetailsSchema.safeParse({ fullName: "Jamie", phone: "12" });
  assert.equal(own.success, false);
  assert.match(own.error!.issues[0].message, /phone number/);
  assert.deepEqual(OwnDetailsSchema.parse({ fullName: "Jamie", phone: "" }), { fullName: "Jamie", phone: "" });
});

test("phone display", async () => {
  const { formatPhone } = await import("../src/lib/people/contact");
  assert.equal(formatPhone("+16085551234"), "(608) 555-1234");
  assert.equal(formatPhone("+442079460958"), "+442079460958");
  assert.equal(formatPhone(""), "");
  assert.equal(formatPhone(null), "");
});

test("a medical can be updated or cleared, but not set to nonsense", () => {
  assert.equal(MedicalSchema.safeParse({ medicalClass: "3rd Class", medicalExpiresAt: "2028-02-29" }).success, true);
  assert.equal(MedicalSchema.safeParse({ medicalClass: "", medicalExpiresAt: "" }).success, true);
  for (const bad of ["2027-02-29", "soon", "02/03/2027"]) assert.equal(MedicalSchema.safeParse({ medicalClass: "", medicalExpiresAt: bad }).success, false, bad);
  assert.equal(MedicalSchema.safeParse({ medicalClass: "9th Class", medicalExpiresAt: "" }).success, false);
});
