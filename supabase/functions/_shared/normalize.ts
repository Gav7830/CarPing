// Plate normalization. Mirrors public.normalize_plate() in the migration, so the
// DB trigger and the Edge Functions always agree on the stored value.

export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^0-9]/g, "");
}

/** Israeli private plates: 7 or 8 digits. */
export function isValidPlate(plate: string): boolean {
  return /^[0-9]{7,8}$/.test(plate);
}
