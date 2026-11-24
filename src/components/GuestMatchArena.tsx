"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimeCover } from "@/components/AnimeCover";
import { AppButton, appButtonClasses } from "@/components/ui/AppButton";

export interface GuestMatchItem {
  animeId: string;
  title: string;
  coverUrl: string | null;
}

interface GuestMatchState {
  ratings: Record<string, number>;
  counts: Record<string, number>;
  hidden: string[];
  history: Array<{ leftId: string; rightId: string; outcome: "LEFT" | "RIGHT" | "DRAW" | "HIDE_LEFT" | "HIDE_RIGHT"; prevLeft: number; prevRight: number }>;
  totalComparisons: number;
}

const DEFAULT_RATING = 1500;
const K_FACTOR = 32;

function expectedScore(a: number, b: number) {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

function pickNextPair(items: GuestMatchItem[], state: GuestMatchState, lastPairKey?: string): [GuestMatchItem, GuestMatchItem] | null {
  const hiddenSet = new Set(state.hidden);
  const active = items.filter((item) => !hiddenSet.has(item.animeId));
  if (active.length < 2) return null;

  const sorted = [...active].sort((a, b) => (state.counts[a.animeId] ?? 0) - (state.counts[b.animeId] ?? 0));
  const candidates = sorted.slice(0, Math.min(12, sorted.length));

  for (let attempt = 0; attempt < 12; attempt++) {
    const first = candidates[Math.floor(Math.random() * candidates.length)];
    const others = active.filter((i) => i.animeId !== first.animeId);
    others.sort((a, b) => Math.abs((state.ratings[a.animeId] ?? DEFAULT_RATING) - (state.ratings[first.animeId] ?? DEFAULT_RATING)) - Math.abs((state.ratings[b.animeId] ?? DEFAULT_RATING) - (state.ratings[first.animeId] ?? DEFAULT_RATING)));
    const pool = others.slice(0, Math.min(5, others.length));
    const second = pool[Math.floor(Math.random() * pool.length)];
    const key = [first.animeId, second.animeId].sort().join(":");
    if (key !== lastPairKey || active.length <= 2) {
      return Math.random() < 0.5 ? [first, second] : [second, first];
    }
  }
  return [active[0], active[1]];
}

const TIER_META = [
  { label: "S", bg: "bg-[#ff7f7f] text-zinc-950" },
  { label: "A", bg: "bg-[#ffbf7f] text-zinc-950" },
  { label: "B", bg: "bg-[#ffdf7f] text-zinc-950" },
  { label: "C", bg: "bg-[#bfff7f] text-zinc-950" },
  { label: "D", bg: "bg-[#7fff7f] text-zinc-950" }
] as const;

export function GuestMatchArena({
  poolId,
  poolName,
  items
}: {
  poolId: string;
  poolName: string;
  items: GuestMatchItem[];
}) {
  const storageKey = `animatch:guest-match:${poolId}`;
  const [state, setState] = useState<GuestMatchState>({
    ratings: {},
    counts: {},
    hidden: [],
    history: [],
    totalComparisons: 0
  });
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<"match" | "tier">("match");
  const [pair, setPair] = useState<[GuestMatchItem, GuestMatchItem] | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as GuestMatchState;
        if (parsed && typeof parsed.totalComparisons === "number") {
          setState(parsed);
          setPair(pickNextPair(items, parsed));
          setHydrated(true);
          return;
        }
      }
    } catch {
      // ignore storage failure
    }
    const fresh: GuestMatchState = { ratings: {}, counts: {}, hidden: [], history: [], totalComparisons: 0 };
    setPair(pickNextPair(items, fresh));
    setHydrated(true);
  }, [items, storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore quota failure
    }
  }, [hydrated, state, storageKey]);

  function vote(outcome: "LEFT" | "RIGHT" | "DRAW" | "HIDE_LEFT" | "HIDE_RIGHT") {
    if (!pair) return;
    const [left, right] = pair;
    const rL = state.ratings[left.animeId] ?? DEFAULT_RATING;
    const rR = state.ratings[right.animeId] ?? DEFAULT_RATING;

    const nextRatings = { ...state.ratings };
    const nextCounts = { ...state.counts };
    const nextHidden = [...state.hidden];
    let nextTotal = state.totalComparisons;

    if (outcome === "HIDE_LEFT") {
      if (!nextHidden.includes(left.animeId)) nextHidden.push(left.animeId);
    } else if (outcome === "HIDE_RIGHT") {
      if (!nextHidden.includes(right.animeId)) nextHidden.push(right.animeId);
    } else {
      const sL = outcome === "LEFT" ? 1 : outcome === "RIGHT" ? 0 : 0.5;
      const eL = expectedScore(rL, rR);
      nextRatings[left.animeId] = Math.round((rL + K_FACTOR * (sL - eL)) * 10) / 10;
      nextRatings[right.animeId] = Math.round((rR + K_FACTOR * ((1 - sL) - (1 - eL))) * 10) / 10;
      nextCounts[left.animeId] = (nextCounts[left.animeId] ?? 0) + 1;
      nextCounts[right.animeId] = (nextCounts[right.animeId] ?? 0) + 1;
      nextTotal += 1;
    }

    const nextState: GuestMatchState = {
      ratings: nextRatings,
      counts: nextCounts,
      hidden: nextHidden,
      history: [...state.history.slice(-49), { leftId: left.animeId, rightId: right.animeId, outcome, prevLeft: rL, prevRight: rR }],
      totalComparisons: nextTotal
    };
    setState(nextState);
    setPair(pickNextPair(items, nextState, [left.animeId, right.animeId].sort().join(":")));
  }

  function undo() {
    const last = state.history[state.history.length - 1];
    if (!last) return;
    const nextRatings = { ...state.ratings, [last.leftId]: last.prevLeft, [last.rightId]: last.prevRight };
    const nextCounts = { ...state.counts };
    let nextHidden = state.hidden;
    let nextTotal = state.totalComparisons;

    if (last.outcome === "HIDE_LEFT") {
      nextHidden = nextHidden.filter((id) => id !== last.leftId);
    } else if (last.outcome === "HIDE_RIGHT") {
      nextHidden = nextHidden.filter((id) => id !== last.rightId);
    } else {
      nextCounts[last.leftId] = Math.max(0, (nextCounts[last.leftId] ?? 1) - 1);
      nextCounts[last.rightId] = Math.max(0, (nextCounts[last.rightId] ?? 1) - 1);
      nextTotal = Math.max(0, nextTotal - 1);
    }

    const nextState: GuestMatchState = {
      ratings: nextRatings,
      counts: nextCounts,
      hidden: nextHidden,
      history: state.history.slice(0, -1),
      totalComparisons: nextTotal
    };
    setState(nextState);
    const leftItem = items.find((i) => i.animeId === last.leftId);
    const rightItem = items.find((i) => i.animeId === last.rightId);
    if (leftItem && rightItem) setPair([leftItem, rightItem]);
  }

  function resetAll() {
    if (!window.confirm("清空本地试玩记录并重新开始？")) return;
    const fresh: GuestMatchState = { ratings: {}, counts: {}, hidden: [], history: [], totalComparisons: 0 };
    setState(fresh);
    setPair(pickNextPair(items, fresh));
  }

  const ranked = useMemo(() => {
    const hiddenSet = new Set(state.hidden);
    return items
      .filter((i) => !hiddenSet.has(i.animeId) && (state.counts[i.animeId] ?? 0) > 0)
      .sort((a, b) => (state.ratings[b.animeId] ?? DEFAULT_RATING) - (state.ratings[a.animeId] ?? DEFAULT_RATING));
  }, [items, state.counts, state.hidden, state.ratings]);

  const tiered = useMemo(() => {
    const buckets: GuestMatchItem[][] = [[], [], [], [], []];
    const total = ranked.length;
    if (!total) return buckets;
    ranked.forEach((item, idx) => {
      const pct = idx / total;
      const tierIndex = pct < 0.12 ? 0 : pct < 0.32 ? 1 : pct < 0.62 ? 2 : pct < 0.85 ? 3 : 4;
      buckets[tierIndex].push(item);
    });
    return buckets;
  }, [ranked]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/pools/${poolId}`} className="text-xs text-zinc-400 hover:text-white">
            ← {poolName}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-white">{poolName}</h1>
        </div>
        <div className="flex items-center gap-2">
          <AppButton variant={view === "match" ? "secondary" : "quiet"} size="sm" onClick={() => setView("match")}>
            对决（{state.totalComparisons}）
          </AppButton>
          <AppButton variant={view === "tier" ? "secondary" : "quiet"} size="sm" onClick={() => setView("tier")}>
            我的榜单（{ranked.length}）
          </AppButton>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#14161b] px-4 py-2.5 text-xs text-zinc-400">
        <span>游客试玩 · 记录仅保存在当前浏览器，不计入社区统计。</span>
        <Link href={`/login?next=${encodeURIComponent(`/pools/${poolId}`)}`} className="font-medium text-white underline underline-offset-4">
          登录后计入社区榜 →
        </Link>
      </div>

      {view === "match" ? (
        pair ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:gap-5">
              {pair.map((item, idx) => (
                <div key={item.animeId} className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#14161b] p-3 sm:p-4">
                  <button
                    type="button"
                    onClick={() => vote(idx === 0 ? "LEFT" : "RIGHT")}
                    className="group flex flex-1 flex-col text-left focus-visible:outline-none"
                  >
                    <AnimeCover
                      src={item.coverUrl}
                      title={item.title}
                      size="lg"
                      loading="eager"
                      className="aspect-[2/3] w-full rounded-xl transition-transform duration-150 group-hover:scale-[1.01]"
                    />
                    <h2 className="mt-3 line-clamp-2 text-sm font-semibold text-white sm:text-base">{item.title}</h2>
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <AppButton
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      onClick={() => vote(idx === 0 ? "LEFT" : "RIGHT")}
                    >
                      选这个
                    </AppButton>
                    <button
                      type="button"
                      onClick={() => vote(idx === 0 ? "HIDE_LEFT" : "HIDE_RIGHT")}
                      className="rounded-lg px-2 py-1.5 text-xs text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-300"
                    >
                      没看过
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <AppButton variant="secondary" size="sm" onClick={() => vote("DRAW")}>差不多</AppButton>
              <AppButton variant="ghost" size="sm" disabled={!state.history.length} onClick={undo}>撤销</AppButton>
              <AppButton variant="quiet" size="sm" disabled={!state.totalComparisons && !state.hidden.length} onClick={resetAll}>重来</AppButton>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/[0.08] bg-[#14161b] p-8 text-center">
            <p className="text-sm text-zinc-300">可用作品不足 2 部。</p>
            {state.hidden.length > 0 && (
              <AppButton className="mt-4" variant="secondary" size="sm" onClick={resetAll}>重置已跳过作品</AppButton>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {ranked.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#14161b] p-8 text-center text-sm text-zinc-400">
              先完成几场对决，这里会实时生成你的本地榜单。
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#14161b]">
              {TIER_META.map((tier, idx) => (
                <div key={tier.label} className="grid grid-cols-[56px_minmax(0,1fr)] border-b border-white/[0.08] last:border-0 sm:grid-cols-[72px_minmax(0,1fr)]">
                  <div className={`flex items-center justify-center text-lg font-semibold ${tier.bg}`}>
                    {tier.label}
                  </div>
                  <div className="flex flex-wrap gap-2 bg-[#0f1115] p-2.5">
                    {tiered[idx].map((item) => (
                      <div key={item.animeId} className="w-16 sm:w-20">
                        <AnimeCover src={item.coverUrl} title={item.title} size="sm" className="aspect-[2/3] h-auto w-full rounded-md" />
                        <p className="mt-1 line-clamp-2 text-[11px] leading-tight text-zinc-300">{item.title}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <span>想手动拖拽微调并导出长图？</span>
            <Link href={`/pools/${poolId}/tier-maker`} className={appButtonClasses({ variant: "secondary", size: "sm" })}>
              打开自由 Tier List →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
