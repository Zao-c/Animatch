"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimeCover } from "@/components/AnimeCover";
import {
  ballotProgress,
  CEREMONY_STATUS,
  csvCell,
  nomineeKey,
  referenceUrl,
  type NominationEntry,
  type Nominee,
  type Shortlist
} from "@/lib/award-nominations";
import { getAwardNote, getCategoryTheme } from "@/lib/award-editorial";
import type { getCeremony } from "@/lib/award-service";
import { featureRequest } from "@/lib/feature-api";
import { copyTextWithFallback } from "@/lib/browser-copy";
import { EditorialCandidatePicker, type MyRankedAnime } from "@/components/awards/EditorialCandidatePicker";
import { AwardMembers } from "@/components/AwardMembers";

type Detail = Awaited<ReturnType<typeof getCeremony>>;

const emptyCandidate = (): Nominee => ({ title: "", workTitle: "", reason: "", mediaUrl: "" });

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function CeremonyPage({ params }: { params: { id: string } }) {
  const api = `/api/ceremonies/${encodeURIComponent(params.id)}`;
  const [data, setData] = useState<Detail | null>(null);
  const [myAnime, setMyAnime] = useState<MyRankedAnime[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [entries, setEntries] = useState<NominationEntry[]>([]);
  const [dirty, setDirty] = useState(false);
  const [shortlist, setShortlist] = useState<Shortlist>({});
  const [shortlistDirty, setShortlistDirty] = useState(false);
  const [tab, setTab] = useState<"mine" | "published" | "organizer">("mine");
  const [expandedId, setExpandedId] = useState<string>("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [organizerAwardId, setOrganizerAwardId] = useState<string>("");
  const [clock, setClock] = useState(Date.now());
  const [candidatePage, setCandidatePage] = useState(1);
  const [deleteTitle, setDeleteTitle] = useState("");
  const [deleted, setDeleted] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);
  const [mergeFrom, setMergeFrom] = useState("");
  const [mergeTo, setMergeTo] = useState("");

  const editVersion = useRef(0);
  const saving = useRef(false);
  const saveRef = useRef<(action: "save" | "submit", auto?: boolean) => Promise<void>>();

  const load = useCallback(async (reset = false) => {
    const next = await featureRequest<Detail>(api);
    setData(next);
    setOrganizerAwardId((id) => id || next.awards[0]?.id || "");
    if (reset) {
      editVersion.current++;
      setAutoPaused(false);
      setEntries(next.mine.draft);
      setDirty(false);
      setShortlist(next.organizer?.shortlist ?? {});
      setShortlistDirty(false);
    }
    return next;
  }, [api]);

  useEffect(() => {
    load(true).catch((e) => setError(e.message)).finally(() => setLoading(false));
    featureRequest<MyRankedAnime[]>(`${api}/my-anime`).then(setMyAnime).catch(() => {});
  }, [api, load]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!dirty && !shortlistDirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty, shortlistDirty]);

  useEffect(() => {
    if (!dirty || busy || autoSaving || autoPaused || !data?.canEdit || deleted) return;
    const timer = setTimeout(() => {
      void saveRef.current?.("save", true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [entries, dirty, busy, autoSaving, autoPaused, data?.canEdit, deleted]);

  function updateEntry(entry: NominationEntry) {
    editVersion.current++;
    setEntries((old) => [...old.filter((item) => item.awardId !== entry.awardId), entry]);
    setDirty(true);
    setNotice("");
  }

  async function save(action: "save" | "submit", auto = false) {
    if (!data || saving.current) return;
    const version = editVersion.current;
    const cleaned = entries.map((entry) => ({
      ...entry,
      candidates: entry.candidates.filter((c) => [c.title, c.workTitle, c.reason, c.mediaUrl].some((v) => v.trim()))
    }));
    const progress = ballotProgress(cleaned, data.awards);
    if (
      action === "submit" &&
      !window.confirm(`确认提交整份提名？当前已提名 ${progress.nominated} 项、跳过 ${progress.skipped} 项、待填 ${progress.remaining} 项。截止前可随时修改重交。`)
    ) {
      return;
    }
    saving.current = true;
    if (auto) setAutoSaving(true);
    else setBusy(true);
    setError("");
    if (!auto) setNotice("");
    try {
      const saved = await featureRequest<{ revision: number; savedAt: string; submittedAt: string | null }>(`${api}/ballot`, {
        method: "PUT",
        body: JSON.stringify({ action, revision: data.mine.revision, entries: cleaned })
      });
      if (editVersion.current === version) {
        setEntries(cleaned);
        setDirty(false);
      }
      setAutoPaused(false);
      setData(
        (old) =>
          old && {
            ...old,
            submittedCount: old.submittedCount + (action === "submit" && !old.mine.submittedAt ? 1 : 0),
            mine: {
              ...old.mine,
              ...saved,
              draft: cleaned,
              submitted: action === "submit" ? cleaned : old.mine.submitted
            }
          }
      );
      if (!auto) setNotice(action === "submit" ? "提名已正式提交。" : "草稿已保存。");
    } catch (e) {
      setAutoPaused(true);
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      saving.current = false;
      setBusy(false);
      setAutoSaving(false);
    }
  }
  saveRef.current = save;

  async function organize(action: "freeze" | "save" | "publish") {
    if (!data) return;
    if (action === "freeze" && !window.confirm("结束征集后所有人都不能再修改提名，只汇总已正式提交的版本。确定？")) return;
    const unselected = data.awards.filter((a) => !shortlist[a.id]?.length).length;
    if (action === "publish" && !window.confirm(`公布入围名单？${unselected} 个奖项暂未设入围。公布后名单固定。`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await featureRequest<{ revision: number }>(
        action === "freeze" ? api : `${api}/shortlist`,
        {
          method: action === "freeze" ? "PATCH" : "PUT",
          body: JSON.stringify({ revision: data.revision, shortlist, publish: action === "publish" })
        }
      );
      setData((old) => old && { ...old, revision: saved.revision, status: action === "freeze" ? "FROZEN" : action === "publish" ? "PUBLISHED" : old.status });
      setShortlistDirty(false);
      await load(false);
      setNotice(action === "freeze" ? "征集已结束。" : action === "publish" ? "入围名单已公布。" : "入围草案已保存。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  async function merge() {
    if (!data || !mergeFrom || !mergeTo || mergeFrom === mergeTo || !window.confirm("将来源候选合并到目标？")) return;
    setBusy(true);
    setError("");
    try {
      await featureRequest(`${api}/merge`, {
        method: "POST",
        body: JSON.stringify({ awardId: organizerAwardId, from: mergeFrom, to: mergeTo, revision: data.revision })
      });
      setMergeFrom("");
      setMergeTo("");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "合并失败");
    } finally {
      setBusy(false);
    }
  }

  async function removeCeremony() {
    if (!data || deleteTitle !== data.title || !window.confirm(`永久删除「${data.title}」？此操作不可恢复。`)) return;
    setBusy(true);
    setError("");
    try {
      await featureRequest(api, { method: "DELETE", body: JSON.stringify({ revision: data.revision, title: deleteTitle }) });
      setDirty(false);
      setShortlistDirty(false);
      setDeleted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBusy(false);
    }
  }

  function exportSummary(detail = false) {
    if (!data?.organizer) return;
    const rows: (string | number)[][] = [
      detail
        ? ["奖项", "候选", "所属作品", "提名者", "理由", "素材链接"]
        : ["奖项", "候选", "所属作品", "提名人数", "是否入围", "Bangumi 资料"]
    ];
    for (const summary of data.organizer.summaries) {
      for (const candidate of summary.candidates) {
        const title = data.awards.find((a) => a.id === summary.awardId)?.title ?? "";
        if (detail) {
          for (const supporter of candidate.supporters) {
            rows.push([title, candidate.title, candidate.workTitle, supporter.name, supporter.reason, supporter.mediaUrl]);
          }
        } else {
          rows.push([
            title,
            candidate.title,
            candidate.workTitle,
            candidate.count,
            shortlist[summary.awardId]?.includes(candidate.key) ? "是" : "否",
            candidate.reference ? referenceUrl(candidate.reference) : ""
          ]);
        }
      }
    }
    download(
      `年度提名-${detail ? "明细" : "候选汇总"}-${data.year}.csv`,
      "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
      "text/csv;charset=utf-8"
    );
  }

  async function share() {
    const result = await copyTextWithFallback(window.location.href);
    setNotice(result === "copied" ? "活动链接已复制，可直接发给朋友。" : `请复制地址栏链接：${window.location.href}`);
  }

  function jumpToAward(awardId: string, open = true) {
    if (open) setExpandedId(awardId);
    const el = document.getElementById(`award-band-${awardId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const categories = useMemo(
    () => (data ? [...new Set(data.awards.map((a) => a.category))] : []),
    [data]
  );

  if (deleted) {
    return (
      <div className="min-h-screen bg-[#0c0d10] p-8 text-zinc-100">
        <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#14161b] p-6">
          <h1 className="text-xl font-bold">活动已删除</h1>
          <Link href="/awards" className="mt-4 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950">
            返回年度大赏
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0c0d10] p-8 text-sm text-zinc-400">
        <p role="status" className="mx-auto max-w-6xl">正在打开提名册…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#0c0d10] p-6 text-zinc-100">
        <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#14161b] p-6">
          <h1 className="text-xl font-bold">暂时无法打开活动</h1>
          <p role="alert" className="my-3 text-sm text-rose-300">{error}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950"
              href={`/login?next=${encodeURIComponent(`/ceremonies/${params.id}`)}`}
            >
              登录后参与
            </Link>
            <AwardMembers id={params.id} onJoined={() => void load(true)} />
          </div>
        </div>
      </div>
    );
  }

  const progress = ballotProgress(
    entries.map((e) => ({ ...e, candidates: e.candidates.filter((c) => c.title.trim()) })),
    data.awards
  );
  const canEdit = data.status === "OPEN" && new Date(data.deadline).getTime() > clock;
  const pendingSubmission = data.mine.submittedAt && (dirty || JSON.stringify(data.mine.draft) !== JSON.stringify(data.mine.submitted));
  const completedCount = progress.nominated + progress.skipped;
  const pct = data.awards.length ? Math.round((completedCount / data.awards.length) * 100) : 0;
  const orgAward = data.awards.find((a) => a.id === organizerAwardId) ?? data.awards[0];
  const orgSummary = data.organizer?.summaries.find((s) => s.awardId === orgAward.id);

  return (
    <div className="min-h-screen bg-[#0c0d10] text-zinc-100">
      {/* Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#0c0d10]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/awards" className="text-sm text-zinc-400 hover:text-white">
              ← 年度大赏
            </Link>
            <span className="h-3.5 w-px bg-white/15" />
            <span className="rounded-md border border-rose-400/30 bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-200">
              {data.status === "OPEN" && !canEdit ? "提名已截止" : CEREMONY_STATUS[data.status]}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={share}
              className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/30 hover:text-white"
            >
              复制邀请链接
            </button>
            {data.published.length > 0 && (
              <Link
                href={`/ceremonies/${data.id}/live`}
                className="rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
              >
                进入决选现场
              </Link>
            )}
            <Link
              href={`/ceremonies/${data.id}/results`}
              className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/30"
            >
              获奖总览
            </Link>
            {data.isOwner && data.published.length > 0 && (
              <Link
                href={`/ceremonies/${data.id}/host`}
                className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950"
              >
                主持台
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Header */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6">
        <div
          className="rounded-3xl border border-white/10 p-6 sm:p-8"
          style={{
            background: "linear-gradient(135deg, rgba(136, 19, 55, 0.30) 0%, rgba(30, 58, 138, 0.18) 50%, rgba(20, 22, 27, 0.96) 100%)"
          }}
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs tracking-wider text-rose-300">
                {data.year} EDITION · {data.ownerName} 发起 · {data.submittedCount} 人已提交
              </p>
              <h1 className="awards-display-font mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {data.title}
              </h1>
            </div>
            <div className="text-right font-mono text-xs text-zinc-400">
              <p>截止 {new Date(data.deadline).toLocaleString("zh-CN")}</p>
              <p className="mt-1">共 {data.awards.length} 个奖项</p>
            </div>
          </div>

          {data.description && (
            <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-300">{data.description}</p>
          )}

          {/* Section Switcher */}
          <nav aria-label="活动栏目" className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4 text-sm">
            {(
              [
                ["mine", "我的提名"],
                ["published", "入围名单"],
                ...(data.isOwner ? [["organizer", "整理提名"]] : [])
              ] as [typeof tab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-xl border px-4 py-2 font-medium transition-colors ${
                  tab === key
                    ? "border-white bg-white text-zinc-950"
                    : "border-white/15 bg-white/[0.04] text-zinc-300 hover:border-white/30 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </section>

      {/* Sticky Progress & Category Jump Bar */}
      {tab === "mine" && (
        <div className="sticky top-0 z-30 mt-5 border-y border-white/[0.08] bg-[#0c0d10]/95 backdrop-blur-md">
          <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-mono font-bold text-white">
                  {completedCount}/{data.awards.length} ({pct}%)
                </span>
                <span className="text-xs text-zinc-400 sm:text-sm">
                  已提名 <strong className="text-rose-300">{progress.nominated}</strong> · 跳过 {progress.skipped} · 待填 {progress.remaining}
                </span>
                <span className="hidden text-xs text-zinc-500 sm:inline">
                  {autoSaving ? "自动保存中…" : autoPaused ? "自动保存暂停" : data.mine.submittedAt ? (pendingSubmission ? "有新修改未提交" : "已正式提交") : "草稿自动保存"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {data.mine.submitted && (
                  <button
                    type="button"
                    onClick={() =>
                      download(
                        `我的年度提名-${data.year}.json`,
                        JSON.stringify({ event: data.title, submittedAt: data.mine.submittedAt, awards: data.awards, entries: data.mine.submitted }, null, 2),
                        "application/json"
                      )
                    }
                    className="hidden rounded-xl border border-white/15 px-3 py-2 text-xs text-zinc-300 hover:border-white/30 hover:text-white sm:inline-block"
                  >
                    导出 JSON
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || autoSaving || !canEdit}
                  onClick={() => void save("submit")}
                  className="rounded-xl bg-rose-500 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-400 disabled:opacity-40"
                >
                  {busy ? "提交中…" : data.mine.submittedAt ? "更新已提交提名" : "确认提交提名"}
                </button>
              </div>
            </div>

            {/* Category Jump Chips */}
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-0.5">
              {categories.map((cat) => {
                const first = data.awards.find((a) => a.category === cat);
                const theme = getCategoryTheme(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => first && jumpToAward(first.id, true)}
                    className="shrink-0 rounded-lg border border-white/10 bg-[#14161b] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/30 hover:text-white"
                    style={{ borderLeftWidth: 3, borderLeftColor: theme.accent }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Alerts */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
        {error && <p role="alert" className="mb-3 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3.5 text-sm text-rose-200">{error}</p>}
        {notice && <p role="status" className="mb-3 rounded-xl border border-emerald-400/35 bg-emerald-500/15 p-3.5 text-sm text-emerald-200">{notice}</p>}
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-2 sm:px-6">
        {tab === "mine" && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_240px]">
            {/* Vertical Accordion Award Stream */}
            <div className="space-y-4">
              {data.awards.map((award, index) => {
                const entry = entries.find((e) => e.awardId === award.id) ?? { awardId: award.id, skipped: false, candidates: [] };
                const validCandidates = entry.candidates.filter((c) => c.title.trim());
                const validCount = validCandidates.length;
                const isExpanded = expandedId === award.id;
                const theme = getCategoryTheme(award.category);
                const suggestions = data.suggestions?.find((s) => s.awardId === award.id)?.candidates ?? [];
                const nextAward = data.awards[index + 1];
                const heroCover = validCandidates.find((c) => c.coverUrl)?.coverUrl;

                return (
                  <article
                    key={award.id}
                    id={`award-band-${award.id}`}
                    className="relative scroll-mt-36 overflow-hidden rounded-2xl border transition-colors"
                    style={{
                      background: theme.gradient,
                      borderColor: isExpanded || validCount > 0 ? theme.border : "rgba(255,255,255,0.09)"
                    }}
                  >
                    {/* Ambient Blurred Poster Glow when nominated */}
                    {heroCover && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-20 blur-2xl"
                        style={{
                          backgroundImage: `url(${heroCover})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center"
                        }}
                      />
                    )}

                    {/* Collapsed / Header Band */}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? "" : award.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedId(isExpanded ? "" : award.id);
                        }
                      }}
                      className="relative z-10 flex cursor-pointer flex-wrap items-center justify-between gap-4 p-5 transition-colors hover:bg-white/[0.03] sm:p-6"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-mono font-bold text-zinc-400">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="font-semibold" style={{ color: theme.accent }}>
                            {award.category}
                          </span>
                          {entry.skipped ? (
                            <span className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-xs text-zinc-400">
                              已跳过
                            </span>
                          ) : validCount > 0 ? (
                            <span
                              className="rounded-md px-2 py-0.5 text-xs font-semibold"
                              style={{ backgroundColor: theme.softBg, color: theme.accent, border: `1px solid ${theme.border}` }}
                            >
                              已提名 {validCount}/3
                            </span>
                          ) : null}
                        </div>
                        <h2 className="awards-display-font mt-2 text-xl font-bold text-white sm:text-2xl">
                          {award.title}
                        </h2>
                        <p className="mt-1.5 text-sm text-zinc-300">{getAwardNote(award.title)}</p>
                      </div>

                      {/* Right Preview Posters + Action Button */}
                      <div className="flex shrink-0 items-center gap-3">
                        {!isExpanded && validCount > 0 && (
                          <div className="flex items-center gap-2">
                            {validCandidates.map((c, idx) => (
                              <div key={idx} className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#0c0d10]/80 p-1.5 pr-3">
                                <AnimeCover src={c.coverUrl} title={c.title} size="sm" className="h-12 w-9 shrink-0 rounded-md" />
                                <span className="hidden max-w-[110px] truncate text-xs font-medium text-white sm:inline">
                                  {c.title}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        <span className="rounded-xl border border-white/20 bg-white/[0.08] px-4 py-2 text-sm font-medium text-white">
                          {isExpanded ? "收起" : validCount > 0 ? "修改" : "选择候选"}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Drawer */}
                    {isExpanded && (
                      <div className="relative z-10 space-y-6 border-t border-white/10 bg-[#0c0d10]/85 p-5 sm:p-6">
                        {entry.skipped ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#14161b] p-4 text-sm text-zinc-300">
                            <span>你已跳过这个奖项。</span>
                            <button
                              type="button"
                              disabled={!canEdit || busy}
                              onClick={() => updateEntry({ awardId: award.id, skipped: false, candidates: [] })}
                              className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950"
                            >
                              取消跳过，开始提名
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* Poster-first Picker */}
                            <EditorialCandidatePicker
                              ceremonyId={data.id}
                              award={award}
                              assisted={data.nominationMode === "ASSISTED"}
                              initial={suggestions}
                              myAnime={myAnime}
                              selected={entry.candidates}
                              accentColor={theme.accent}
                              disabled={
                                !canEdit ||
                                busy ||
                                (entry.candidates.length >= 3 &&
                                  !entry.candidates.some((c) => ![c.title, c.workTitle, c.reason, c.mediaUrl].some((v) => v.trim())))
                              }
                              onChoose={(candidate) => {
                                if (entry.candidates.some((c) => nomineeKey(c) === nomineeKey(candidate))) return;
                                const emptyIdx = entry.candidates.findIndex(
                                  (c) => ![c.title, c.workTitle, c.reason, c.mediaUrl].some((v) => v.trim())
                                );
                                const next =
                                  emptyIdx >= 0
                                    ? entry.candidates.map((c, i) => (i === emptyIdx ? candidate : c))
                                    : [...entry.candidates, candidate];
                                if (next.length > 3) return;
                                updateEntry({ ...entry, skipped: false, candidates: next });
                                // If scene/music placeholder title ends with " · ", open inline edit for convenience
                                if (candidate.title.endsWith(" · ")) {
                                  setEditingKey(`${award.id}:${next.length - 1}`);
                                }
                              }}
                            />

                            {/* Selected Candidates Showcase (Poster Cards, not raw inputs!) */}
                            <div className="space-y-3 border-t border-white/10 pt-5">
                              <div className="flex items-center justify-between text-sm">
                                <span className="font-semibold text-white">
                                  我已提名（{entry.candidates.length} / 3）
                                </span>
                                {entry.candidates.length < 3 && (
                                  <button
                                    type="button"
                                    disabled={!canEdit || busy}
                                    onClick={() => {
                                      const nextList = [...entry.candidates, emptyCandidate()];
                                      updateEntry({ ...entry, skipped: false, candidates: nextList });
                                      setEditingKey(`${award.id}:${nextList.length - 1}`);
                                    }}
                                    className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/30 hover:text-white"
                                  >
                                    + 手动填写候选
                                  </button>
                                )}
                              </div>

                              {entry.candidates.length > 0 && (
                                <div className="grid gap-3 sm:grid-cols-3">
                                  {entry.candidates.map((cand, cIdx) => {
                                    const cardKey = `${award.id}:${cIdx}`;
                                    const isEditingCard = editingKey === cardKey || !cand.title.trim();
                                    return (
                                      <div
                                        key={cardKey}
                                        className="overflow-hidden rounded-2xl border border-white/15 bg-[#14161b]"
                                      >
                                        {!isEditingCard ? (
                                          <div className="flex flex-col">
                                            <div className="relative aspect-[3/4] w-full bg-[#0f1115]">
                                              {cand.coverUrl ? (
                                                <AnimeCover src={cand.coverUrl} title={cand.title} size="md" className="h-full w-full rounded-none border-0" />
                                              ) : (
                                                <div
                                                  className="flex h-full w-full flex-col justify-between p-4"
                                                  style={{ background: theme.gradient }}
                                                >
                                                  <span className="font-mono text-xs" style={{ color: theme.accent }}>
                                                    #{cIdx + 1} · {award.category}
                                                  </span>
                                                  <p className="awards-display-font line-clamp-4 text-lg font-bold text-white">
                                                    {cand.title}
                                                  </p>
                                                  <span className="text-xs text-zinc-400">{cand.workTitle || award.title}</span>
                                                </div>
                                              )}
                                              <span className="absolute left-2 top-2 z-20 rounded-md bg-black/75 px-2 py-0.5 font-mono text-xs font-bold text-white">
                                                #{cIdx + 1}
                                              </span>
                                            </div>
                                            <div className="p-3.5">
                                              <p className="line-clamp-2 text-sm font-bold text-white">{cand.title}</p>
                                              {cand.workTitle && <p className="mt-0.5 truncate text-xs text-zinc-400">{cand.workTitle}</p>}
                                              {cand.reason && <p className="mt-2 line-clamp-2 text-xs text-zinc-300">“{cand.reason}”</p>}
                                              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 text-xs">
                                                <button
                                                  type="button"
                                                  disabled={!canEdit || busy}
                                                  onClick={() => setEditingKey(cardKey)}
                                                  className="text-zinc-300 hover:text-white"
                                                >
                                                  编辑 / 写理由
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={!canEdit || busy}
                                                  onClick={() =>
                                                    updateEntry({ ...entry, candidates: entry.candidates.filter((_, i) => i !== cIdx) })
                                                  }
                                                  className="text-zinc-500 hover:text-rose-300"
                                                >
                                                  移除
                                                </button>
                                              </div>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="space-y-3 p-4">
                                            <div className="flex items-center justify-between text-xs">
                                              <span className="font-mono font-bold" style={{ color: theme.accent }}>编辑候选 {cIdx + 1}</span>
                                              <div className="flex gap-2">
                                                {cand.title.trim() && (
                                                  <button type="button" onClick={() => setEditingKey(null)} className="text-white">完成</button>
                                                )}
                                                <button
                                                  type="button"
                                                  disabled={!canEdit || busy}
                                                  onClick={() => {
                                                    setEditingKey(null);
                                                    updateEntry({ ...entry, candidates: entry.candidates.filter((_, i) => i !== cIdx) });
                                                  }}
                                                  className="text-rose-300"
                                                >
                                                  移除
                                                </button>
                                              </div>
                                            </div>
                                            <input
                                              maxLength={150}
                                              readOnly={!!cand.reference}
                                              disabled={!canEdit || busy}
                                              className="anime-field"
                                              placeholder="候选名称（作品、角色、单集或曲名）"
                                              value={cand.title}
                                              onChange={(e) =>
                                                updateEntry({
                                                  ...entry,
                                                  candidates: entry.candidates.map((c, i) => (i === cIdx ? { ...c, title: e.target.value } : c))
                                                })
                                              }
                                            />
                                            <input
                                              maxLength={150}
                                              disabled={!canEdit || busy}
                                              className="anime-field"
                                              placeholder="所属作品（选填）"
                                              value={cand.workTitle}
                                              onChange={(e) =>
                                                updateEntry({
                                                  ...entry,
                                                  candidates: entry.candidates.map((c, i) => (i === cIdx ? { ...c, workTitle: e.target.value } : c))
                                                })
                                              }
                                            />
                                            <textarea
                                              rows={2}
                                              maxLength={1000}
                                              disabled={!canEdit || busy}
                                              className="anime-field"
                                              placeholder="推荐理由（选填）"
                                              value={cand.reason}
                                              onChange={(e) =>
                                                updateEntry({
                                                  ...entry,
                                                  candidates: entry.candidates.map((c, i) => (i === cIdx ? { ...c, reason: e.target.value } : c))
                                                })
                                              }
                                            />
                                            <input
                                              type="url"
                                              maxLength={1000}
                                              disabled={!canEdit || busy}
                                              className="anime-field"
                                              placeholder="片段或歌曲链接 https://…（选填）"
                                              value={cand.mediaUrl}
                                              onChange={(e) =>
                                                updateEntry({
                                                  ...entry,
                                                  candidates: entry.candidates.map((c, i) => (i === cIdx ? { ...c, mediaUrl: e.target.value } : c))
                                                })
                                              }
                                            />
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </>
                        )}

                        {/* Bottom Action Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-sm">
                          <button
                            type="button"
                            disabled={!canEdit || busy}
                            onClick={() => {
                              if (entry.candidates.some((c) => c.title) && !window.confirm("跳过会清空本项候选，继续？")) return;
                              updateEntry({ awardId: award.id, skipped: true, candidates: [] });
                              if (nextAward) jumpToAward(nextAward.id, true);
                              else setExpandedId("");
                            }}
                            className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-300 hover:border-white/30 hover:text-white"
                          >
                            跳过此奖项
                          </button>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedId("")}
                              className="rounded-xl border border-white/15 px-4 py-2 text-xs text-zinc-300 hover:text-white"
                            >
                              收起
                            </button>
                            {nextAward && (
                              <button
                                type="button"
                                onClick={() => jumpToAward(nextAward.id, true)}
                                className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-rose-100"
                              >
                                下一项 ↓
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Right Sticky Quick-Jump Index (Desktop) */}
            <aside className="sticky top-32 hidden max-h-[calc(100dvh-9rem)] overflow-y-auto rounded-2xl border border-white/10 bg-[#14161b] p-4 lg:block">
              <p className="border-b border-white/10 pb-2.5 font-mono text-xs font-semibold tracking-wider text-zinc-400">
                快速跳转
              </p>
              <nav aria-label="奖项目录" className="mt-2 space-y-1">
                {data.awards.map((a, idx) => {
                  const e = entries.find((item) => item.awardId === a.id);
                  const filled = Boolean(e?.candidates.some((c) => c.title.trim()));
                  const skipped = Boolean(e?.skipped);
                  const active = expandedId === a.id;
                  const theme = getCategoryTheme(a.category);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => jumpToAward(a.id, true)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                        active ? "bg-white font-semibold text-zinc-950" : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <span className="truncate">
                        <span className="mr-1.5 font-mono opacity-60">{String(idx + 1).padStart(2, "0")}</span>
                        {a.title.replace(/^年度/, "")}
                      </span>
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: filled ? theme.accent : skipped ? "#71717a" : "transparent",
                          border: filled || skipped ? "none" : "1px solid rgba(255,255,255,0.28)"
                        }}
                      />
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Published Shortlist Tab */}
        {tab === "published" && (
          <section className="space-y-4">
            {!data.published.length ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#14161b] p-10 text-center">
                <h2 className="awards-display-font text-lg font-bold text-white">正式入围名单尚未公布</h2>
                <p className="mt-2 text-sm text-zinc-400">待征集截止并由组织者确认后，将在此公开发布。</p>
              </div>
            ) : (
              <div className="space-y-4">
                {data.awards.map((award, idx) => {
                  const list = data.published.find((p) => p.awardId === award.id)?.candidates ?? [];
                  const theme = getCategoryTheme(award.category);
                  return (
                    <article
                      key={award.id}
                      className="rounded-2xl border border-white/10 p-6"
                      style={{ background: theme.gradient, borderColor: theme.border }}
                    >
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-zinc-400">{String(idx + 1).padStart(2, "0")}</span>
                        <span className="font-semibold" style={{ color: theme.accent }}>{award.category}</span>
                      </div>
                      <h2 className="awards-display-font mt-1.5 text-xl font-bold text-white">{award.title}</h2>
                      {list.length ? (
                        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          {list.map((c) => (
                            <div key={c.key} className="rounded-xl border border-white/10 bg-[#0c0d10]/80 p-3.5">
                              <p className="text-sm font-bold text-white">{c.title}</p>
                              {c.workTitle && <p className="mt-1 text-xs text-zinc-400">{c.workTitle}</p>}
                              {c.reference && (
                                <a
                                  href={referenceUrl(c.reference)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-2 inline-block text-xs text-zinc-400 hover:text-white hover:underline"
                                >
                                  Bangumi 资料 ↗
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-zinc-500">本项暂未设入围</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Organizer Tab */}
        {tab === "organizer" && data.organizer && (
          <section className="grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
            <aside className="rounded-2xl border border-white/10 bg-[#14161b] p-4">
              <p className="mb-2.5 text-xs font-semibold text-zinc-400">选择奖项整理</p>
              <div className="max-h-[60dvh] space-y-1 overflow-y-auto">
                {data.awards.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => { setOrganizerAwardId(a.id); setCandidatePage(1); }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                      orgAward.id === a.id ? "bg-white font-semibold text-zinc-950" : "text-zinc-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="truncate">{a.title.replace(/^年度/, "")}</span>
                    <span className="shrink-0 font-mono">{shortlist[a.id]?.length ?? 0}</span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="space-y-4 rounded-2xl border border-white/10 bg-[#14161b] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <p className="text-xs text-zinc-400">{orgAward.category}</p>
                  <h2 className="awards-display-font text-xl font-bold text-white">{orgAward.title}</h2>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" onClick={() => exportSummary(false)} className="rounded-lg border border-white/15 px-3 py-1.5 text-zinc-200 hover:border-white/30">
                    候选汇总 CSV
                  </button>
                  <button type="button" onClick={() => exportSummary(true)} className="rounded-lg border border-white/15 px-3 py-1.5 text-zinc-200 hover:border-white/30">
                    提名明细 CSV
                  </button>
                  {data.status === "OPEN" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void organize("freeze")}
                      className="rounded-lg bg-white px-3.5 py-1.5 font-semibold text-zinc-950 hover:bg-rose-100"
                    >
                      结束征集，整理入围
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-zinc-400">
                本项 {orgSummary?.participantCount ?? 0} 人提名，{orgSummary?.skippedCount ?? 0} 人跳过。每项最多勾选 12 位入围。
              </p>

              <div className="space-y-2.5">
                {orgSummary?.candidates.slice((candidatePage - 1) * 8, candidatePage * 8).map((candidate) => (
                  <div key={candidate.key} className="rounded-xl border border-white/10 bg-[#0c0d10]/70 p-3.5">
                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-rose-400"
                        disabled={busy || data.status !== "FROZEN"}
                        checked={shortlist[orgAward.id]?.includes(candidate.key) ?? false}
                        onChange={(e) => {
                          const current = shortlist[orgAward.id] ?? [];
                          if (e.target.checked && current.length >= 12) {
                            setError("每项最多入围 12 位候选");
                            return;
                          }
                          setShortlist((old) => ({
                            ...old,
                            [orgAward.id]: e.target.checked ? [...current, candidate.key] : current.filter((k) => k !== candidate.key)
                          }));
                          setShortlistDirty(true);
                        }}
                      />
                      <AnimeCover src={candidate.coverUrl} title={candidate.title} size="sm" className="h-12 w-9 shrink-0 rounded-md" />
                      <span className="min-w-0 flex-1">
                        <strong className="text-white">{candidate.title}</strong>
                        {candidate.workTitle && <span className="ml-2 text-xs text-zinc-400">{candidate.workTitle}</span>}
                      </span>
                      <span className="shrink-0 font-mono text-sm font-bold text-rose-300">{candidate.count} 票</span>
                    </label>
                    <details className="mt-2 text-xs text-zinc-400">
                      <summary className="cursor-pointer py-1">查看提名理由与素材</summary>
                      <div className="mt-2 space-y-1.5">
                        {candidate.supporters.map((s, i) => (
                          <div key={i} className="rounded-lg bg-white/[0.04] p-2.5">
                            <p className="font-medium text-zinc-200">{s.name}</p>
                            <p className="mt-1 whitespace-pre-wrap text-zinc-300">{s.reason || "未填写理由"}</p>
                            {s.mediaUrl && (
                              <a className="mt-1 inline-block text-rose-300 underline" target="_blank" rel="noopener noreferrer" href={s.mediaUrl}>
                                打开素材链接 ↗
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                ))}
                {!orgSummary?.candidates.length && (
                  <p className="py-8 text-center text-sm text-zinc-500">本项暂无正式提交的提名。</p>
                )}
              </div>

              {(orgSummary?.candidates.length ?? 0) > 8 && (
                <div className="flex items-center justify-between text-xs">
                  <button type="button" disabled={candidatePage === 1} onClick={() => setCandidatePage((p) => p - 1)} className="rounded-lg border border-white/15 px-3 py-1.5 disabled:opacity-40">
                    上一页
                  </button>
                  <span className="font-mono text-zinc-400">
                    {candidatePage} / {Math.ceil((orgSummary?.candidates.length ?? 0) / 8)}
                  </span>
                  <button
                    type="button"
                    disabled={candidatePage * 8 >= (orgSummary?.candidates.length ?? 0)}
                    onClick={() => setCandidatePage((p) => p + 1)}
                    className="rounded-lg border border-white/15 px-3 py-1.5 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}

              {data.status === "FROZEN" && (
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex flex-wrap gap-2 text-sm">
                    <button type="button" disabled={busy} onClick={() => void organize("save")} className="rounded-xl border border-white/20 px-4 py-2 font-medium text-zinc-200">
                      保存入围草案
                    </button>
                    <button type="button" disabled={busy} onClick={() => void organize("publish")} className="rounded-xl bg-rose-500 px-4 py-2 font-semibold text-white">
                      公布本届入围名单
                    </button>
                  </div>
                  <details className="text-xs text-zinc-400">
                    <summary className="cursor-pointer py-1">合并重复候选</summary>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <select className="anime-field" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)}>
                        <option value="">来源候选</option>
                        {orgSummary?.candidates.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                      <select className="anime-field" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)}>
                        <option value="">合并到</option>
                        {orgSummary?.candidates.filter((c) => c.key !== mergeFrom).map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={busy || !mergeFrom || !mergeTo || shortlistDirty}
                      onClick={() => void merge()}
                      className="mt-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 disabled:opacity-40"
                    >
                      确认合并
                    </button>
                  </details>
                </div>
              )}

              <details className="border-t border-white/10 pt-3 text-xs text-zinc-400">
                <summary className="cursor-pointer py-1">成员管理与删除活动</summary>
                <div className="mt-3 space-y-4">
                  <AwardMembers id={data.id} />
                  <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3.5">
                    <p className="font-semibold text-rose-200">永久删除活动</p>
                    <input
                      className="anime-field mt-2"
                      placeholder={`输入「${data.title}」确认删除`}
                      value={deleteTitle}
                      onChange={(e) => setDeleteTitle(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={busy || deleteTitle !== data.title}
                      onClick={() => void removeCeremony()}
                      className="mt-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      确认永久删除
                    </button>
                  </div>
                </div>
              </details>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
