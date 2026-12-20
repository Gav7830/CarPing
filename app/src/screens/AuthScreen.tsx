import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";

/** Phone OTP sign-in. The phone number stays in auth.users and is never shown to others. */
export default function AuthScreen() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: phone.trim() });
    setBusy(false);
    if (error) return Alert.alert("שגיאה", error.message);
    setSent(true);
  };

  const verify = async () => {
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: phone.trim(), token: code.trim(), type: "sms" });
    setBusy(false);
    if (error) Alert.alert("קוד שגוי", error.message);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>CarPing</Text>
      {!sent ? (
        <>
          <TextInput style={styles.input} placeholder="מספר טלפון (+972...)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <Pressable style={styles.btn} onPress={send} disabled={busy}>
            <Text style={styles.btnText}>שלח קוד</Text>
          </Pressable>
        </>
      ) : (
        <>
          <TextInput style={styles.input} placeholder="קוד אימות" keyboardType="number-pad" value={code} onChangeText={setCode} />
          <Pressable style={styles.btn} onPress={verify} disabled={busy}>
            <Text style={styles.btnText}>אמת</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", padding: 24, gap: 12 },
  title: { fontSize: 32, fontWeight: "700", textAlign: "center", marginBottom: 16 },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 10, padding: 12, fontSize: 18, textAlign: "right" },
  btn: { backgroundColor: "#1d4ed8", padding: 14, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "600" },
});
