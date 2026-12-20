// POST /functions/v1/ping-eligibility
// Body: { plate: string, lat?: number, lng?: number }
// Pre-flight check before the user opens the send sheet. Does not create anything.
// Response for an unknown plate is { status: "not_registered" } (the app shows
// the invite screen). No owner data, distance, or mode is ever returned.
import { adminClient, allow, requireUserId } from "../_shared/supabase.ts";
import { handler, HttpError, json, readBody } from "../_shared/http.ts";
import { isValidPlate, normalizePlate } from "../_shared/normalize.ts";
import { parseLatLng } from "../_shared/geo.ts";
import { evaluateTarget } from "../_shared/eligibility.ts";
import { toSenderView } from "../_shared/rules.ts";

Deno.serve(
  handler(async (req) => {
    const admin = adminClient();
    const senderId = await requireUserId(req, admin);

    const body = await readBody<{ plate?: unknown; lat?: unknown; lng?: unknown }>(req);
    const plate = normalizePlate(String(body.plate ?? ""));
    if (!isValidPlate(plate)) throw new HttpError(400, "invalid_plate");

    // Plate search is an existence oracle, so it is rate limited per user.
    if (!(await allow(admin, `lookup:${senderId}`, 30, 600))) {
      throw new HttpError(429, "rate_limited");
    }

    const res = await evaluateTarget(admin, plate, senderId, parseLatLng(body.lat, body.lng));
    if (!res.found) return json({ status: "not_registered" });

    return json({ status: "registered", ...toSenderView(res.decision) });
  }),
);
