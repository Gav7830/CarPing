import React, { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { getCoords } from "../lib/location";
import { isValidPlate, normalizePlate } from "../lib/plate";
import { supabase } from "../lib/supabase";

interface Vehicle {
  id: string;
  plate: string;
  distance_filter: "any" | "within_300m";
}

/** Owner view: register a vehicle, set the distance filter, and mark "I parked here". */
export default function ParkedHereScreen() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [newPlate, setNewPlate] = useState("");

  const load = async () => {
    const { data, error } = await supabase
      .from("vehicles")
      .select("id, plate, distance_filter")
      .order("created_at");
    if (error) return Alert.alert("שגיאה", error.message);
    setVehicles(data as Vehicle[]);
  };

  useEffect(() => {
    void load();
  }, []);

  const addVehicle = async () => {
    const p = normalizePlate(newPlate);
    if (!isValidPlate(p)) return Alert.alert("לוחית לא תקינה", "יש להזין 7 או 8 ספרות.");
    const { data: session } = await supabase.auth.getSession();
    const { error } = await supabase
      .from("vehicles")
      .insert({ owner_id: session.session!.user.id, plate: p });
    if (error) return Alert.alert("שגיאה", error.message);
    setNewPlate("");
    void load();
  };

  const parkedHere = async (vehicle: Vehicle) => {
    const coords = await getCoords();
    if (!coords) return Alert.alert("נדרש מיקום", "אשר הרשאת מיקום כדי לסמן את החניה.");
    const { error } = await supabase
      .from("vehicles")
      .update({ parked_lat: coords.lat, parked_lng: coords.lng, parked_at: new Date().toISOString() })
      .eq("id", vehicle.id);
    if (error) return Alert.alert("שגיאה", error.message);
    Alert.alert("נשמר", "סימנו שחנית כאן.");
  };

  const toggleFilter = async (vehicle: Vehicle) => {
    const next = vehicle.distance_filter === "any" ? "within_300m" : "any";
    const { error } = await supabase.from("vehicles").update({ distance_filter: next }).eq("id", vehicle.id);
    if (error) return Alert.alert("שגיאה", error.message);
    void load();
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.h1}>הרכב שלי</Text>

      {vehicles.map((v) => (
        <View key={v.id} style={styles.card}>
          <Text style={styles.plate}>{v.plate}</Text>
          <Pressable style={styles.btn} onPress={() => parkedHere(v)}>
            <Text style={styles.btnText}>חניתי כאן</Text>
          </Pressable>
          <Pressable onPress={() => toggleFilter(v)}>
            <Text style={styles.link}>
              {v.distance_filter === "any" ? "מקבל התראות מכל מרחק" : "מקבל התראות רק עד 300 מטר"} (החלף)
            </Text>
          </Pressable>
        </View>
      ))}

      <TextInput
        style={styles.input}
        placeholder="הוסף לוחית (7–8 ספרות)"
        keyboardType="number-pad"
        value={newPlate}
        onChangeText={setNewPlate}
      />
      <Pressable style={styles.btn} onPress={addVehicle}>
        <Text style={styles.btnText}>הוסף רכב</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12 },
  h1: { fontSize: 22, fontWeight: "700", textAlign: "right" },
  card: { borderWidth: 1, borderColor: "#e5e7eb", borderRadius: 12, padding: 14, gap: 8 },
  plate: { fontSize: 20, fontWeight: "700", textAlign: "center", letterSpacing: 2 },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 10, padding: 12, fontSize: 18, textAlign: "center" },
  btn: { backgroundColor: "#1d4ed8", padding: 14, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "600" },
  link: { color: "#1d4ed8", textAlign: "center" },
});
