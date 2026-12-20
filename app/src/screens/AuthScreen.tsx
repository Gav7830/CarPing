import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";
import { AUTH_REDIRECT_URL } from "../lib/authLinks";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email sign-in (free with Supabase Auth). The address stays in auth.users and
 * is never shown to other users.
 * - Default email template: the user taps "Sign in" in the email and the app
 *   opens signed in (handled in useSession / authLinks).
 * - With custom SMTP and {{ .Token }} in the template, the email also carries a
 *   code that can be typed below. Both paths work side by side.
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
      options: { shouldCreateUser: true, emailRedirectTo: AUTH_REDIRECT_URL },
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
          <Text style={styles.hint}>נשלח אליך קישור כניסה למייל. המייל לא מוצג לאף משתמש אחר.</Text>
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
            <Text style={styles.btnText}>{busy ? "שולח..." : "שלח לי קישור כניסה"}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.sentTitle}>שלחנו מייל אל {normalized}</Text>
          <Text style={styles.hint}>פתח את המייל בטלפון הזה ולחץ על הקישור. האפליקציה תיפתח ותכניס אותך.</Text>
          <Text style={styles.hint}>אם קיבלת במייל קוד, אפשר גם להזין אותו כאן:</Text>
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
  sentTitle: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 10, padding: 12, fontSize: 18, textAlign: "center" },
  btn: { backgroundColor: "#1d4ed8", padding: 14, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "600" },
  link: { color: "#1d4ed8", textAlign: "center", marginTop: 4 },
});
