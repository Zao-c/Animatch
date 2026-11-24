"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { EditorialCandidatePicker } from "@/components/awards/EditorialCandidatePicker";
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
  }, [load]);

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
    setNotice(result === "copied" ? "活动链接已复制，可直接发送给朋友。" : `请复制地址栏链接：${window.location.href}`);
  }

  function jumpToAward(awardId: string, open = true) {
    if (open) setExpandedId(awardId);
    const el = document.getElementById(`award-band-${awardId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const categories = useMemo(
    () => (data ? [...new Set(data.awards.map((a) => a.category))] : []),
    [data]
  );

  if (deleted) {
    return (
      <div className="min-h-screen bg-[#f6f3ec] p-8 text-[#171614]">
        <div className="mx-auto max-w-xl border border-[#171614]/20 bg-[#fffdf9] p-6">
          <h1 className="text-lg font-bold">活动已删除</h1>
          <Link href="/awards" className="mt-4 inline-block bg-[#171614] px-4 py-2 text-xs text-[#f6f3ec]">
            返回年度大赏
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f6f3ec] p-8 text-sm text-[#57534e]">
        <p role="status" className="mx-auto max-w-6xl">正在打开提名册…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#f6f3ec] p-6 text-[#171614]">
        <div className="mx-auto max-w-xl border border-[#171614]/20 bg-[#fffdf9] p-6">
          <h1 className="text-lg font-bold">暂时无法打开活动</h1>
          <p role="alert" className="my-3 text-sm text-[#b93a32]">{error}</p>
          <div className="flex flex-wrap gap-2">
            <Link
              className="bg-[#171614] px-4 py-2 text-xs font-medium text-[#f6f3ec]"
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
    <div className="min-h-screen bg-[#f6f3ec] text-[#171614] selection:bg-[#b93a32] selection:text-white">
      {/* Top Editorial Bar */}
      <header className="border-b border-[#171614]/15 bg-[#f6f3ec]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/awards" className="text-xs font-medium text-[#57534e] hover:text-[#171614]">
              ← 年度大赏
            </Link>
            <span className="h-3.5 w-px bg-[#171614]/15" />
            <span className="font-mono text-xs text-[#b93a32]">
              {data.status === "OPEN" && !canEdit ? "提名已截止" : CEREMONY_STATUS[data.status]}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={share}
              className="border border-[#171614]/20 bg-[#fffdf9] px-3 py-1.5 font-medium text-[#171614] hover:border-[#171614]"
            >
              复制邀请链接
            </button>
            {data.published.length > 0 && (
              <Link
                href={`/ceremonies/${data.id}/live`}
                className="bg-[#b93a32] px-3 py-1.5 font-medium text-white hover:bg-[#992d26]"
              >
                进入决选现场
              </Link>
            )}
            <Link
              href={`/ceremonies/${data.id}/results`}
              className="border border-[#171614]/20 bg-[#fffdf9] px-3 py-1.5 font-medium text-[#171614] hover:border-[#171614]"
            >
              获奖总览
            </Link>
            {data.isOwner && data.published.length > 0 && (
              <Link
                href={`/ceremonies/${data.id}/host`}
                className="border border-[#171614] bg-[#171614] px-3 py-1.5 font-medium text-[#f6f3ec]"
              >
                主持台
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Masthead */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6">
        <div className="border-y-2 border-[#171614] py-5 sm:py-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs tracking-widest text-[#57534e]">
                {data.year} EDITION · {data.ownerName} 发起 · {data.submittedCount} 人已提交
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#171614] sm:text-4xl">
                {data.title}
              </h1>
            </div>
            <div className="text-right font-mono text-xs text-[#57534e]">
              <p>截止 {new Date(data.deadline).toLocaleString("zh-CN")}</p>
              <p className="mt-1">共 {data.awards.length} 个奖项</p>
            </div>
          </div>

          {data.description && (
            <p className="mt-3 max-w-3xl text-xs leading-6 text-[#57534e]">{data.description}</p>
          )}

          {/* Section Switcher */}
          <nav aria-label="活动栏目" className="mt-5 flex flex-wrap gap-2 border-t border-[#171614]/15 pt-4 text-xs">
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
                className={`border px-4 py-2 font-medium transition-colors ${
                  tab === key
                    ? "border-[#171614] bg-[#171614] text-[#f6f3ec]"
                    : "border-[#171614]/20 bg-[#fffdf9] text-[#57534e] hover:border-[#171614] hover:text-[#171614]"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </section>

      {/* Sticky Progress & Category Jump Bar (for "mine" tab) */}
      {tab === "mine" && (
        <div className="sticky top-0 z-30 mt-4 border-y border-[#171614]/15 bg-[#f6f3ec]/95 backdrop-blur-sm">
          <div className="mx-auto w-full max-w-6xl px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-mono font-bold text-[#171614]">
                  进度 {completedCount}/{data.awards.length} ({pct}%)
                </span>
                <span className="text-[#57534e]">
                  已提名 <strong className="text-[#b93a32]">{progress.nominated}</strong> · 跳过 {progress.skipped} · 待填 {progress.remaining}
                </span>
                <span className="hidden text-[#8a847b] sm:inline">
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
                    className="hidden border border-[#171614]/20 bg-[#fffdf9] px-3 py-1.5 text-xs text-[#57534e] hover:border-[#171614] hover:text-[#171614] sm:inline-block"
                  >
                    导出 JSON
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || autoSaving || !canEdit}
                  onClick={() => void save("submit")}
                  className="bg-[#b93a32] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#992d26] disabled:opacity-40"
                >
                  {busy ? "提交中…" : data.mine.submittedAt ? "更新已提交提名" : "确认提交提名"}
                </button>
              </div>
            </div>

            {/* Category Jump Chips */}
            <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5 text-xs">
              {categories.map((cat) => {
                const first = data.awards.find((a) => a.category === cat);
                const theme = getCategoryTheme(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => first && jumpToAward(first.id, true)}
                    className="shrink-0 border border-[#171614]/15 bg-[#fffdf9] px-2.5 py-1 text-[11px] font-medium text-[#171614] transition-colors hover:border-[#171614]"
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
        {error && <p role="alert" className="mb-3 border border-[#b93a32]/40 bg-[#f9e7e5] p-3 text-xs text-[#8f2822]">{error}</p>}
        {notice && <p role="status" className="mb-3 border border-[#2b6352]/40 bg-[#e4f0ec] p-3 text-xs text-[#1f4d3f]">{notice}</p>}
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-2 sm:px-6">
        {tab === "mine" && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
            {/* Vertical Accordion Award Stream */}
            <div className="space-y-3">
              {data.awards.map((award, index) => {
                const entry = entries.find((e) => e.awardId === award.id) ?? { awardId: award.id, skipped: false, candidates: [] };
                const validCount = entry.candidates.filter((c) => c.title.trim()).length;
                const isExpanded = expandedId === award.id;
                const theme = getCategoryTheme(award.category);
                const suggestions = data.suggestions?.find((s) => s.awardId === award.id)?.candidates ?? [];
                const nextAward = data.awards[index + 1];

                return (
                  <article
                    key={award.id}
                    id={`award-band-${award.id}`}
                    className="scroll-mt-32 border border-[#171614]/15 bg-[#fffdf9] transition-colors"
                    style={{ borderLeftWidth: 4, borderLeftColor: theme.accent }}
                  >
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
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-4 p-4 transition-colors hover:bg-[#faf7f0] sm:p-5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono font-bold text-[#8a847b]">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="font-semibold" style={{ color: theme.accent }}>
                            {award.category}
                          </span>
                          {entry.skipped ? (
                            <span className="border border-[#171614]/20 bg-[#ede9df] px-1.5 py-0.5 text-[10px] text-[#57534e]">
                              已跳过
                            </span>
                          ) : validCount > 0 ? (
                            <span className="border border-[#b93a32] px-1.5 py-0.5 text-[10px] font-semibold text-[#b93a32]">
                              已提名 {validCount}/3
                            </span>
                          ) : null}
                        </div>
                        <h2 className="mt-1.5 text-lg font-bold text-[#171614]">{award.title}</h2>
                        <p className="mt-1 text-xs text-[#57534e]">{getAwardNote(award.title)}</p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {!isExpanded && validCount > 0 && (
                          <div className="flex max-w-xs flex-wrap gap-1.5">
                            {entry.candidates
                              .filter((c) => c.title.trim())
                              .map((c, idx) => (
                                <span
                                  key={idx}
                                  className="max-w-[140px] truncate border border-[#171614]/15 bg-[#f6f3ec] px-2 py-1 text-xs font-medium text-[#171614]"
                                >
                                  {c.title}
                                </span>
                              ))}
                          </div>
                        )}
                        <span className="border border-[#171614]/25 bg-[#f6f3ec] px-3 py-1.5 text-xs font-medium text-[#171614]">
                          {isExpanded ? "收起" : validCount > 0 ? "修改" : "选择候选"}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Drawer */}
                    {isExpanded && (
                      <div className="space-y-5 border-t border-[#171614]/12 bg-[#f6f3ec]/70 p-4 sm:p-5">
                        {entry.skipped ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#171614]/15 bg-[#fffdf9] p-4 text-xs text-[#57534e]">
                            <span>你已跳过这个奖项。</span>
                            <button
                              type="button"
                              disabled={!canEdit || busy}
                              onClick={() => updateEntry({ awardId: award.id, skipped: false, candidates: [] })}
                              className="border border-[#171614] bg-[#171614] px-3 py-1.5 font-medium text-[#f6f3ec]"
                            >
                              取消跳过，开始提名
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* Search & One-click Group Suggestions */}
                            <EditorialCandidatePicker
                              ceremonyId={data.id}
                              award={award}
                              assisted={data.nominationMode === "ASSISTED"}
                              initial={suggestions}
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
                              }}
                            />

                            {/* Selected Candidates */}
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-[#171614]">
                                  已选候选（{entry.candidates.length} / 3）
                                </span>
                                {entry.candidates.length < 3 && (
                                  <button
                                    type="button"
                                    disabled={!canEdit || busy}
                                    onClick={() =>
                                      updateEntry({ ...entry, skipped: false, candidates: [...entry.candidates, emptyCandidate()] })
                                    }
                                    className="border border-[#171614]/25 bg-[#fffdf9] px-3 py-1 text-xs font-medium text-[#171614] hover:border-[#171614]"
                                  >
                                    + 手动添加候选
                                  </button>
                                )}
                              </div>

                              {entry.candidates.map((cand, cIdx) => (
                                <div key={`${award.id}-${cIdx}`} className="border border-[#171614]/15 bg-[#fffdf9] p-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono text-xs font-bold text-[#b93a32]">候选 {cIdx + 1}</span>
                                    <button
                                      type="button"
                                      disabled={!canEdit || busy}
                                      onClick={() =>
                                        updateEntry({ ...entry, candidates: entry.candidates.filter((_, i) => i !== cIdx) })
                                      }
                                      className="text-xs text-[#8a847b] hover:text-[#b93a32]"
                                    >
                                      移除
                                    </button>
                                  </div>
                                  <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                                    <input
                                      maxLength={150}
                                      readOnly={!!cand.reference}
                                      disabled={!canEdit || busy}
                                      className="min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#f6f3ec]/50 px-3 py-1.5 text-sm text-[#171614]"
                                      placeholder="候选名称（作品、角色、OP 或人员）"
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
                                      className="min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#f6f3ec]/50 px-3 py-1.5 text-sm text-[#171614]"
                                      placeholder="所属作品（选填）"
                                      value={cand.workTitle}
                                      onChange={(e) =>
                                        updateEntry({
                                          ...entry,
                                          candidates: entry.candidates.map((c, i) => (i === cIdx ? { ...c, workTitle: e.target.value } : c))
                                        })
                                      }
                                    />
                                  </div>
                                  <details className="mt-2 text-xs text-[#57534e]">
                                    <summary className="cursor-pointer py-1 hover:text-[#171614]">
                                      补充推荐理由或片段链接（选填）
                                    </summary>
                                    <div className="mt-2 space-y-2">
                                      <textarea
                                        rows={2}
                                        maxLength={1000}
                                        disabled={!canEdit || busy}
                                        className="w-full rounded-none border border-[#171614]/20 bg-[#f6f3ec]/50 px-3 py-2 text-xs text-[#171614]"
                                        placeholder="简短写一句推荐理由"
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
                                        className="min-h-9 w-full rounded-none border border-[#171614]/20 bg-[#f6f3ec]/50 px-3 py-1.5 text-xs text-[#171614]"
                                        placeholder="相关片段或歌曲链接 https://…"
                                        value={cand.mediaUrl}
                                        onChange={(e) =>
                                          updateEntry({
                                            ...entry,
                                            candidates: entry.candidates.map((c, i) => (i === cIdx ? { ...c, mediaUrl: e.target.value } : c))
                                          })
                                        }
                                      />
                                    </div>
                                  </details>
                                </div>
                              ))}
                            </div>
                          </>
                        )}

                        {/* Bottom Action Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#171614]/12 pt-3 text-xs">
                          <button
                            type="button"
                            disabled={!canEdit || busy}
                            onClick={() => {
                              if (entry.candidates.some((c) => c.title) && !window.confirm("跳过会清空本项候选，继续？")) return;
                              updateEntry({ awardId: award.id, skipped: true, candidates: [] });
                              if (nextAward) jumpToAward(nextAward.id, true);
                              else setExpandedId("");
                            }}
                            className="border border-[#171614]/20 bg-[#fffdf9] px-3 py-1.5 text-[#57534e] hover:border-[#171614] hover:text-[#171614]"
                          >
                            跳过此奖项
                          </button>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedId("")}
                              className="border border-[#171614]/20 bg-[#fffdf9] px-3 py-1.5 text-[#171614]"
                            >
                              收起
                            </button>
                            {nextAward && (
                              <button
                                type="button"
                                onClick={() => jumpToAward(nextAward.id, true)}
                                className="bg-[#171614] px-3.5 py-1.5 font-medium text-[#f6f3ec] hover:bg-[#b93a32]"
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
            <aside className="sticky top-28 hidden max-h-[calc(100dvh-8rem)] overflow-y-auto border border-[#171614]/15 bg-[#fffdf9] p-3.5 lg:block">
              <p className="border-b border-[#171614]/12 pb-2 font-mono text-[11px] font-bold tracking-wider text-[#57534e]">
                INDEX · 快速跳转
              </p>
              <nav aria-label="奖项目录" className="mt-2 space-y-0.5">
                {data.awards.map((a, idx) => {
                  const e = entries.find((item) => item.awardId === a.id);
                  const filled = Boolean(e?.candidates.some((c) => c.title.trim()));
                  const skipped = Boolean(e?.skipped);
                  const active = expandedId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => jumpToAward(a.id, true)}
                      className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs transition-colors ${
                        active ? "bg-[#171614] text-[#f6f3ec]" : "text-[#57534e] hover:bg-[#f6f3ec] hover:text-[#171614]"
                      }`}
                    >
                      <span className="truncate">
                        <span className="mr-1.5 font-mono text-[10px] opacity-60">{String(idx + 1).padStart(2, "0")}</span>
                        {a.title.replace(/^年度/, "")}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          filled ? "bg-[#b93a32]" : skipped ? "bg-[#8a847b]" : "border border-current opacity-40"
                        }`}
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
              <div className="border border-dashed border-[#171614]/25 bg-[#fffdf9] p-10 text-center">
                <h2 className="text-base font-bold text-[#171614]">正式入围名单尚未公布</h2>
                <p className="mt-2 text-xs text-[#57534e]">待征集截止并由组织者确认后，将在此公开发布。</p>
              </div>
            ) : (
              <div className="space-y-4">
                {data.awards.map((award, idx) => {
                  const list = data.published.find((p) => p.awardId === award.id)?.candidates ?? [];
                  const theme = getCategoryTheme(award.category);
                  return (
                    <article
                      key={award.id}
                      className="border border-[#171614]/15 bg-[#fffdf9] p-5"
                      style={{ borderLeftWidth: 4, borderLeftColor: theme.accent }}
                    >
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-[#8a847b]">{String(idx + 1).padStart(2, "0")}</span>
                        <span className="font-semibold" style={{ color: theme.accent }}>{award.category}</span>
                      </div>
                      <h2 className="mt-1 text-lg font-bold text-[#171614]">{award.title}</h2>
                      {list.length ? (
                        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {list.map((c) => (
                            <div key={c.key} className="border border-[#171614]/12 bg-[#f6f3ec] p-3.5">
                              <p className="text-sm font-bold text-[#171614]">{c.title}</p>
                              {c.workTitle && <p className="mt-0.5 text-xs text-[#57534e]">{c.workTitle}</p>}
                              {c.reference && (
                                <a
                                  href={referenceUrl(c.reference)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-2 inline-block text-[11px] text-[#8a847b] hover:text-[#171614] hover:underline"
                                >
                                  Bangumi 资料 ↗
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-[#8a847b]">本项暂未设入围</p>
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
            <aside className="border border-[#171614]/15 bg-[#fffdf9] p-4">
              <p className="mb-2 font-mono text-xs font-bold text-[#57534e]">选择奖项整理</p>
              <div className="max-h-[60dvh] space-y-1 overflow-y-auto">
                {data.awards.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => { setOrganizerAwardId(a.id); setCandidatePage(1); }}
                    className={`flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs ${
                      orgAward.id === a.id ? "bg-[#171614] text-[#f6f3ec]" : "text-[#57534e] hover:bg-[#f6f3ec]"
                    }`}
                  >
                    <span className="truncate">{a.title.replace(/^年度/, "")}</span>
                    <span className="shrink-0 font-mono text-[10px]">
                      {shortlist[a.id]?.length ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="space-y-4 border border-[#171614]/15 bg-[#fffdf9] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#171614]/12 pb-3">
                <div>
                  <p className="text-xs text-[#57534e]">{orgAward.category}</p>
                  <h2 className="text-lg font-bold text-[#171614]">{orgAward.title}</h2>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" onClick={() => exportSummary(false)} className="border border-[#171614]/20 px-3 py-1.5 hover:border-[#171614]">
                    候选汇总 CSV
                  </button>
                  <button type="button" onClick={() => exportSummary(true)} className="border border-[#171614]/20 px-3 py-1.5 hover:border-[#171614]">
                    提名明细 CSV
                  </button>
                  {data.status === "OPEN" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void organize("freeze")}
                      className="bg-[#171614] px-3 py-1.5 font-medium text-[#f6f3ec] hover:bg-[#b93a32]"
                    >
                      结束征集，整理入围
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs text-[#57534e]">
                本项 {orgSummary?.participantCount ?? 0} 人提名，{orgSummary?.skippedCount ?? 0} 人跳过。每项最多勾选 12 位入围。
              </p>

              <div className="space-y-2.5">
                {orgSummary?.candidates.slice((candidatePage - 1) * 8, candidatePage * 8).map((candidate) => (
                  <div key={candidate.key} className="border border-[#171614]/12 bg-[#f6f3ec]/60 p-3.5">
                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[#b93a32]"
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
                      <span className="min-w-0 flex-1">
                        <strong className="text-[#171614]">{candidate.title}</strong>
                        {candidate.workTitle && <span className="ml-2 text-xs text-[#57534e]">{candidate.workTitle}</span>}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-bold text-[#b93a32]">{candidate.count} 票</span>
                    </label>
                    <details className="mt-2 text-xs text-[#57534e]">
                      <summary className="cursor-pointer py-1">查看提名理由与素材</summary>
                      <div className="mt-2 space-y-1.5">
                        {candidate.supporters.map((s, i) => (
                          <div key={i} className="border border-[#171614]/10 bg-[#fffdf9] p-2.5">
                            <p className="font-medium text-[#171614]">{s.name}</p>
                            <p className="mt-1 whitespace-pre-wrap">{s.reason || "未填写理由"}</p>
                            {s.mediaUrl && (
                              <a className="mt-1 inline-block text-[#b93a32] underline" target="_blank" rel="noopener noreferrer" href={s.mediaUrl}>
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
                  <p className="py-8 text-center text-xs text-[#8a847b]">本项暂无正式提交的提名。</p>
                )}
              </div>

              {(orgSummary?.candidates.length ?? 0) > 8 && (
                <div className="flex items-center justify-between text-xs">
                  <button type="button" disabled={candidatePage === 1} onClick={() => setCandidatePage((p) => p - 1)} className="border border-[#171614]/20 px-3 py-1 disabled:opacity-40">
                    上一页
                  </button>
                  <span className="font-mono text-[#57534e]">
                    {candidatePage} / {Math.ceil((orgSummary?.candidates.length ?? 0) / 8)}
                  </span>
                  <button
                    type="button"
                    disabled={candidatePage * 8 >= (orgSummary?.candidates.length ?? 0)}
                    onClick={() => setCandidatePage((p) => p + 1)}
                    className="border border-[#171614]/20 px-3 py-1 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}

              {data.status === "FROZEN" && (
                <div className="space-y-3 border-t border-[#171614]/15 pt-4">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <button type="button" disabled={busy} onClick={() => void organize("save")} className="border border-[#171614]/25 px-4 py-2 font-medium">
                      保存入围草案
                    </button>
                    <button type="button" disabled={busy} onClick={() => void organize("publish")} className="bg-[#b93a32] px-4 py-2 font-semibold text-white">
                      公布本届入围名单
                    </button>
                  </div>
                  <details className="text-xs text-[#57534e]">
                    <summary className="cursor-pointer py-1">合并重复候选</summary>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <select className="border border-[#171614]/20 bg-[#f6f3ec] p-2 text-[#171614]" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)}>
                        <option value="">来源候选</option>
                        {orgSummary?.candidates.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                      <select className="border border-[#171614]/20 bg-[#f6f3ec] p-2 text-[#171614]" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)}>
                        <option value="">合并到</option>
                        {orgSummary?.candidates.filter((c) => c.key !== mergeFrom).map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={busy || !mergeFrom || !mergeTo || shortlistDirty}
                      onClick={() => void merge()}
                      className="mt-2 bg-[#171614] px-3 py-1.5 text-[#f6f3ec] disabled:opacity-40"
                    >
                      确认合并
                    </button>
                  </details>
                </div>
              )}

              <details className="border-t border-[#171614]/12 pt-3 text-xs text-[#57534e]">
                <summary className="cursor-pointer py-1">成员管理与删除活动</summary>
                <div className="mt-3 space-y-4">
                  <AwardMembers id={data.id} />
                  <div className="border border-[#b93a32]/30 bg-[#f9e7e5]/50 p-3">
                    <p className="font-semibold text-[#8f2822]">永久删除活动</p>
                    <input
                      className="mt-2 w-full border border-[#b93a32]/30 bg-[#fffdf9] px-3 py-1.5 text-xs text-[#171614]"
                      placeholder={`输入「${data.title}」确认删除`}
                      value={deleteTitle}
                      onChange={(e) => setDeleteTitle(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={busy || deleteTitle !== data.title}
                      onClick={() => void removeCeremony()}
                      className="mt-2 bg-[#b93a32] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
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
