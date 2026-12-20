// Loads everything the server needs about a target plate (service role) and
// runs the pure rules. Every endpoint that acts on a plate goes through here, so
// no endpoint can skip a check.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { decide, type Decision, type LiveLocation, type TargetState } from "./rules.ts";
import type { LatLng } from "./geo.ts";

export type Resolution =
  | { found: false }
  | { found: true; vehicleId: string; ownerId: string; decision: Decision };

export async function evaluateTarget(
  admin: SupabaseClient,
  plate: string,
  senderId: string,
  sender: LatLng | null,
  nowMs: number = Date.now(),
): Promise<Resolution> {
  const { data: vehicle, error } = await admin
    .from("vehicles")
    .select("id, owner_id, distance_limit_m, parked_lat, parked_lng")
    .eq("plate", plate)
    .maybeSingle();
  if (error) throw error;
  if (!vehicle) return { found: false };

  const ownerId: string = vehicle.owner_id;
  const isSelf = ownerId === senderId;

  // Five lookups in parallel. Nothing is returned to the client from these rows.
  const [owner, sendr, loc, block] = await Promise.all([
    admin.from("profiles").select("is_suspended").eq("id", ownerId).single(),
    admin.from("profiles").select("is_suspended").eq("id", senderId).single(),
    admin
      .from("user_locations")
      .select("lat, lng, speed_mps, updated_at")
      .eq("user_id", ownerId)
      .maybeSingle(),
    // Blocks work in both directions: either side blocking the other stops contact.
    admin
      .from("blocks")
      .select("blocker_id")
      .or(
        `and(blocker_id.eq.${ownerId},blocked_id.eq.${senderId}),and(blocker_id.eq.${senderId},blocked_id.eq.${ownerId})`,
      )
      .limit(1)
      .maybeSingle(),
  ]);
  for (const r of [owner, sendr, loc, block]) if (r.error) throw r.error;

  const live: LiveLocation | null = loc.data
    ? {
        lat: loc.data.lat,
        lng: loc.data.lng,
        speedMps: loc.data.speed_mps,
        updatedAtMs: Date.parse(loc.data.updated_at),
      }
    : null;

  const target: TargetState = {
    distanceLimitM: vehicle.distance_limit_m,
    parked:
      vehicle.parked_lat !== null && vehicle.parked_lng !== null
        ? { lat: vehicle.parked_lat, lng: vehicle.parked_lng }
        : null,
    live,
    ownerSuspended: owner.data?.is_suspended ?? true,
    senderSuspended: sendr.data?.is_suspended ?? true,
    blockedSender: block.data !== null,
    isSelf,
  };

  return {
    found: true,
    vehicleId: vehicle.id,
    ownerId,
    decision: decide(target, sender, nowMs),
  };
}
