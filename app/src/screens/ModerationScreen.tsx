import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { PING_TEXT_KIND_LABEL } from "../lib/pingCatalog";
import {
  blockPingSender,
  myBlocks,
  receivedPings,
  unblock,
  type BlockEntry,
  type ReceivedPing,
} from "../lib/moderation";

/** Inbox of received pings (no sender identity) and the list of people you blocked. */
export default function ModerationScreen() {
  const [pings, setPings] = useState<ReceivedPing[]>([]);
  const [blocks, setBlocks] = useState<BlockEntry[]>([]);

  const load = useCallback(async () => {
    try {
      const [p, b] = await Promise.all([receivedPings(), myBlocks()]);
      setPings(p);
      setBlocks(b);
    } catch (e) {
      Alert.alert("שגיאה", e instanceof Error ? e.message : "טעינה נכשלה");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmBlock = (pingId: string) => {
    Alert.alert(
      "לחסום את השולח?",
      "השולח לא יוכל לשלוח לך התראות, לפתוח צ'אט או להתקשר. הדיווח נשמר לבדיקה.",
      [
        { text: "ביטול", style: "cancel" },
        {
          text: "חסום ודווח",
          style: "destructive",
          onPress: async () => {
            try {
              await blockPingSender(pingId);
              void load();
            } catch (e) {
              Alert.alert("שגיאה", e instanceof Error ? e.message : "החסימה נכשלה");
            }
          },
        },
      ],
    );
  };

  const doUnblock = async (id: string) => {
    try {
      await unblock(id);
      void load();
    } catch (e) {
      Alert.alert("שגיאה", e instanceof Error ? e.message : "שחרור החסימה נכשל");
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.h1}>התראות שקיבלתי</Text>
      {pings.length === 0 && <Text style={styles.muted}>אין התראות.</Text>}
      {pings.map((p) => (
        <View key={p.id} style={styles.card}>
          <Text style={styles.text}>{PING_TEXT_KIND_LABEL[p.kind] ?? p.kind}</Text>
          <Text style={styles.muted}>{new Date(p.created_at).toLocaleString("he-IL")}</Text>
          <Pressable style={styles.danger} onPress={() => confirmBlock(p.id)}>
            <Text style={styles.dangerText}>חסום שולח</Text>
          </Pressable>
        </View>
      ))}

      <Text style={styles.h1}>חסומים</Text>
      {blocks.length === 0 && <Text style={styles.muted}>לא חסמת אף אחד.</Text>}
      {blocks.map((b, i) => (
        <View key={b.id} style={styles.card}>
          <Text style={styles.text}>חסום #{blocks.length - i}</Text>
          <Text style={styles.muted}>{new Date(b.created_at).toLocaleDateString("he-IL")}</Text>
          <Pressable style={styles.btn} onPress={() => doUnblock(b.id)}>
            <Text style={styles.btnText}>בטל חסימה</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12 },
  h1: { fontSize: 20, fontWeight: "700", textAlign: "right", marginTop: 8 },
  card: { borderWidth: 1, borderColor: "#e5e7eb", borderRadius: 12, padding: 12, gap: 6 },
  text: { fontSize: 16, textAlign: "right", fontWeight: "600" },
  muted: { fontSize: 13, color: "#6b7280", textAlign: "right" },
  danger: { backgroundColor: "#fee2e2", padding: 10, borderRadius: 8, alignItems: "center" },
  dangerText: { color: "#b91c1c", fontWeight: "700" },
  btn: { backgroundColor: "#1d4ed8", padding: 10, borderRadius: 8, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "600" },
});
