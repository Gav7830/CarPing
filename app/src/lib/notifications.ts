import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as Speech from "expo-speech";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { supabase } from "./supabase";
import { PING_TTS, type PingKind } from "./pingCatalog";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Asks for permission, gets the Expo push token and stores it server-side.
 * Never throws: without push the app still works, the user just gets no alerts.
 * Expo Go on Android has no remote push (SDK 53+); that needs a development build.
 */
export async function registerForPush(): Promise<void> {
  try {
    await register();
  } catch (e) {
    console.warn("Push registration skipped:", e instanceof Error ? e.message : String(e));
  }
}

async function register(): Promise<void> {
  if (!Device.isDevice) return;
  if (Constants.expoGoConfig != null && Platform.OS === "android") return;

  const current = await Notifications.getPermissionsAsync();
  const status =
    current.status === "granted"
      ? current.status
      : (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc("register_push_token", { p_token: token });
  if (error) console.warn("register_push_token failed", error.message);
}

/**
 * Driving alerts are spoken automatically on arrival.
 * Limitation: this works while the app is in the foreground. Background speech needs
 * an extra native approach (audio session config or a development build), outside this skeleton.
 */
export function attachPushListeners(): () => void {
  const sub = Notifications.addNotificationReceivedListener((n) => {
    const data = n.request.content.data as { type?: string; tts?: boolean; kind?: PingKind };
    if (data?.type === "quick_ping" && data.tts && data.kind && PING_TTS[data.kind]) {
      Speech.speak(PING_TTS[data.kind], { language: "he-IL", rate: 1.0 });
    }
  });
  return () => sub.remove();
}
