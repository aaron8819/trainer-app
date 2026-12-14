export function WorkoutWarmup({ text }: { text?: string }) {
  if (!text) return null;
  return <section aria-label="Warm-up" className="mb-4 rounded-xl border border-slate-200 p-4">
    <h3 className="font-semibold">Warm-up <span className="text-sm font-normal">· No logging needed</span></h3>
    <p className="mt-2 whitespace-pre-wrap break-words text-sm">{text}</p>
  </section>;
}
