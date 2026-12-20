import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Slider from "@react-native-community/slider";
import {
  ANY_POSITION,
  DISTANCE_STEPS_M,
  labelForLimit,
  limitFromPosition,
  positionFromLimit,
} from "../lib/distance";

interface Props {
  /** Current limit in metres, or null for "any distance". */
  value: number | null;
  /** Called once the finger is lifted, so the value is saved once per gesture. */
  onSave: (limitM: number | null) => void;
  disabled?: boolean;
}

/** "Who can reach me": a slider from 50 m to any distance. Default 300 m. */
export default function DistanceSlider({ value, onSave, disabled }: Props) {
  const [pos, setPos] = useState(positionFromLimit(value));

  useEffect(() => setPos(positionFromLimit(value)), [value]);

  const limit = limitFromPosition(pos);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>מי יכול לשלוח לי התראה?</Text>
      <Text style={styles.value}>{labelForLimit(limit)}</Text>
      <Slider
        style={styles.slider}
        minimumValue={0}
        maximumValue={ANY_POSITION}
        step={1}
        value={pos}
        disabled={disabled}
        minimumTrackTintColor="#1d4ed8"
        maximumTrackTintColor="#d1d5db"
        thumbTintColor="#1d4ed8"
        onValueChange={(v) => setPos(Math.round(v))}
        onSlidingComplete={(v) => onSave(limitFromPosition(Math.round(v)))}
      />
      <View style={styles.ticks}>
        <Text style={styles.tick}>{DISTANCE_STEPS_M[0]} מ׳</Text>
        <Text style={styles.tick}>300 מ׳</Text>
        <Text style={styles.tick}>כל מרחק</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  title: { fontSize: 15, color: "#374151", textAlign: "right" },
  value: { fontSize: 18, fontWeight: "700", color: "#1d4ed8", textAlign: "center" },
  slider: { width: "100%", height: 40 },
  ticks: { flexDirection: "row", justifyContent: "space-between" },
  tick: { fontSize: 12, color: "#6b7280" },
});
