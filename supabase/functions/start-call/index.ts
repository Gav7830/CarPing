// POST /functions/v1/start-call
// Body: { plate: string, lat?: number, lng?: number }
// Creates a ringing call row and pushes "incoming call" to the owner (no caller
// identity in the push). Returns ICE servers with short-lived TURN credentials.
// Media is peer-to-peer WebRTC. Signaling (SDP/ICE) goes over a private Realtime
// channel named call:<call_id>. See docs/architecture.md.
import { adminClient, allow, requireUserId } from "../_shared/supabase.ts";
import { handler, HttpError, json, readBody } from "../_shared/http.ts";
import { isValidPlate, normalizePlate } from "../_shared/normalize.ts";
import { parseLatLng } from "../_shared/geo.ts";
import { evaluateTarget } from "../_shared/eligibility.ts";
import { getPushToken, sendPush } from "../_shared/push.ts";

/** coturn REST-style time-limited credentials. Never a long-lived secret to the client. */
async function iceServers(): Promise<RTCIceServerLike[]> {
  const turnUrl = Deno.env.get("TURN_URL");
  const secret = Deno.env.get("TURN_SECRET");
  const servers: RTCIceServerLike[] = [{ urls: "stun:stun.l.google.com:19302" }];
  if (!turnUrl || !secret) return servers;

  const username = `${Math.floor(Date.now() / 1000) + 3600}:${crypto.randomUUID()}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(username));
  const credential = btoa(String.fromCharCode(...new Uint8Array(sig)));
  servers.push({ urls: turnUrl, username, credential });
  return servers;
}

interface RTCIceServerLike {
  urls: string;
  username?: string;
  credential?: string;
}

Deno.serve(
  handler(async (req) => {
    const admin = adminClient();
    const callerId = await requireUserId(req, admin);

    const body = await readBody<{ plate?: unknown; lat?: unknown; lng?: unknown }>(req);
    const plate = normalizePlate(String(body.plate ?? ""));
    if (!isValidPlate(plate)) throw new HttpError(400, "invalid_plate");
    if (!(await allow(admin, `call_start:${callerId}`, 10, 3600))) {
      throw new HttpError(429, "rate_limited");
    }

    const res = await evaluateTarget(admin, plate, callerId, parseLatLng(body.lat, body.lng));
    if (!res.found) throw new HttpError(404, "not_registered");
    if (!res.decision.allowed) throw new HttpError(403, "unavailable");
    if (!res.decision.canCall) throw new HttpError(409, "wrong_mode");

    const { data: call, error } = await admin
      .from("calls")
      .insert({ caller_id: callerId, callee_id: res.ownerId, status: "ringing" })
      .select("id")
      .single();
    if (error) throw error;

    await sendPush(await getPushToken(admin, res.ownerId), {
      title: "CarPing",
      body: "שיחה נכנסת על הרכב שלך",
      data: { type: "incoming_call", call_id: call.id },
      priority: "high",
    });

    return json({ call_id: call.id, ice_servers: await iceServers() });
  }),
);
