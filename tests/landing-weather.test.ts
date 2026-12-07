import { test } from "node:test";
import assert from "node:assert/strict";
import { toLandingWeather } from "../src/lib/weather/landing";

const body = (metar: unknown) => ({ station: { wx: { metar } } });

test("toLandingWeather reads the real station response", () => {
  const wx = toLandingWeather("KLSE", body({
    icao: "KLSE",
    obsTime: 0,
    raw: "KLSE 071553Z 21008KT 10SM BKN045 06/M04 A3012",
    cond: { wdir: 210, wspd: 8, wgst: null, visibSm: 10, ceilingFt: 4500, ceilingKnown: true, wx: "" },
  }));
  assert.ok(wx);
  assert.equal(wx.station, "KLSE");
  assert.equal(wx.flightCategory, "VFR");
  assert.equal(wx.visibility, "10 SM");
  assert.equal(wx.ceiling, "4,500 ft");
  assert.equal(wx.tempDew, "6°C / -4°C");
  assert.match(wx.wind, /8/);
});

test("toLandingWeather never invents values", () => {
  assert.equal(toLandingWeather("KXYZ", null), null);
  assert.equal(toLandingWeather("KXYZ", { station: null }), null);
  assert.equal(toLandingWeather("KXYZ", body(null)), null);
  const wx = toLandingWeather("KXYZ", body({
    icao: "KXYZ",
    obsTime: 0,
    raw: "KXYZ 071553Z AUTO",
    cond: { wdir: null, wspd: null, wgst: null, visibSm: null, ceilingFt: null, ceilingKnown: false, wx: "" },
  }));
  assert.ok(wx);
  assert.equal(wx.wind, "Not reported");
  assert.equal(wx.visibility, "Not reported");
  assert.equal(wx.ceiling, "Not reported");
  assert.equal(wx.tempDew, "Not reported");
  assert.notEqual(wx.flightCategory, "VFR");
});
