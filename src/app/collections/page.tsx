"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageShell } from "@/components/PageShell";
import { AnimeCover } from "@/components/AnimeCover";
import { AppButton, appButtonClasses } from "@/components/ui/AppButton";
import { DashboardTabs } from "@/components/ui/DashboardTabs";
import { CollectionPager } from "@/components/ui/CollectionPager";
import { RankShiftChart } from "@/components/collections/RankShiftChart";
import { featureRequest } from "@/lib/feature-api";
import { suggestAnnualSlots, type SourceOption } from "@/lib/collection-suggest";
import type { CollectionInput, getCollection } from "@/lib/collection-service";

type Collection = Awaited<ReturnType<typeof getCollection>>;
type Summary = { id: string; title: string; year: number; finalPoolId: string | null; _count: { sources: number } };

const QUARTERS = [
  { id: 1, short: "冬", range: "1–3 月" },
  { id: 2, short: "春", range: "4–6 月" },
  { id: 3, short: "夏", range: "7–9 月" },
  { id: 4, short: "秋", range: "10–12 月" }
] as const;

const panel = "rounded-2xl border border-white/[0.08] bg-[#14161b] p-4 sm:p-5";
const field = "anime-field";

export default function CollectionsPage() {
  const [collections, setCollections] = useState<Summary[]>([]);
  const [activeId, setActiveId] = useState("");
  const [detail, setDetail] = useState<Collection | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"review" | "compare">("review");
  const [view, setView] = useState<"personal" | "community">("personal");
  const [quarter, setQuarter] = useState(1);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState<CollectionInput>({ title: `${new Date().getFullYear()} 年度动画`, year: new Date().getFullYear(), sources: [] });
  const [editId, setEditId] = useState<string | undefined>();
  const [options, setOptions] = useState<SourceOption[]>([]);
  const [query, setQuery] = useState("");
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [pickingSlot, setPickingSlot] = useState<{ quarter: number; phase: "OPENING" | "ENDING" } | null>(null);

  const loadList = useCallback(async () => {
    const list = await featureRequest<Summary[]>("/api/collections");
    setCollections(list);
    setAuthRequired(false);
    return list;
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadList()
      .then((list) => {
        if (!cancelled) setActiveId(new URLSearchParams(window.location.search).get("id") ?? list[0]?.id ?? "");
      })
      .catch((e) => {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : "加载失败";
        if (msg.includes("登录")) setAuthRequired(true);
        else setError(msg);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [loadList]);

  useEffect(() => {
    setDetail(null);
    if (!activeId) return;
    const abort = new AbortController();
    setDetailLoading(true);
    setError(null);
    setPage(1);
    featureRequest<Collection>(`/api/collections/${encodeURIComponent(activeId)}`, { signal: abort.signal })
      .then(setDetail)
      .catch((e) => { if (!abort.signal.aborted) setError(e.message); })
      .finally(() => { if (!abort.signal.aborted) setDetailLoading(false); });
    return () => abort.abort();
  }, [activeId, reload]);

  useEffect(() => {
    if (!editing) return;
    const abort = new AbortController();
    setSourceLoading(true);
    setSourceError(null);
    const timer = setTimeout(() => {
      featureRequest<SourceOption[]>(`/api/collections/sources?q=${encodeURIComponent(query)}`, { signal: abort.signal })
        .then(setOptions)
        .catch((e) => { if (!abort.signal.aborted) setSourceError(e.message); })
        .finally(() => { if (!abort.signal.aborted) setSourceLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, editing]);

  function openEditor(existing?: Collection) {
    setEditId(existing?.id);
    setError(null);
    setPickingSlot(null);
    setForm(
      existing
        ? {
            title: existing.title,
            year: existing.year,
            sources: existing.sources.map((s) => ({
              seasonId: s.seasonId,
              quarter: s.quarter,
              phase: s.phase as "OPENING" | "ENDING"
            }))
          }
        : { title: `${new Date().getFullYear()} 年度动画`, year: new Date().getFullYear(), sources: [] }
    );
    setEditing(true);
  }

  function setSlot(q: number, phase: "OPENING" | "ENDING", seasonId: string) {
    setForm((prev) => ({
      ...prev,
      sources: [
        ...prev.sources.filter((s) => !(s.quarter === q && s.phase === phase)),
        ...(seasonId ? [{ seasonId, quarter: q, phase }] : [])
      ]
    }));
  }

  function autoFillSlots() {
    const suggested = suggestAnnualSlots(options, form.year);
    if (!suggested.length) return;
    setForm((prev) => ({ ...prev, sources: suggested }));
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const saved = await featureRequest<{ id: string }>(
        editId ? `/api/collections/${editId}` : "/api/collections",
        { method: editId ? "PATCH" : "POST", body: JSON.stringify(form) }
      );
      await loadList();
      setActiveId(saved.id);
      setReload((n) => n + 1);
      setEditing(false);
      window.history.replaceState(null, "", `/collections?id=${saved.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }

  async function annualFinal() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      const result = await featureRequest<{ poolId: string }>(`/api/collections/${detail.id}/final`, { method: "POST" });
      window.location.assign(`/pools/${result.poolId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建失败");
      setBusy(false);
    }
  }

  async function remove() {
    if (!detail || !window.confirm("删除这个组合？来源赛季和已生成的年度番组会保留。")) return;
    setBusy(true);
    setError(null);
    try {
      await featureRequest(`/api/collections/${detail.id}`, { method: "DELETE" });
      const list = await loadList();
      setActiveId(list[0]?.id ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBusy(false);
    }
  }

  const differences = detail?.comparisons.find((item) => item.quarter === quarter)?.[view] ?? [];
  const pages = Math.max(1, Math.ceil(differences.length / 8));
  const currentPage = Math.min(page, pages);

  const currentStep = !detail
    ? 1
    : detail.finalPoolId
      ? 4
      : detail.comparisons.some((c) => c.ready)
        ? 3
        : 2;

  return (
    <PageShell>
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">年度组合</h1>
            <p className="mt-1.5 text-sm text-zinc-400">汇总四季开播与完结记录，查看排名变化并发起年度总决选。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/awards" className={appButtonClasses({ variant: "ghost" })}>
              年度动画大赏 →
            </Link>
            {!authRequired && (
              <AppButton onClick={() => openEditor()} disabled={busy}>
                新建组合
              </AppButton>
            )}
          </div>
        </header>

        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { step: 1, title: "收集四季" },
            { step: 2, title: "开播/完结对照" },
            { step: 3, title: "年度总决选" },
            { step: 4, title: "生成年度榜" }
          ].map((item) => {
            const active = currentStep >= item.step;
            return (
              <li
                key={item.step}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                  active
                    ? "border-white/20 bg-[#181b21] text-white"
                    : "border-white/[0.06] bg-[#101216] text-zinc-500"
                }`}
              >
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] ${active ? "bg-white text-zinc-950" : "bg-white/[0.06] text-zinc-500"}`}>
                  {item.step}
                </span>
                <span className="truncate font-medium">{item.title}</span>
              </li>
            );
          })}
        </ol>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-100">
            {error}
          </div>
        )}

        {loading ? (
          <p role="status" className={panel}>正在加载年度组合…</p>
        ) : authRequired ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#181b21] p-4 sm:p-5">
              <div>
                <p className="text-sm font-medium text-white">示例预览 · 登录后整理你自己的四季记录</p>
                <p className="mt-1 text-xs text-zinc-400">关联各季度开播/完结赛季，自动生成排名变化图与年度总决选。</p>
              </div>
              <Link href="/login?next=%2Fcollections" className={appButtonClasses({ variant: "primary" })}>
                登录 / 注册
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {QUARTERS.map((q) => (
                <article key={q.id} className="rounded-2xl border border-white/[0.08] bg-[#14161b] p-4 opacity-80">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">{q.short}季 · {q.range}</h2>
                    <span className="text-[11px] text-zinc-500">示例</span>
                  </div>
                  <div className="mt-3 space-y-2 text-xs text-zinc-400">
                    <div className="flex items-center justify-between rounded-lg bg-[#0f1115] px-3 py-2">
                      <span>开播评价</span>
                      <span className="text-zinc-500">待关联</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-[#0f1115] px-3 py-2">
                      <span>完结评价</span>
                      <span className="text-zinc-500">待关联</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid min-w-0 gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
            <aside className={`${panel} self-start`}>
              <h2 className="mb-3 text-sm font-semibold text-zinc-300">我的组合</h2>
              <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {collections.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveId(item.id);
                      setEditing(false);
                      window.history.replaceState(null, "", `/collections?id=${item.id}`);
                    }}
                    aria-pressed={activeId === item.id}
                    className={`min-w-[160px] shrink-0 rounded-xl border p-3 text-left transition-colors lg:min-w-0 lg:w-full ${
                      activeId === item.id
                        ? "border-white/30 bg-white/[0.08] text-white"
                        : "border-white/[0.08] text-zinc-300 hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    <span className="mt-0.5 block text-xs text-zinc-500">
                      {item.year} · {item._count.sources} 个阶段
                    </span>
                  </button>
                ))}
              </div>
              {!collections.length && (
                <p className="text-xs leading-6 text-zinc-500">先建一个组合，逐季补齐即可。</p>
              )}
            </aside>

            <div className="min-w-0 space-y-5">
              {editing ? (
                <section className={panel} aria-label="编辑年度组合">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold text-white">{editId ? "编辑组合" : "新建年度组合"}</h2>
                    <AppButton
                      variant="secondary"
                      size="sm"
                      disabled={sourceLoading || !options.length}
                      onClick={autoFillSlots}
                    >
                      自动识别四季
                    </AppButton>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_110px]">
                    <label className="space-y-1.5 text-xs text-zinc-400">
                      组合名称
                      <input
                        className={field}
                        value={form.title}
                        maxLength={80}
                        onChange={(e) => setForm({ ...form, title: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1.5 text-xs text-zinc-400">
                      年份
                      <input
                        type="number"
                        min={2000}
                        max={2100}
                        className={field}
                        value={form.year}
                        onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                      />
                    </label>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    {QUARTERS.map((q) => (
                      <div key={q.id} className="rounded-xl border border-white/[0.08] bg-[#0f1115] p-3.5">
                        <p className="text-sm font-semibold text-white">{q.short}季 · {q.range}</p>
                        <div className="mt-3 space-y-2">
                          {(["OPENING", "ENDING"] as const).map((phase) => {
                            const selectedId = form.sources.find((s) => s.quarter === q.id && s.phase === phase)?.seasonId ?? "";
                            const matchedOpt = options.find((o) => o.id === selectedId);
                            const matchedDetail = detail?.sources.find((s) => s.seasonId === selectedId);
                            const displayName = matchedOpt
                              ? `${matchedOpt.pool.name} / ${matchedOpt.title}`
                              : matchedDetail
                                ? `${matchedDetail.poolName} / ${matchedDetail.title}`
                                : selectedId
                                  ? "已选赛季"
                                  : "";
                            return (
                              <div key={phase} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#14161b] px-3 py-2 text-xs">
                                <div className="min-w-0">
                                  <span className="text-zinc-400">{phase === "OPENING" ? "开播" : "完结"}</span>
                                  <p className="mt-0.5 truncate text-zinc-200">{displayName || "未选择"}</p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {selectedId && (
                                    <button
                                      type="button"
                                      onClick={() => setSlot(q.id, phase, "")}
                                      className="rounded-md px-2 py-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200"
                                    >
                                      清除
                                    </button>
                                  )}
                                  <AppButton
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setPickingSlot({ quarter: q.id, phase })}
                                  >
                                    {selectedId ? "更换" : "选择"}
                                  </AppButton>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  {pickingSlot && (
                    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" onClick={() => setPickingSlot(null)}>
                      <div
                        className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#14161b] p-5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-semibold text-white">
                            选择{QUARTERS[pickingSlot.quarter - 1].short}季 · {pickingSlot.phase === "OPENING" ? "开播" : "完结"}赛季
                          </h3>
                          <button type="button" onClick={() => setPickingSlot(null)} className="rounded-lg px-2 py-1 text-zinc-400 hover:text-white">
                            ✕
                          </button>
                        </div>
                        <input
                          className={`${field} mt-3`}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="搜索番组名或赛季名"
                          autoFocus
                        />
                        {sourceLoading && <p className="mt-3 text-xs text-zinc-400">加载赛季中…</p>}
                        {sourceError && <p className="mt-3 text-xs text-rose-300">{sourceError}</p>}
                        <div className="mt-3 flex-1 space-y-2 overflow-y-auto">
                          {options.map((opt) => {
                            const usedElsewhere = form.sources.some(
                              (s) => s.seasonId === opt.id && !(s.quarter === pickingSlot.quarter && s.phase === pickingSlot.phase)
                            );
                            const isCurrent = form.sources.some(
                              (s) => s.seasonId === opt.id && s.quarter === pickingSlot.quarter && s.phase === pickingSlot.phase
                            );
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={usedElsewhere}
                                onClick={() => {
                                  setSlot(pickingSlot.quarter, pickingSlot.phase, opt.id);
                                  setPickingSlot(null);
                                }}
                                className={`w-full rounded-xl border px-3.5 py-3 text-left transition-colors ${
                                  isCurrent
                                    ? "border-white/35 bg-white/[0.1] text-white"
                                    : usedElsewhere
                                      ? "cursor-not-allowed border-white/[0.04] bg-[#0f1115] text-zinc-600"
                                      : "border-white/[0.08] bg-[#0f1115] text-zinc-200 hover:border-white/25 hover:bg-[#191c23]"
                                }`}
                              >
                                <p className="truncate text-sm font-medium">{opt.pool.name}</p>
                                <p className="mt-0.5 truncate text-xs text-zinc-400">{opt.title}</p>
                              </button>
                            );
                          })}
                          {!sourceLoading && !options.length && (
                            <p className="py-8 text-center text-xs text-zinc-500">没有匹配的赛季</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap gap-3">
                    <AppButton onClick={save} disabled={busy || !form.sources.length}>
                      {busy ? "保存中…" : "保存组合"}
                    </AppButton>
                    <AppButton variant="secondary" onClick={() => setEditing(false)} disabled={busy}>
                      取消
                    </AppButton>
                  </div>
                </section>
              ) : detailLoading ? (
                <p role="status" className={panel}>正在整理四季记录…</p>
              ) : detail ? (
                <>
                  <section className={panel}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-semibold text-white">{detail.title}</h2>
                        <p className="mt-1.5 text-sm text-zinc-400">
                          {detail.animeCount} 部去重作品 · 已评价 {detail.evaluatedCount} 部 · {detail.sources.length} / 8 个阶段
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!detail.finalPoolId && (
                          <AppButton variant="ghost" size="sm" disabled={busy} onClick={() => openEditor(detail)}>
                            编辑来源
                          </AppButton>
                        )}
                        <AppButton variant="quiet" size="sm" disabled={busy} onClick={remove}>
                          删除
                        </AppButton>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0f1115] p-4">
                      <div>
                        <h3 className="text-sm font-semibold text-white">年度总决选</h3>
                        <p className="mt-1 text-xs text-zinc-400">
                          合并各季完结阶段，生成年度对决番组并角逐年度榜。
                        </p>
                      </div>
                      {detail.finalPoolId ? (
                        <Link className={appButtonClasses({ variant: "primary" })} href={`/pools/${detail.finalPoolId}`}>
                          进入年度番组 →
                        </Link>
                      ) : (
                        <AppButton onClick={annualFinal} disabled={busy || detail.animeCount < 2}>
                          {busy ? "准备中…" : "创建年度对决"}
                        </AppButton>
                      )}
                    </div>
                  </section>

                  <DashboardTabs
                    id="annual"
                    label="年度内容"
                    value={tab}
                    onChange={setTab}
                    items={[
                      { value: "review", label: "四季时间轴" },
                      { value: "compare", label: "开播 → 完结变化" }
                    ]}
                  />

                  <section role="tabpanel" id={`annual-panel-${tab}`} aria-labelledby={`annual-tab-${tab}`}>
                    {tab === "review" ? (
                      <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible">
                        {QUARTERS.map((q) => {
                          const sources = detail.sources.filter((s) => s.quarter === q.id);
                          const preferred =
                            sources.find((s) => s.phase === "ENDING" && !s.unavailable) ??
                            sources.find((s) => !s.unavailable);
                          const favorites = [...(preferred?.personal ?? [])]
                            .sort((a, b) => b.score - a.score)
                            .slice(0, 3);
                          return (
                            <article
                              key={q.id}
                              className={`${panel} min-w-[82vw] snap-start sm:min-w-0`}
                            >
                              <div className="flex items-center justify-between">
                                <h3 className="text-base font-semibold text-white">
                                  {q.short}季 · {q.range}
                                </h3>
                                <span className="text-xs text-zinc-500">{sources.length}/2 阶段</span>
                              </div>
                              {!sources.length ? (
                                <p className="mt-4 text-xs text-zinc-500">尚未添加这一季记录。</p>
                              ) : (
                                <div className="mt-3 space-y-2">
                                  {sources.map((source) => (
                                    <div key={source.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#0f1115] px-3 py-2 text-xs">
                                      <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-zinc-300">
                                        {source.phase === "ENDING" ? "完结" : "开播"}
                                      </span>
                                      {source.unavailable ? (
                                        <span className="min-w-0 flex-1 truncate text-zinc-500">来源暂不可访问</span>
                                      ) : (
                                        <Link
                                          className="min-w-0 flex-1 truncate text-zinc-200 hover:underline"
                                          href={`/pools/${source.poolId}/seasons/${source.seasonId}`}
                                        >
                                          {source.title}
                                        </Link>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {preferred && (
                                <div className="mt-4">
                                  <p className="text-xs text-zinc-400">
                                    我的 Top 3 · {preferred.phase === "ENDING" ? "完结" : "开播"}
                                  </p>
                                  {favorites.length ? (
                                    <div className="mt-2 grid grid-cols-3 gap-2">
                                      {favorites.map((item) => (
                                        <div key={item.animeId} className="min-w-0">
                                          <AnimeCover src={item.imageUrl} title={item.title} size="sm" className="aspect-[3/4] h-auto w-full" />
                                          <p className="mt-1 line-clamp-2 text-[11px] leading-tight text-zinc-300">{item.title}</p>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="mt-2 text-xs text-zinc-500">本阶段暂无个人评价。</p>
                                  )}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className={panel}>
                        <div className="mb-4 flex flex-wrap gap-3">
                          <label className="min-w-36 flex-1 text-xs text-zinc-400">
                            季度
                            <select
                              className={`${field} mt-1.5`}
                              value={quarter}
                              onChange={(e) => { setQuarter(Number(e.target.value)); setPage(1); }}
                            >
                              {QUARTERS.map((q) => (
                                <option key={q.id} value={q.id}>{q.short}季 · {q.range}</option>
                              ))}
                            </select>
                          </label>
                          <label className="min-w-36 flex-1 text-xs text-zinc-400">
                            比较范围
                            <select
                              className={`${field} mt-1.5`}
                              value={view}
                              onChange={(e) => { setView(e.target.value as typeof view); setPage(1); }}
                            >
                              <option value="personal">我的变化</option>
                              <option value="community">社区变化</option>
                            </select>
                          </label>
                        </div>

                        {!differences.length ? (
                          <p className="rounded-xl bg-white/[0.04] p-5 text-sm text-zinc-400">
                            需同时关联该季的开播与完结阶段，并有共同评价作品后方可对照。
                          </p>
                        ) : (
                          <>
                            <RankShiftChart items={differences} />
                            <p className="mb-3 text-xs text-zinc-400">共同评价 {differences.length} 部 · 按变化幅度排序</p>
                            <div className="space-y-2">
                              {differences.slice((currentPage - 1) * 8, currentPage * 8).map((item) => (
                                <div key={item.animeId} className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3">
                                  <AnimeCover src={item.imageUrl} title={item.title} size="sm" className="h-14 w-10 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <p className="line-clamp-2 text-sm font-medium text-white">{item.title}</p>
                                    <p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
                                      #{item.beforeRank} → #{item.afterRank}
                                    </p>
                                  </div>
                                  <span
                                    className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                                      item.change > 0 ? "text-amber-300" : item.change < 0 ? "text-zinc-400" : "text-zinc-600"
                                    }`}
                                  >
                                    {item.change > 0 ? `▲ ${item.change}` : item.change < 0 ? `▼ ${-item.change}` : "—"}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <div className="mt-4">
                              <CollectionPager label="对照作品" page={currentPage} pageSize={8} total={differences.length} onChange={setPage} />
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </section>
                </>
              ) : (
                <section className={panel}>
                  <h2 className="text-lg font-semibold text-white">从一个季度开始</h2>
                  <p className="mt-2 text-sm text-zinc-400">新建年度组合，关联各季开播与完结赛季。</p>
                  <AppButton className="mt-4" onClick={() => openEditor()}>
                    选择来源赛季
                  </AppButton>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}
