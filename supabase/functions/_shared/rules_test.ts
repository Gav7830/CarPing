// Run: deno test supabase/functions/_shared/rules_test.ts
//  or: node --test supabase/functions/_shared/rules_test.ts   (Node >= 22.6)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decide, resolveMode, toSenderView, type TargetState } from "./rules.ts";
import { haversineMeters } from "./geo.ts";
import { normalizePlate, isValidPlate } from "./normalize.ts";

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const TEL_AVIV = { lat: 32.0853, lng: 34.7818 };
// ~111 m north of TEL_AVIV (0.001 deg latitude ~ 111 m)
const NEAR_300 = { lat: 32.0863, lng: 34.7818 };
// ~1.1 km away
const FAR = { lat: 32.0953, lng: 34.7818 };

const base = (over: Partial<TargetState> = {}): TargetState => ({
  distanceLimitM: null,
  parked: TEL_AVIV,
  live: null,
  ownerSuspended: false,
  senderSuspended: false,
  blockedSender: false,
  isSelf: false,
  ...over,
});

describe("normalization", () => {
  it("strips dashes and spaces, keeps digits only", () => {
    assert.equal(normalizePlate("12-345-67"), "1234567");
    assert.equal(normalizePlate(" 987 65 432 "), "98765432");
  });
  it("accepts only 7 or 8 digits", () => {
    assert.equal(isValidPlate("1234567"), true);
    assert.equal(isValidPlate("12345678"), true);
    assert.equal(isValidPlate("123456"), false);
    assert.equal(isValidPlate("123456789"), false);
    assert.equal(isValidPlate("12A4567"), false);
  });
});

describe("haversine", () => {
  it("is ~0 for identical points and ~111 m per 0.001 deg latitude", () => {
    assert.ok(haversineMeters(TEL_AVIV, TEL_AVIV) < 0.01);
    const d = haversineMeters(TEL_AVIV, NEAR_300);
    assert.ok(d > 105 && d < 115, `got ${d}`);
  });
});

describe("mode", () => {
  it("is parked without a fresh location", () => {
    assert.equal(resolveMode(null, NOW), "parked");
    assert.equal(
      resolveMode({ ...TEL_AVIV, speedMps: 20, updatedAtMs: NOW - 300_000 }, NOW),
      "parked",
    );
  });
  it("is driving above 15 km/h, parked at or below it", () => {
    const at = (mps: number) => resolveMode({ ...TEL_AVIV, speedMps: mps, updatedAtMs: NOW }, NOW);
    assert.equal(at(4.0), "parked");   // 14.4 km/h
    assert.equal(at(4.2), "driving");  // 15.12 km/h
    assert.equal(at(20), "driving");
  });
});

describe("decide", () => {
  it("parked + any distance: parked kinds and chat/call, no driving kinds", () => {
    const d = decide(base(), null, NOW);
    assert.equal(d.allowed, true);
    assert.equal(d.mode, "parked");
    assert.ok(d.allowedKinds.includes("blocked"));
    assert.ok(!d.allowedKinds.includes("signal_on"));
    assert.equal(d.canChat, true);
    assert.equal(d.canCall, true);
  });

  it("driving: only driving kinds, no chat or call", () => {
    const d = decide(
      base({ live: { ...TEL_AVIV, speedMps: 20, updatedAtMs: NOW } }),
      null,
      NOW,
    );
    assert.equal(d.mode, "driving");
    assert.deepEqual(d.allowedKinds, ["signal_on", "lights_off", "door_or_trunk_open"]);
    assert.equal(d.canChat, false);
    assert.equal(d.canCall, false);
  });

  it("limit 300m: near the parking spot is allowed", () => {
    const d = decide(base({ distanceLimitM: 300 }), NEAR_300, NOW);
    assert.equal(d.allowed, true);
  });

  it("custom limit: 100 m rejects a sender ~111 m away, 300 m accepts it", () => {
    assert.equal(decide(base({ distanceLimitM: 100 }), NEAR_300, NOW).reason, "too_far");
    assert.equal(decide(base({ distanceLimitM: 300 }), NEAR_300, NOW).allowed, true);
  });

  it("limit 300m: 1 km away is denied with too_far", () => {
    const d = decide(base({ distanceLimitM: 300 }), FAR, NOW);
    assert.equal(d.allowed, false);
    assert.equal(d.reason, "too_far");
  });

  it("limit 300m: missing sender location fails closed", () => {
    const d = decide(base({ distanceLimitM: 300 }), null, NOW);
    assert.equal(d.reason, "sender_location_required");
  });

  it("limit 300m: driving uses live GPS, not the parking spot", () => {
    const live = { ...FAR, speedMps: 20, updatedAtMs: NOW };
    // Sender near the parking spot but far from the moving car -> denied
    const far = decide(base({ distanceLimitM: 300, live }), TEL_AVIV, NOW);
    assert.equal(far.reason, "too_far");
    // Sender next to the moving car -> allowed
    const near = decide(
      base({ distanceLimitM: 300, live: { ...NEAR_300, speedMps: 20, updatedAtMs: NOW } }),
      NEAR_300,
      NOW,
    );
    assert.equal(near.allowed, true);
  });

  it("limit 300m with no reference location fails closed", () => {
    const d = decide(base({ distanceLimitM: 300, parked: null, live: null }), NEAR_300, NOW);
    assert.equal(d.reason, "no_reference_location");
  });

  it("blocked, suspended and self are denied with the generic reason", () => {
    for (const over of [{ blockedSender: true }, { ownerSuspended: true }, { senderSuspended: true }, { isSelf: true }]) {
      const d = decide(base(over), null, NOW);
      assert.equal(d.allowed, false);
      assert.equal(d.reason, "not_allowed");
      assert.equal(toSenderView(d).reason, "unavailable");
    }
  });

  it("sender view never exposes mode or distance", () => {
    const view = toSenderView(
      decide(base({ live: { ...TEL_AVIV, speedMps: 20, updatedAtMs: NOW } }), null, NOW),
    );
    assert.equal("mode" in view, false);
    assert.equal("distance" in view, false);
    assert.deepEqual(view.allowed_kinds, ["signal_on", "lights_off", "door_or_trunk_open"]);
  });
});
