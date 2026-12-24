type Position = { id: string; targets: readonly { id: string }[] };

export function restoreNavigation(key: string, positions: readonly Position[]) {
  const empty = { order: [] as string[], selected: null as string | null };
  try {
    const raw = localStorage.getItem(key) ?? sessionStorage.getItem(key);
    const value = JSON.parse(raw ?? 'null');
    // Earlier builds retained a single target ID for the tab.
    const selected = typeof value === 'string' ? value : value?.selected;
    const order: string[] = Array.isArray(value?.order) ? value.order : [];
    const known = new Set(positions.map(p => p.id));
    return {
      order: [...new Set(order.filter(id => known.has(id)))],
      selected: positions.some(p => p.targets.some(t => t.id === selected)) ? selected as string : null,
    };
  } catch { return empty; }
}

export function queueOrder<T extends Position>(positions: T[], order: readonly string[]) {
  if (!order.length) return positions;
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...positions].sort((a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
}
