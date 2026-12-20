import { useEffect, useState } from "react";
import { Alert } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { startLocationReporting } from "../lib/location";
import { attachPushListeners, registerForPush } from "../lib/notifications";
import { listenForSignInLinks } from "../lib/authLinks";

/** Session state plus the side effects that belong to a signed-in user (push, location). */
export function useSession(): { session: Session | null; ready: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    // Sign-in link from the email ("Sign in" button) opens the app here.
    const stopLinks = listenForSignInLinks((message) =>
      Alert.alert("הקישור לא תקין", `${message}\nבקש קישור חדש ממסך הכניסה.`),
    );
    return () => {
      sub.subscription.unsubscribe();
      stopLinks();
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    void registerForPush();
    const stopPush = attachPushListeners();
    const stopLocation = startLocationReporting(30_000);
    return () => {
      stopPush();
      stopLocation();
    };
  }, [session]);

  return { session, ready };
}
