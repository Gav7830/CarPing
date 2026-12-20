// Expo Push. The payload carries no sender identity, only the ping kind or call id.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, unknown>;
  /** Plays on the device via TTS when the kind is a driving alert. */
  priority?: "default" | "high";
}

export async function getPushToken(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.rpc("get_push_token", { p_user_id: userId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function sendPush(token: string | null, msg: PushMessage): Promise<boolean> {
  if (!token) return false;
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      to: token,
      title: msg.title,
      body: msg.body,
      data: msg.data,
      sound: "default",
      priority: msg.priority ?? "high",
      channelId: "carping-alerts",
    }),
  });
  return res.ok;
}
