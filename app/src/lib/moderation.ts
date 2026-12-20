// Blocking and reporting. Everything goes through RPCs; the client never sees
// the other person's user_id, only opaque ids for its own items.
import { supabase } from "./supabase";

export interface ReceivedPing {
  id: string;
  kind: string;
  created_at: string;
}

export interface BlockEntry {
  id: string;
  created_at: string;
}

function check<T>(data: T, error: { message: string } | null): T {
  if (error) throw new Error(error.message);
  return data;
}

export async function receivedPings(limit = 20): Promise<ReceivedPing[]> {
  const { data, error } = await supabase.rpc("list_received_pings", { p_limit: limit });
  return check(data, error) as ReceivedPing[];
}

/** Blocks the sender of a ping (and reports it). The owner never learns who it was. */
export async function blockPingSender(pingId: string, reason?: string): Promise<void> {
  const { error } = await supabase.rpc("report_ping", {
    p_ping_id: pingId,
    p_reason: reason ?? null,
    p_block: true,
  });
  if (error) throw new Error(error.message);
}

/** Blocks the other side of an incoming or active call, and ends the call. */
export async function blockCallPeer(callId: string, reason?: string): Promise<void> {
  const { error } = await supabase.rpc("block_call_peer", {
    p_call_id: callId,
    p_report: true,
    p_reason: reason ?? null,
  });
  if (error) throw new Error(error.message);
}

/** Blocks the other side of a chat. Chat, pings and calls stop in both directions. */
export async function blockChatPeer(conversationId: string, reason?: string): Promise<void> {
  const { error } = await supabase.rpc("block_conversation_peer", {
    p_conversation_id: conversationId,
    p_report: true,
    p_reason: reason ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function myBlocks(): Promise<BlockEntry[]> {
  const { data, error } = await supabase.rpc("list_my_blocks");
  if (error) throw new Error(error.message);
  return data as BlockEntry[];
}

export async function unblock(blockId: string): Promise<void> {
  const { error } = await supabase.rpc("unblock_by_id", { p_block_id: blockId });
  if (error) throw new Error(error.message);
}
