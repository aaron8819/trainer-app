export function resolveRestSeconds(role: string | undefined, prescribed?: string | null,
  session?: number, exercise?: string) {
  if (exercise) return Number(exercise);
  return session ?? (prescribed != null ? Number(prescribed) : role === 'Main lift' ? 180 : 120);
}
