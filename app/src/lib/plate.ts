/** Same rule as the server (supabase/functions/_shared/normalize.ts). The server is authoritative. */
export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^0-9]/g, "");
}

export function isValidPlate(plate: string): boolean {
  return /^[0-9]{7,8}$/.test(plate);
}
