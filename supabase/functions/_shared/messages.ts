// Single source of truth for user-facing alert texts (Hebrew). The app keeps
// the same keys in app/src/lib/pingCatalog.ts for the send screen.
export const PING_TEXT: Record<string, string> = {
  blocked: "הרכב שלך חסום",
  lights_on: "אורות הרכב דולקים",
  window_open: "חלון הרכב פתוח",
  scratched: "הרכב שלך נפגע או נשרט",
  guard_or_tow: "פקח או גרירה באזור הרכב",
  signal_on: "שים לב, האיתות של הרכב דולק",
  lights_off: "שים לב, אורות הרכב כבויים",
  door_or_trunk_open: "שים לב, דלת או תא המטען פתוחים",
};

export const DRIVING_TTS_KINDS = new Set([
  "signal_on",
  "lights_off",
  "door_or_trunk_open",
]);
