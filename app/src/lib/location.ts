import * as Location from "expo-location";
import { supabase } from "./supabase";

export interface Coords {
  lat: number;
  lng: number;
  speedMps: number | null;
}

export async function ensureLocationPermission(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === "granted";
}

export async function getCoords(): Promise<Coords | null> {
  if (!(await ensureLocationPermission())) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  const speed = pos.coords.speed;
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    // Android reports -1 when speed is unknown.
    speedMps: speed === null || speed < 0 ? null : speed,
  };
}

/** Pushes the device position to the server (one row per user, no history). */
export async function reportLocation(): Promise<void> {
  const c = await getCoords();
  if (!c) return;
  const { error } = await supabase.rpc("report_location", {
    p_lat: c.lat,
    p_lng: c.lng,
    p_speed_mps: c.speedMps,
  });
  if (error) console.warn("report_location failed", error.message);
}

/**
 * MVP: foreground-only reporting. Background location needs expo-task-manager
 * and the matching store review. Returns a stop function.
 */
export function startLocationReporting(intervalMs = 30_000): () => void {
  void reportLocation();
  const id = setInterval(() => void reportLocation(), intervalMs);
  return () => clearInterval(id);
}
