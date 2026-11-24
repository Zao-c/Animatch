"use client";

type ShiftItem = {
  animeId: string;
  title: string;
  beforeRank: number;
  afterRank: number;
  change: number;
};

export function RankShiftChart({ items }: { items: ShiftItem[] }) {
  const top = items.slice(0, 8);
  if (top.length < 2) return null;

  const beforeOrder = [...top].sort((a, b) => a.beforeRank - b.beforeRank);
  const afterOrder = [...top].sort((a, b) => a.afterRank - b.afterRank);
  const rowH = 38;
  const height = top.length * rowH + 28;

  return (
    <div className="mb-5 hidden rounded-xl border border-white/[0.08] bg-[#0f1115] p-4 sm:block">
      <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
        <span>开播排名</span>
        <span>名次变化（Top {top.length}）</span>
        <span>完结排名</span>
      </div>
      <div className="relative" style={{ height }}>
        <svg
          viewBox={`0 0 600 ${height}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {top.map((item) => {
            const y1 = beforeOrder.findIndex((i) => i.animeId === item.animeId) * rowH + 20;
            const y2 = afterOrder.findIndex((i) => i.animeId === item.animeId) * rowH + 20;
            const stroke =
              item.change > 0
                ? "rgba(251, 191, 36, 0.72)"
                : item.change < 0
                  ? "rgba(161, 161, 170, 0.35)"
                  : "rgba(255, 255, 255, 0.18)";
            return (
              <path
                key={item.animeId}
                d={`M 210 ${y1} C 300 ${y1}, 300 ${y2}, 390 ${y2}`}
                fill="none"
                stroke={stroke}
                strokeWidth={item.change > 0 ? 2.2 : 1.5}
              />
            );
          })}
        </svg>

        <div className="grid h-full grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)]">
          <div className="space-y-0">
            {beforeOrder.map((item) => (
              <div key={item.animeId} className="flex items-center justify-between gap-2 pr-2 text-xs" style={{ height: rowH }}>
                <span className="truncate text-zinc-300" title={item.title}>{item.title}</span>
                <span className="shrink-0 font-mono tabular-nums text-zinc-500">#{item.beforeRank}</span>
              </div>
            ))}
          </div>
          <div />
          <div className="space-y-0">
            {afterOrder.map((item) => (
              <div key={item.animeId} className="flex items-center justify-between gap-2 pl-2 text-xs" style={{ height: rowH }}>
                <span className="shrink-0 font-mono tabular-nums text-zinc-400">#{item.afterRank}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-200" title={item.title}>{item.title}</span>
                <span
                  className={`shrink-0 font-mono text-[11px] tabular-nums ${
                    item.change > 0 ? "text-amber-300" : item.change < 0 ? "text-zinc-500" : "text-zinc-600"
                  }`}
                >
                  {item.change > 0 ? `▲${item.change}` : item.change < 0 ? `▼${-item.change}` : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
