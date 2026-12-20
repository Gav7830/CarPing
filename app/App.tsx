import React, { useState } from "react";
import { I18nManager, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "./src/hooks/useSession";
import AuthScreen from "./src/screens/AuthScreen";
import SearchPlateScreen from "./src/screens/SearchPlateScreen";
import ParkedHereScreen from "./src/screens/ParkedHereScreen";
import ModerationScreen from "./src/screens/ModerationScreen";

// Hebrew UI: RTL. Takes effect after a reload on the first launch.
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

type Tab = "search" | "mycar" | "inbox";

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

// SafeAreaView from react-native-safe-area-context keeps content clear of the
// status bar and of Android's navigation buttons (the app draws edge to edge).
function Root() {
  const { session, ready } = useSession();
  const [tab, setTab] = useState<Tab>("search");

  if (!ready) return null;
  if (!session) {
    return (
      <SafeAreaView style={styles.root}>
        <AuthScreen />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.content}>
        {tab === "search" && <SearchPlateScreen />}
        {tab === "mycar" && <ParkedHereScreen />}
        {tab === "inbox" && <ModerationScreen />}
      </View>
      <View style={styles.tabs}>
        <Pressable style={styles.tab} onPress={() => setTab("search")}>
          <Text style={[styles.tabText, tab === "search" && styles.active]}>חיפוש</Text>
        </Pressable>
        <Pressable style={styles.tab} onPress={() => setTab("mycar")}>
          <Text style={[styles.tabText, tab === "mycar" && styles.active]}>הרכב שלי</Text>
        </Pressable>
        <Pressable style={styles.tab} onPress={() => setTab("inbox")}>
          <Text style={[styles.tabText, tab === "inbox" && styles.active]}>התראות וחסימות</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  content: { flex: 1 },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderColor: "#e5e7eb" },
  tab: { flex: 1, padding: 16, alignItems: "center" },
  tabText: { fontSize: 16, color: "#6b7280" },
  active: { color: "#1d4ed8", fontWeight: "700" },
});
