import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email OTP sign-in (free with Supabase Auth). The address stays in auth.users
 * and is never shown to other users. Requires the "Magic Link" email template to
 * include {{ .Token }} so the email carries a code (see README).
 */
export default function AuthScreen() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const normalized = email.trim().toLowerCase();

  const send = async () => {
    if (!EMAIL_RE.test(normalized)) return Alert.alert("כתובת לא תקינה", "יש להזין כתובת מייל תקינה.");
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: normalized,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) return Alert.alert("שגיאה", error.message);
    setSent(true);
  };

  const verify = async () => {
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: normalized, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) Alert.alert("קוד שגוי", error.message);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>CarPing</Text>
      {!sent ? (
        <>
          <Text style={styles.hint}>נשלח אליך קוד כניסה למייל. המייל לא מוצג לאף משתמש אחר.</Text>
          <TextInput
            style={styles.input}
            placeholder="כתובת מייל"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            value={email}
            onChangeText={setEmail}
          />
          <Pressable style={styles.btn} onPress={send} disabled={busy}>
            <Text style={styles.btnText}>{busy ? "שולח..." : "שלח קוד"}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.hint}>הזן את הקוד שנשלח אל {normalized}</Text>
          <TextInput
            style={styles.input}
            placeholder="קוד מהמייל"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
            value={code}
            onChangeText={setCode}
          />
          <Pressable style={styles.btn} onPress={verify} disabled={busy}>
            <Text style={styles.btnText}>{busy ? "מאמת..." : "כניסה"}</Text>
          </Pressable>
          <Pressable onPress={() => { setSent(false); setCode(""); }}>
            <Text style={styles.link}>שינוי כתובת או שליחה מחדש</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", padding: 24, gap: 12 },
  title: { fontSize: 32, fontWeight: "700", textAlign: "center", marginBottom: 16 },
  hint: { fontSize: 15, color: "#4b5563", textAlign: "center" },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 10, padding: 12, fontSize: 18, textAlign: "center" },
  btn: { backgroundColor: "#1d4ed8", padding: 14, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "600" },
  link: { color: "#1d4ed8", textAlign: "center", marginTop: 4 },
});
