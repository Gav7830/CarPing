// POST /functions/v1/send-quick-ping
// Body: { plate: string, kind: PingKind, lat?: number, lng?: number }
// Re-runs the full eligibility check server-side. The client's earlier
// ping-eligibility result is never trusted.
import { adminClient, allow, requireUserId } from "../_shared/supabase.ts";
import { handler, HttpError, json, readBody } from "../_shared/http.ts";
import { isValidPlate, normalizePlate } from "../_shared/normalize.ts";
import { parseLatLng } from "../_shared/geo.ts";
import { evaluateTarget } from "../_shared/eligibility.ts";
import { isPingKind } from "../_shared/rules.ts";
import { getPushToken, sendPush } from "../_shared/push.ts";
import { DRIVING_TTS_KINDS, PING_TEXT } from "../_shared/messages.ts";

Deno.serve(
  handler(async (req) => {
    const admin = adminClient();
    const senderId = await requireUserId(req, admin);

    const body = await readBody<{ plate?: unknown; kind?: unknown; lat?: unknown; lng?: unknown }>(req);
    const plate = normalizePlate(String(body.plate ?? ""));
    if (!isValidPlate(plate)) throw new HttpError(400, "invalid_plate");
    if (!isPingKind(body.kind)) throw new HttpError(400, "invalid_kind");
    const kind = body.kind;

    // Anti-spam: per sender, per sender->plate pair, and per target plate
    // (so many accounts cannot pile onto one car).
    const within = await Promise.all([
      allow(admin, `ping_from:${senderId}`, 20, 3600),
      allow(admin, `ping_pair:${senderId}:${plate}`, 3, 3600),
      allow(admin, `ping_to:${plate}`, 30, 3600),
    ]);
    if (!within.every(Boolean)) throw new HttpError(429, "rate_limited");

    const res = await evaluateTarget(admin, plate, senderId, parseLatLng(body.lat, body.lng));
    if (!res.found) throw new HttpError(404, "not_registered");
    if (!res.decision.allowed) {
      throw new HttpError(403, res.decision.reason === "not_allowed" ? "unavailable" : res.decision.reason ?? "unavailable");
    }
    // Parked kinds only while parked; driving kinds only while driving.
    if (!res.decision.allowedKinds.includes(kind)) throw new HttpError(409, "wrong_mode");

    const { data: ping, error } = await admin
      .from("quick_pings")
      .insert({ sender_id: senderId, vehicle_id: res.vehicleId, kind })
      .select("id")
      .single();
    if (error) throw error;

    // The push carries no sender identity. The receiver's app plays TTS for driving kinds.
    const token = await getPushToken(admin, res.ownerId);
    await sendPush(token, {
      title: "CarPing",
      body: PING_TEXT[kind],
      data: { type: "quick_ping", kind, ping_id: ping.id, tts: DRIVING_TTS_KINDS.has(kind) },
      priority: "high",
    });

    // Delivery status is deliberately not returned: it would reveal whether the owner has the app.
    return json({ ok: true, ping_id: ping.id });
  }),
);
