// POST /functions/v1/open-chat
// Body: { plate: string, lat?: number, lng?: number }
// Creates (or reuses) a conversation between two internal user_ids. Only allowed
// when the target is parked. Messages themselves go through RLS, which also blocks
// chat while either side is driving.
import { adminClient, allow, requireUserId } from "../_shared/supabase.ts";
import { handler, HttpError, json, readBody } from "../_shared/http.ts";
import { isValidPlate, normalizePlate } from "../_shared/normalize.ts";
import { parseLatLng } from "../_shared/geo.ts";
import { evaluateTarget } from "../_shared/eligibility.ts";

Deno.serve(
  handler(async (req) => {
    const admin = adminClient();
    const senderId = await requireUserId(req, admin);

    const body = await readBody<{ plate?: unknown; lat?: unknown; lng?: unknown }>(req);
    const plate = normalizePlate(String(body.plate ?? ""));
    if (!isValidPlate(plate)) throw new HttpError(400, "invalid_plate");
    if (!(await allow(admin, `chat_open:${senderId}`, 30, 3600))) {
      throw new HttpError(429, "rate_limited");
    }

    const res = await evaluateTarget(admin, plate, senderId, parseLatLng(body.lat, body.lng));
    if (!res.found) throw new HttpError(404, "not_registered");
    if (!res.decision.allowed) throw new HttpError(403, "unavailable");
    if (!res.decision.canChat) throw new HttpError(409, "wrong_mode");

    // Canonical order (user_a < user_b) matches the table's CHECK constraint.
    const [user_a, user_b] = [senderId, res.ownerId].sort();
    const { error: upsertErr } = await admin
      .from("conversations")
      .upsert({ user_a, user_b }, { onConflict: "user_a,user_b", ignoreDuplicates: true });
    if (upsertErr) throw upsertErr;

    const { data, error } = await admin
      .from("conversations")
      .select("id")
      .eq("user_a", user_a)
      .eq("user_b", user_b)
      .single();
    if (error) throw error;

    return json({ conversation_id: data.id });
  }),
);
