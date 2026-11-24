export type SourceOption = {
  id: string;
  title: string;
  status: string;
  poolId: string;
  pool: { name: string };
};

export type SuggestedSlot = {
  seasonId: string;
  quarter: number;
  phase: "OPENING" | "ENDING";
};

export function inferQuarterFromText(text: string): number | null {
  const s = text.toLowerCase();
  if (/(冬|1月|一月|q1|winter)/.test(s)) return 1;
  if (/(春|4月|四月|q2|spring)/.test(s)) return 2;
  if (/(夏|7月|七月|q3|summer)/.test(s)) return 3;
  if (/(秋|10月|十月|q4|autumn|fall)/.test(s)) return 4;
  return null;
}

export function inferPhaseFromText(text: string): "OPENING" | "ENDING" | null {
  const s = text.toLowerCase();
  if (/(完结|收官|终评|结束|final|ending)/.test(s)) return "ENDING";
  if (/(开播|初评|首播|期初|opening|start)/.test(s)) return "OPENING";
  return null;
}

export function suggestAnnualSlots(options: SourceOption[], year: number): SuggestedSlot[] {
  const usedSlots = new Set<string>();
  const usedIds = new Set<string>();
  const result: SuggestedSlot[] = [];

  const yearStr = String(year);
  const scored = [...options].sort((a, b) => {
    const aHasYear = `${a.pool.name} ${a.title}`.includes(yearStr) ? 1 : 0;
    const bHasYear = `${b.pool.name} ${b.title}`.includes(yearStr) ? 1 : 0;
    return bHasYear - aHasYear;
  });

  for (const opt of scored) {
    if (usedIds.has(opt.id)) continue;
    const text = `${opt.pool.name} ${opt.title}`;
    const quarter = inferQuarterFromText(text);
    const phase = inferPhaseFromText(text);
    if (!quarter || !phase) continue;
    const key = `${quarter}:${phase}`;
    if (usedSlots.has(key)) continue;
    usedSlots.add(key);
    usedIds.add(opt.id);
    result.push({ seasonId: opt.id, quarter, phase });
  }

  return result.sort((a, b) => a.quarter - b.quarter || (a.phase === "OPENING" ? -1 : 1));
}
