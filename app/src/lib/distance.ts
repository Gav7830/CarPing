// Slider steps in metres. Must match DISTANCE_STEPS_M in supabase/functions/_shared/rules.ts.
export const DISTANCE_STEPS_M = [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000] as const;
export const DEFAULT_DISTANCE_M = 300;

/** Slider position = index in the steps, and the last position means "any distance" (null). */
export const ANY_POSITION = DISTANCE_STEPS_M.length;

export function positionFromLimit(limitM: number | null): number {
  if (limitM === null) return ANY_POSITION;
  const idx = (DISTANCE_STEPS_M as readonly number[]).indexOf(limitM);
  return idx === -1 ? DISTANCE_STEPS_M.indexOf(DEFAULT_DISTANCE_M) : idx;
}

export function limitFromPosition(pos: number): number | null {
  return pos >= ANY_POSITION ? null : DISTANCE_STEPS_M[pos];
}

export function labelForLimit(limitM: number | null): string {
  return limitM === null ? "כל מרחק" : `עד ${limitM} מטר`;
}
