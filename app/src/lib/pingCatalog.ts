// Keys must match PING_TEXT / ping_kind in the backend.
export type PingKind =
  | "blocked" | "lights_on" | "window_open" | "scratched" | "guard_or_tow"
  | "signal_on" | "lights_off" | "door_or_trunk_open";

export const PARKED_PINGS: { kind: PingKind; label: string }[] = [
  { kind: "blocked", label: "חסום" },
  { kind: "lights_on", label: "אורות דולקים" },
  { kind: "window_open", label: "חלון פתוח" },
  { kind: "scratched", label: "פגיעה / שפשוף" },
  { kind: "guard_or_tow", label: "פקח / גרירה" },
];

export const DRIVING_PINGS: { kind: PingKind; label: string }[] = [
  { kind: "signal_on", label: "איתות דולק" },
  { kind: "lights_off", label: "אורות כבויים" },
  { kind: "door_or_trunk_open", label: "דלת / בגאז׳ פתוח" },
];

/** Text spoken (TTS) on the receiving device for driving alerts. */
export const PING_TTS: Record<PingKind, string> = {
  blocked: "הרכב שלך חסום",
  lights_on: "אורות הרכב דולקים",
  window_open: "חלון הרכב פתוח",
  scratched: "הרכב שלך נפגע או נשרט",
  guard_or_tow: "פקח או גרירה באזור הרכב",
  signal_on: "שים לב, האיתות של הרכב דולק",
  lights_off: "שים לב, אורות הרכב כבויים",
  door_or_trunk_open: "שים לב, דלת או תא המטען פתוחים",
};

/** Hebrew messages for coarse server reasons. */
export const REASON_TEXT: Record<string, string> = {
  unavailable: "לא ניתן לשלוח התראה לרכב הזה כרגע.",
  too_far: "אתה רחוק מדי מהרכב. בעל הרכב הגביל את המרחק שממנו אפשר לפנות אליו.",
  sender_location_required: "יש להפעיל מיקום כדי לשלוח התראה לרכב הזה.",
  no_reference_location: "אין מיקום עדכני לרכב. נסה שוב מאוחר יותר.",
  wrong_mode: "ההתראה הזו אינה זמינה במצב הנוכחי של הרכב.",
  rate_limited: "שלחת יותר מדי בקשות. נסה שוב בעוד כמה דקות.",
};

/** Short Hebrew label for any ping kind (used by the inbox). */
export const PING_TEXT_KIND_LABEL: Record<string, string> = Object.fromEntries(
  [...PARKED_PINGS, ...DRIVING_PINGS].map((p) => [p.kind, p.label]),
);
