import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { startLocationReporting } from "../lib/location";
import { attachPushListeners, registerForPush } from "../lib/notifications";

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
    return () => sub.subscription.unsubscribe();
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
