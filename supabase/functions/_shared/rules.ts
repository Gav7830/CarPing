// Pure eligibility rules. No I/O here, so the rules are unit-testable and the
// same logic is used by every Edge Function that decides on a ping/chat/call.

import { haversineMeters, type LatLng } from "./geo.ts";

// ----- Catalog --------------------------------------------------------------

/** Pings relevant while the target car is parked. */
export const PARKED_KINDS = [
  "blocked",      // חסום
  "lights_on",    // אורות דולקים
  "window_open",  // חלון פתוח
  "scratched",    // נפגע / שפשוף
  "guard_or_tow", // פקח / גרירה
] as const;

/** Pings relevant while the target car is driving (spoken via TTS on arrival). */
export const DRIVING_KINDS = [
  "signal_on",          // האיתות דולק
  "lights_off",         // האורות כבויים
  "door_or_trunk_open", // דלת / בגאז' פתוח
] as const;

export const ALL_KINDS = [...PARKED_KINDS, ...DRIVING_KINDS] as const;
export type PingKind = (typeof ALL_KINDS)[number];

export function isPingKind(v: unknown): v is PingKind {
  return typeof v === "string" && (ALL_KINDS as readonly string[]).includes(v);
}

// ----- Constants ------------------------------------------------------------

export const DRIVING_SPEED_KMH = 15;
/** A location older than this is not treated as "live". */
export const LIVE_FRESH_MS = 120_000;

// ----- Types ----------------------------------------------------------------

export type Mode = "parked" | "driving";
/** Slider steps in metres. The last slider position (null) means "any distance". */
export const DISTANCE_STEPS_M = [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000] as const;
export const DEFAULT_DISTANCE_M = 300;

export interface LiveLocation extends LatLng {
  speedMps: number | null;
  updatedAtMs: number;
}

/** Everything the server knows about the target, loaded with the service role. */
export interface TargetState {
  /** Owner's limit in metres; null = any distance. */
  distanceLimitM: number | null;
  /** Last parked spot saved by the owner ("חניתי כאן"). */
  parked: LatLng | null;
  /** Owner's device location (live), if reported recently. */
  live: LiveLocation | null;
  ownerSuspended: boolean;
  senderSuspended: boolean;
  /** Owner has blocked the sender. */
  blockedSender: boolean;
  /** Sender is the owner of this vehicle. */
  isSelf: boolean;
}

/**
 * Reasons are deliberately coarse. "not_allowed" covers suspensions, blocks
 * and self-targeting, so a sender cannot tell which one applied.
 */
export type DenyReason =
  | "not_allowed"
  | "too_far"
  | "sender_location_required"
  | "no_reference_location";

export interface Decision {
  allowed: boolean;
  /** Returned to the server only. Never sent to the sender. */
  mode: Mode;
  allowedKinds: PingKind[];
  canChat: boolean;
  canCall: boolean;
  reason?: DenyReason;
}

// ----- Rules ----------------------------------------------------------------

export function isFresh(loc: LiveLocation | null, nowMs: number): loc is LiveLocation {
  return loc !== null && nowMs - loc.updatedAtMs <= LIVE_FRESH_MS;
}

/** Driving = fresh location with speed above 15 km/h. Anything else is parked. */
export function resolveMode(live: LiveLocation | null, nowMs: number): Mode {
  if (!isFresh(live, nowMs) || live.speedMps === null) return "parked";
  return live.speedMps * 3.6 > DRIVING_SPEED_KMH ? "driving" : "parked";
}

/**
 * Distance check (skipped when the owner chose "any distance").
 * Parked: compare with the saved parking spot, else with the owner's phone.
 * Driving: compare with the owner's live GPS.
 */
export function checkDistance(
  limitM: number | null,
  mode: Mode,
  sender: LatLng | null,
  target: Pick<TargetState, "parked" | "live">,
  nowMs: number,
): DenyReason | null {
  if (limitM === null) return null;
  if (!sender) return "sender_location_required";

  let reference: LatLng | null;
  if (mode === "driving") {
    reference = target.live;
  } else {
    reference = target.parked ?? (isFresh(target.live, nowMs) ? target.live : null);
  }
  if (!reference) return "no_reference_location";

  return haversineMeters(sender, reference) <= limitM ? null : "too_far";
}

export function decide(target: TargetState, sender: LatLng | null, nowMs: number): Decision {
  const mode = resolveMode(target.live, nowMs);
  const denied = (reason: DenyReason): Decision => ({
    allowed: false,
    mode,
    allowedKinds: [],
    canChat: false,
    canCall: false,
    reason,
  });

  if (target.isSelf || target.ownerSuspended || target.senderSuspended || target.blockedSender) {
    return denied("not_allowed");
  }

  const distanceReason = checkDistance(target.distanceLimitM, mode, sender, target, nowMs);
  if (distanceReason) return denied(distanceReason);

  // Driving: quick pings only. Chat and calls are blocked.
  // Parked: all quick pings for the parked group, plus chat and calls.
  return {
    allowed: true,
    mode,
    allowedKinds: mode === "driving" ? [...DRIVING_KINDS] : [...PARKED_KINDS],
    canChat: mode === "parked",
    canCall: mode === "parked",
  };
}

/** Client-visible subset of a decision. Mode and distance are never returned. */
export function toSenderView(d: Decision) {
  return {
    allowed: d.allowed,
    allowed_kinds: d.allowedKinds,
    can_chat: d.canChat,
    can_call: d.canCall,
    reason: d.allowed ? undefined : d.reason === "not_allowed" ? "unavailable" : d.reason,
  };
}
