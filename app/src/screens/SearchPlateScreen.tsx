import React, { useState } from "react";
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { callFunction, ApiError } from "../lib/api";
import { getCoords } from "../lib/location";
import { normalizePlate, isValidPlate } from "../lib/plate";
import { supabase } from "../lib/supabase";
import { DRIVING_PINGS, PARKED_PINGS, REASON_TEXT, type PingKind } from "../lib/pingCatalog";

interface EligibilityResponse {
  status: "registered" | "not_registered";
  allowed?: boolean;
  allowed_kinds?: PingKind[];
  can_chat?: boolean;
  can_call?: boolean;
  reason?: string;
}

// Set EXPO_PUBLIC_INVITE_URL to the Vercel deployment, e.g. https://<your-app>.vercel.app/invite
const INVITE_URL = process.env.EXPO_PUBLIC_INVITE_URL ?? "https://carping.example/invite";
const INVITE_TEXT = `בוא נצטרף ל-CarPing: תקשורת בין נהגים לפי לוחית רישוי. הורד את האפליקציה כאן: ${INVITE_URL}`;

/** Plate search -> eligibility check -> quick ping. Invite screen when not registered. */
export default function SearchPlateScreen() {
  const [input, setInput] = useState("");
  const [plate, setPlate] = useState<string | null>(null);
  const [result, setResult] = useState<EligibilityResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    const p = normalizePlate(input);
    if (!isValidPlate(p)) return Alert.alert("לוחית לא תקינה", "יש להזין 7 או 8 ספרות.");
    setBusy(true);
    try {
      const coords = await getCoords();
      const res = await callFunction<EligibilityResponse>("ping-eligibility", {
        plate: p,
        lat: coords?.lat,
        lng: coords?.lng,
      });
      setPlate(p);
      setResult(res);
    } catch (e) {
      Alert.alert("שגיאה", e instanceof ApiError ? (REASON_TEXT[e.code] ?? e.code) : "בדיקה נכשלה");
    } finally {
      setBusy(false);
    }
  };

  const send = async (kind: PingKind) => {
    if (!plate) return;
    setBusy(true);
    try {
      const coords = await getCoords();
      await callFunction("send-quick-ping", { plate, kind, lat: coords?.lat, lng: coords?.lng });
      Alert.alert("נשלח", "ההתראה נשלחה לבעל הרכב.");
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "error";
      Alert.alert("לא נשלח", REASON_TEXT[code] ?? "שגיאה בשליחה");
    } finally {
      setBusy(false);
    }
  };

  const openChat = async () => {
    if (!plate) return;
    setBusy(true);
    try {
      const coords = await getCoords();
      const { conversation_id } = await callFunction<{ conversation_id: string }>("open-chat", {
        plate,
        lat: coords?.lat,
        lng: coords?.lng,
      });
      // Navigate to the chat screen with conversation_id (chat UI not in this skeleton).
      Alert.alert("הצ'אט נפתח", `מזהה שיחה: ${conversation_id.slice(0, 8)}…`);
    } catch (e) {
      Alert.alert("לא זמין", REASON_TEXT[e instanceof ApiError ? e.code : "error"] ?? "הצ'אט אינו זמין כרגע");
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => supabase.auth.signOut();

  if (result?.status === "not_registered") {
    return (
      <View style={styles.wrap}>
        <Text style={styles.h1}>הרכב לא רשום ב-CarPing</Text>
        <Text style={styles.body}>שלח לבעל הרכב הזמנה כדי שיוכל להירשם ולקבל התראות.</Text>
        <Pressable style={styles.btn} onPress={() => Share.share({ message: INVITE_TEXT })}>
          <Text style={styles.btnText}>שתף הזמנה</Text>
        </Pressable>
        <Pressable onPress={() => setResult(null)}><Text style={styles.link}>חיפוש אחר</Text></Pressable>
      </View>
    );
  }

  if (result?.status === "registered" && plate) {
    const parked = PARKED_PINGS.filter((p) => result.allowed_kinds?.includes(p.kind));
    const driving = DRIVING_PINGS.filter((p) => result.allowed_kinds?.includes(p.kind));
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        <Text style={styles.h1}>לוחית {plate}</Text>
        {!result.allowed && <Text style={styles.warn}>{REASON_TEXT[result.reason ?? "unavailable"]}</Text>}

        {parked.length > 0 && <Text style={styles.h2}>בחניה</Text>}
        {parked.map((p) => (
          <Pressable key={p.kind} style={styles.ping} disabled={busy} onPress={() => send(p.kind)}>
            <Text style={styles.pingText}>{p.label}</Text>
          </Pressable>
        ))}

        {driving.length > 0 && <Text style={styles.h2}>בנסיעה (התראה קולית אצל הנהג)</Text>}
        {driving.map((p) => (
          <Pressable key={p.kind} style={styles.ping} disabled={busy} onPress={() => send(p.kind)}>
            <Text style={styles.pingText}>{p.label}</Text>
          </Pressable>
        ))}

        {result.can_chat && (
          <Pressable style={styles.btn} disabled={busy} onPress={openChat}>
            <Text style={styles.btnText}>פתח צ'אט</Text>
          </Pressable>
        )}
        <Pressable onPress={() => setResult(null)}><Text style={styles.link}>חיפוש אחר</Text></Pressable>
      </ScrollView>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.h1}>חיפוש לוחית</Text>
      <TextInput
        style={styles.input}
        placeholder="מספר רישוי (7–8 ספרות)"
        keyboardType="number-pad"
        value={input}
        onChangeText={setInput}
        maxLength={11}
      />
      <Pressable style={styles.btn} disabled={busy} onPress={check}>
        <Text style={styles.btnText}>{busy ? "בודק..." : "חפש"}</Text>
      </Pressable>
      <Pressable onPress={signOut}><Text style={styles.link}>התנתק</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12 },
  h1: { fontSize: 22, fontWeight: "700", textAlign: "right" },
  h2: { fontSize: 16, fontWeight: "600", color: "#555", textAlign: "right", marginTop: 8 },
  body: { fontSize: 16, textAlign: "right" },
  warn: { color: "#b45309", textAlign: "right" },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 10, padding: 12, fontSize: 20, textAlign: "center" },
  btn: { backgroundColor: "#1d4ed8", padding: 14, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "600" },
  ping: { borderWidth: 1, borderColor: "#1d4ed8", padding: 14, borderRadius: 10 },
  pingText: { fontSize: 17, textAlign: "right", color: "#1d4ed8", fontWeight: "600" },
  link: { color: "#1d4ed8", textAlign: "center", marginTop: 8 },
});
