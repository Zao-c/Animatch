"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppCard } from "@/components/ui/AppCard";
import { AppBadge } from "@/components/ui/AppBadge";
import { AppButton } from "@/components/ui/AppButton";
import { songRequest, SongApiError } from "@/lib/anisong/client";
import { nextSongPair, rankSongs, songSnapshot } from "@/lib/anisong/engine";
import { cancelSongAudioPreload, preloadSongAudioPair } from "@/lib/anisong/preload-playback";
import { exportSongPng } from "@/lib/anisong/export";
import { KIND_LABELS, SONG_KINDS, MAX_TRACKS, type SongBoardView, type SongDecision, type SongTrack } from "@/lib/anisong/types";
import { SongEditDrawer } from "./SongEditDrawer";
import { SongForm } from "./SongForm";
import { SongBatchImport } from "./SongBatchImport";
import { SongNeteaseSearch } from "./SongNeteaseSearch";
import { SongItunesSearch } from "./SongItunesSearch";
import { SongTemplatePublisher, type TemplatePublishResult } from "./SongTemplatePublisher";
import { SongBulkTools } from "./SongBulkTools";
import { SongPlayer } from "./SongPlayer";
import { SongCover } from "./SongCover";
import { SongMatchPanel } from "./SongMatchPanel";
import { SongTierPanel } from "./SongTierPanel";
import { MatchHeading } from "@/components/MatchPresentation";
import { SongPlaybackPreferences } from "./SongPlaybackPreferences";
import { SongVisibilityActions, type SongVisibility } from "./SongVisibilityActions";
import { SongCommunityRanking } from "./SongCommunityRanking";
import { SongVersionUpdateNotice } from "./SongVersionUpdateNotice";
import { registerUnsavedChangesGuard } from "@/lib/unsaved-changes-guard";
import { createClientMutationId } from "@/lib/client-id";

type Tab = "library" | "match" | "tier";
// Keep buffered media while the same recording remains in a subsequent round.
const playbackKey = (track: SongTrack) => JSON.stringify([track.id, track.source, track.itunes, track.clipStart, track.clipLength]);
interface WorkspaceProps {
  boardId: string;
  view?: Tab;
  initialLibraryTab?: "wall" | "community" | "range" | "settings";
}

export function SongWorkspace(props: WorkspaceProps) {
  return <BoardWorkspace key={props.boardId} {...props} />;
}

function BoardWorkspace({ boardId, view = "library", initialLibraryTab = "wall" }: WorkspaceProps) {
  const router = useRouter();
  const [board, setBoard] = useState<SongBoardView | null>(null);
  const [busy, setBusy] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<"none" | "manual" | "batch" | "itunes" | "netease">("none");
  const [bulkEditing, setBulkEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const latestBoard = useRef<SongBoardView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [login, setLogin] = useState(false);
  const [notice, setNotice] = useState("");
  const [taskDirty, setTaskDirty] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SongTrack | "new" | null>(null);
  const [itunesTarget, setItunesTarget] = useState<string | null>(null);
  const [libraryPage, setLibraryPage] = useState(0);
  const [libraryTab, setLibraryTab] = useState<"wall" | "community" | "range" | "settings">(initialLibraryTab);
  const [publicInfo, setPublicInfo] = useState<SongVisibility | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [year, setYear] = useState("");
  const [quarter, setQuarter] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [renaming, setRenaming] = useState(false);
  const lock = useRef(false);
  const endpoint = `/api/anisong/boards/${boardId}`;
  function navigate(next: Tab) {
    if (lock.current || importing || next === view) return;
    if ((editing || batchOpen || bulkEditing || addMode !== "none" || itunesTarget || renaming) &&
        !window.confirm("当前歌曲编辑、导入或设置尚未完成，确定离开吗？")) return;
    cancelSongAudioPreload();
    window.dispatchEvent(new CustomEvent("anisong:play", { detail: null }));
    router.push(next === "library" ? "/anisong/" + boardId : "/anisong/" + boardId + "/" + next);
  }
  function jumpToLibraryTab(next: "range" | "settings") {
    if (renaming && !window.confirm("放弃尚未保存的曲单名称？")) return;
    setLibraryTab(next);
    window.requestAnimationFrame(() => document.getElementById("song-library-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function switchLibraryTab(next: "wall" | "community" | "range" | "settings"): boolean {
    if (renaming && next !== libraryTab) {
      if (!window.confirm("放弃尚未保存的曲单名称？")) return false;
      setRenaming(false);
    }
    setLibraryTab(next);
    return true;
  }
  function clearTask() {
    setEditing(null); setDetailId(null); setItunesTarget(null); setBatchOpen(false); setAddMode("none"); setAddOpen(false); setTaskDirty(false);
  }
  function canChangeTask() {
    return !lock.current && !importing && (!taskDirty || window.confirm("切换添加方式会放弃尚未保存的输入或待导入文件，确定吗？"));
  }
  function closeTask() { if (canChangeTask()) clearTask(); }
  function chooseAddMode(next: "none" | "manual" | "batch" | "itunes" | "netease") {
    if (!canChangeTask() || conflict) return;
    clearTask(); setEditing(next === "manual" ? "new" : null); setBatchOpen(next === "batch"); setAddMode(next); setAddOpen(true);
  }
  function toggleAdd() { if (canChangeTask()) { clearTask(); setAddOpen(true); } }
  const pendingRead = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (lock.current) return;
    pendingRead.current?.abort();
    const request = new AbortController();
    pendingRead.current = request;
    setLoading(true);
    try {
      const value = await songRequest<SongBoardView>(endpoint, { signal: request.signal });
      if (request.signal.aborted) return;
      latestBoard.current = value;
      setBoard(value);
      setConflict(false);
      setError("");
      setLogin(false);
    } catch (e) {
      if (request.signal.aborted) return;
      setError(e instanceof Error ? e.message : "加载失败");
      setLogin(e instanceof SongApiError && e.status === 401);
    } finally {
      if (!request.signal.aborted) {
        pendingRead.current = null;
        setLoading(false);
      }
    }
  }, [endpoint]);

  useEffect(() => {
    void reload();
    return () => pendingRead.current?.abort();
  }, [reload]);
  useEffect(() => { setShareUrl(board?.shareToken ? `${window.location.origin}/anisong/share/${board.shareToken}` : ""); }, [board?.shareToken]);
  useEffect(() => () => cancelSongAudioPreload(), []);
  useEffect(() => {
    if (!taskDirty && !bulkEditing && !renaming && !busy && !importing) return;
    return registerUnsavedChangesGuard(window, busy || importing ? "操作尚未完成，确定离开吗？" : "有未保存的修改，确定离开吗？");
  }, [taskDirty, bulkEditing, renaming, busy, importing]);
  function editTrack(next: SongTrack | "new" | null) {
    if (!canChangeTask()) return;
    clearTask(); setEditing(next);
  }

  // A batch may submit several files before React has rendered the new revision.
  function save(route: "template", input: Record<string, unknown>): Promise<TemplatePublishResult | null>;
  function save(route: "board" | "itunes", input: Record<string, unknown>, form?: FormData): Promise<SongBoardView | null>;
  async function save(
    route: "board" | "template" | "itunes",
    input: Record<string, unknown>,
    form?: FormData
  ): Promise<SongBoardView | TemplatePublishResult | null> {
    const current = latestBoard.current;
    if (!current || lock.current || pendingRead.current || conflict || login) return null;
    if (importing && !form?.get("importKey")) return null;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      cancelSongAudioPreload();
      window.dispatchEvent(new CustomEvent("anisong:play", { detail: null }));
      if (form) form.set("revision", String(current.revision));
      const url = route === "board" ? endpoint : endpoint + "/" + route;
      const value = await songRequest<SongBoardView | TemplatePublishResult>(form ? endpoint + "/tracks" : url, form
        ? { method: "POST", body: form }
        : {
            method: route === "board" ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...input, revision: current.revision })
          });
      const next = "board" in value ? value.board : value;
      latestBoard.current = next;
      setBoard(next);
      setNotice(route === "template" ? "公共曲单已发布" : route === "itunes" ? "iTunes 匹配已保存" : "已保存");
      return value;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
      // An ambiguous result must block even callbacks captured by an older render.
      if (!(cause instanceof SongApiError) || cause.status === 409 || cause.status >= 500) {
        latestBoard.current = null;
        setConflict(true);
      }
      if (cause instanceof SongApiError && cause.status === 401) setLogin(true);
      return null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function mutate(input: Record<string, unknown>, form?: FormData) {
    return Boolean(await save("board", input, form));
  }

  // For participants the checkboxes represent the current personal match range,
  // not a destructive bulk-selection scratchpad.
  useEffect(() => {
    if (board?.templateId) setSelectedIds(board.document.candidateIds ?? board.document.tracks.map(track => track.id));
  }, [board?.id, board?.revision, board?.templateId, board?.document.candidateIds, board?.document.tracks]);
  useEffect(() => {
    if (board?.templateId && libraryTab === "settings") setLibraryTab("range");
  }, [board?.templateId, libraryTab]);
  const ranking = useMemo(() => board ? rankSongs(board.document) : null, [board]);
  const snapshot = useMemo(() => view === "tier" && board && ranking
    ? songSnapshot(board.title, board.document, ranking) : null, [view, board, ranking]);
  const pair = useMemo(() => view === "match" && board && ranking
    ? nextSongPair(board.document, undefined, ranking) : null, [view, board, ranking]);
  useEffect(() => {
    if (pair) preloadSongAudioPair([pair.left, pair.right]);
  }, [pair]);
  const visibleTracks = useMemo(() => board?.document.tracks.filter(t =>
    (!kind || t.kind === kind) && (!year || String(t.year) === year) && (!quarter || String(t.quarter) === quarter) &&
    (!search.trim() || [t.title, t.artist, t.anime, ...t.tags].some(s => s.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())))
  ) ?? [], [board, search, kind, year, quarter]);
  useEffect(() => { setLibraryPage(0); }, [search, kind, year, quarter]);
  const libraryPages = Math.max(1, Math.ceil(visibleTracks.length / 12));
  const currentLibraryPage = Math.min(libraryPage, libraryPages - 1);
  const pageTracks = visibleTracks.slice(currentLibraryPage * 12, (currentLibraryPage + 1) * 12);
  const visibleMatchCount = useMemo(() => {
    const hidden = new Set(ranking?.scores.filter(score => score.isHidden).map(score => score.animeId));
    return visibleTracks.filter(track => !hidden.has(track.id)).length;
  }, [ranking, visibleTracks]);

  const vote = (result: SongDecision) => {
    if (!pair || latestBoard.current !== board) return;
    void mutate({
      action: "vote", eventId: createClientMutationId("song-vote"),
      leftId: pair.left.id, rightId: pair.right.id, result
    });
  };
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (view !== "match" || !pair || busy || conflict || loading || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const target = e.target as HTMLElement;
      if (!(target instanceof Element) || target.closest("input, textarea, select, button, a, summary, [role=dialog], [contenteditable]:not([contenteditable=false])")) return;
      const result = ({ ArrowLeft: "LEFT_WIN", ArrowRight: "RIGHT_WIN", ArrowUp: "DRAW", ArrowDown: "SKIP", "1": "LEFT_WIN", "2": "RIGHT_WIN", "3": "DRAW", "4": "SKIP" } as Record<string, SongDecision>)[e.key];
      if (result) { e.preventDefault(); vote(result); }
    }
    window.addEventListener("keydown", keyboard); return () => window.removeEventListener("keydown", keyboard);
  });
  async function exportPng() {
    if (!snapshot || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { const result = await exportSongPng(snapshot); setNotice(result.missingCovers ? `已导出；${result.missingCovers} 张封面未能载入，可上传本地封面后重试。` : result.pages > 1 ? `榜单已分为 ${result.pages} 张 PNG 导出，请允许浏览器下载多个文件。` : "带封面的榜单已导出"); } catch (e) { setError(e instanceof Error ? e.message : "导出失败"); } finally { lock.current = false; setBusy(false); }
  }
  async function removeBoard() {
    if (!board || lock.current) return;
    const message = board.templateId
      ? `退出「${board.title}」？只删除你自己的对决进度和 Tier List，不会修改或删除发布者的原曲单。`
      : `永久删除「${board.title}」及上传音频、对决记录？公开链接将失效。`;
    if (!window.confirm(message)) return;
    lock.current = true; setBusy(true);
    try {
      await songRequest(endpoint, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: board.revision }) });
      lock.current = false;
      window.location.assign("/anisong/mine");
    } catch (e) { setError(e instanceof Error ? e.message : "删除失败"); setConflict(true); lock.current = false; setBusy(false); }
  }
  const taskActive = Boolean(addOpen || editing || itunesTarget || detailId);
  const disabled = busy || importing || conflict || loading || login;
  if (!board) return <div className="mx-auto max-w-4xl space-y-5"><Link href="/anisong" className="text-zinc-200">← 音乐曲单</Link>{loading ? <p role="status">正在加载曲单…</p> : <div role="alert"><p>{error}</p>{login ? <Link href={`/login?next=${encodeURIComponent(`/anisong/${boardId}`)}`} className="text-zinc-200 underline">去登录</Link> : <AppButton onClick={() => void reload()}>重试</AppButton>}</div>}</div>;
  return <div className={view === "match" ? "mx-auto w-full max-w-[90rem]" : "mx-auto w-full max-w-[90rem] space-y-4"}>
    {view === "match" ? <MatchHeading mode="music" title={board.title} backHref={"/anisong/" + boardId} description="试听歌曲后选择你更喜欢的一首。跳过不计分。"
      context={<span className="text-slate-400">{ranking?.active.length} 首 · {ranking?.progress.effectiveComparisons} 次比较</span>}
      tools={<>
        <Link href={"/anisong/" + boardId + "/tier"} className="inline-flex min-h-9 items-center rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10">查看 Tier</Link>
        <Link href={"/anisong/" + boardId + "?tab=range"} className="inline-flex min-h-9 items-center rounded-xl border border-indigo-300/30 px-3 text-xs font-semibold text-indigo-100 hover:bg-white/5">本轮对决范围</Link>
        <AppButton variant="quiet" size="sm" disabled={disabled || !board.document.events.length} onClick={() => void mutate({ action: "undo" })}>撤回上次选择</AppButton>
        <details><summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-semibold text-slate-300">对决设置</summary><div className="absolute right-0 top-full z-30 mt-1 max-h-[65dvh] w-80 max-w-full overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#0c0d10] p-3 shadow-xl"><SongPlaybackPreferences /><p className="mt-3 text-xs leading-6 text-slate-400">Q / E 试听或暂停左右歌曲，切换试听会自动暂停另一首。← / → 选择，↑ 平局，↓ 跳过；也支持 1 / 2 / 3 / 4。</p></div></details>
      </>}
    ><p className="mt-1.5 min-h-5 text-xs text-slate-500">{board.document.matchMode === "quick" ? "快速分档 · 可随时查看初稿" : ranking?.progress.stageLabel} · 有效 {ranking?.progress.effectiveComparisons} 场</p></MatchHeading> : view === "tier" ? <header><div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full border border-amber-200/30 bg-amber-200/10 px-2.5 py-1 text-xs font-semibold text-amber-100">我的 Tier List</span><span role="status" className="text-xs text-slate-400">{busy ? "正在处理…" : conflict ? "请重新载入确认进度" : notice || "进度已保存"}</span></div><h1 className="mt-3 break-words text-3xl font-black tracking-tight text-white sm:text-4xl">{board.title}</h1></header> : <header className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,540px)]">
      <div className="min-w-0">
        <Link href="/anisong" className="mb-4 inline-flex text-xs text-slate-400 hover:text-white">← 音乐曲单</Link>
        <div className="flex flex-wrap gap-2"><AppBadge tone="status">{board.templateId ? "我的参与记录" : publicInfo?.isPublic ? "我创建的 · 公开" : "我创建的"}</AppBadge><AppBadge>{board.document.tracks.length} 首歌曲</AppBadge></div>
        <h1 className="mt-3 break-words text-3xl font-black tracking-tight text-white sm:text-4xl">{board.title}</h1>
        <p className="mt-3 text-xs text-slate-400">{ranking?.progress.effectiveComparisons} 次有效对决<span className="mx-2">·</span><span role="status">{busy ? "正在保存…" : conflict ? "请重新载入" : notice || "进度已保存"}</span></p>
        {board.templateId && <Link href={`/anisong/templates/${board.templateId}`} className="mt-3 inline-flex text-xs text-zinc-200">查看原公共曲单 →</Link>}
      </div>
      <AppCard variant="focus" className="p-3">
        <section aria-label="开始音乐对决" className="rounded-xl border border-white/15 bg-[#14161b] p-3">
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-zinc-200">个人音乐对决</h2><span className="text-xs text-slate-400">{ranking?.active.length ?? 0} 首参赛</span></div>
          <AppButton variant="primary" size="lg" className="w-full" disabled={disabled || (ranking?.active.length ?? 0) < 2} onClick={() => navigate("match")}>{board.document.events.length ? "继续音乐对决" : "开始音乐对决"}</AppButton>
          {ranking && ranking.active.length >= 128 && board.document.matchMode !== "quick" && <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">大曲单可先快速分档，不会清空你的已有投票。</span>
            <AppButton variant="quiet" size="sm" disabled={disabled} onClick={async () => {
              if (await mutate({ action: "matchMode", mode: "quick" })) navigate("match");
            }}>开启快速分档</AppButton>
          </div>}
        </section>
        <div className="mt-3 grid grid-cols-2 gap-3"><AppButton variant="secondary" disabled={disabled} onClick={() => navigate("tier")}>查看 / 调整 Tier List</AppButton><AppButton variant="secondary" disabled={disabled} onClick={() => jumpToLibraryTab("range")}>选择参赛范围</AppButton></div>
        {!board.templateId && <div className="mt-3 border-t border-white/10 pt-3">
          <SongVisibilityActions boardId={boardId} disabled={disabled} value={publicInfo} onChange={setPublicInfo} showToggle={false} />
          <AppButton className="mt-2 w-full" variant="quiet" size="sm" onClick={() => jumpToLibraryTab("settings")}>曲单设置</AppButton>
        </div>}
      </AppCard>
    </header>}

    {error && !taskActive && !bulkEditing && <div role="alert" className="space-y-3 rounded-xl border border-amber-300/30 bg-amber-300/5 p-4 text-sm text-amber-100"><p>{error}</p>{conflict && <><p>当前操作未确认。重新载入已保存进度后即可继续。</p><AppButton size="sm" onClick={() => void reload()} disabled={busy || loading}>重新载入</AppButton></>}{login && <Link href={`/login?next=${encodeURIComponent(`/anisong/${boardId}`)}`} className="underline">重新登录</Link>}</div>}
    {view === "library" && board.templateId && <SongVersionUpdateNotice board={board} disabled={disabled} onApplied={(next)=>{latestBoard.current=next;setBoard(next);setNotice("已同步公开曲单，历史对决保留");}} />}
    {view === "library" && <section aria-label={board.templateId ? "个人歌曲谱与参赛范围" : "曲单歌曲管理"} className="space-y-5">
      <nav id="song-library-tabs" role="tablist" aria-label="曲单导航" className="scroll-mt-24 flex min-w-0 gap-1 overflow-x-auto rounded-2xl border border-anime-border bg-anime-panel p-1.5">
        {([ ["wall", "歌曲谱"], ["community", "社区榜"], ["range", "参赛范围"], ...(!board.templateId ? [["settings", "管理"] as const] : []) ] as const).map(([id, label]) => <button key={id} type="button" role="tab" id={`song-library-tab-${id}`} data-song-library-tab={id} aria-controls="song-library-panel" aria-selected={libraryTab === id} tabIndex={libraryTab === id ? 0 : -1} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const tabs = Array.from(event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
          const index = tabs.indexOf(event.currentTarget);
          const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
          const target = tabs[nextIndex];
          const nextTab = target?.dataset.songLibraryTab as "wall" | "community" | "range" | "settings" | undefined;
          if (nextTab && switchLibraryTab(nextTab)) target.focus();
        }} onClick={() => { void switchLibraryTab(id); }} className={"min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-4 text-sm font-semibold transition " + (libraryTab === id ? "border-white/25 bg-white/[0.1] text-white" : "border-transparent text-slate-400 hover:bg-white/5 hover:text-white")}>{label}{id === "wall" ? ` ${board.document.tracks.length}` : ""}</button>)}
      </nav>
      {(addOpen || editing || itunesTarget || detailId) && <SongEditDrawer title={editing ? editing === "new" ? "添加歌曲" : "编辑歌曲" : itunesTarget ? "匹配 iTunes" : detailId ? "歌曲详情" : addMode === "netease" ? "网易云搜索" : addMode === "itunes" ? "iTunes 搜索" : addMode === "batch" ? "批量导入" : "添加歌曲"} busy={busy || importing} dirty={taskDirty} onDirtyChange={setTaskDirty} onClose={clearTask}>
        <div className="space-y-4 p-4">
          {error && <div role="alert" className="rounded-xl border border-amber-300/30 p-3 text-sm text-amber-100"><p>{error}</p>{conflict && <AppButton disabled={busy} onClick={() => void reload()}>重新载入最新版本</AppButton>}</div>}
        {addOpen && <div id="song-add-methods" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([["manual", "手动 / 上传"], ["itunes", "iTunes 搜索"], ["netease", "网易云搜索"], ["batch", "批量导入"]] as const).map(([id, label]) =>
            <button key={id} type="button" disabled={disabled || board.document.tracks.length >= MAX_TRACKS} aria-pressed={addMode === id}
              onClick={() => chooseAddMode(addMode === id ? "none" : id)}
              className={"min-h-11 rounded-xl border px-2 py-3 text-xs font-semibold transition hover:border-white/30 disabled:opacity-40 " + (addMode === id ? "border-zinc-200/70 bg-white/[0.1] text-white" : "border-white/10 bg-[#14161b] text-slate-200")}>{label}</button>)}
        </div>}
      {itunesTarget && board.document.tracks.find(t => t.id === itunesTarget) && <SongItunesSearch key={itunesTarget} track={board.document.tracks.find(t => t.id === itunesTarget)} disabled={disabled} onClose={closeTask} onSaved={clearTask} onSelect={async song => Boolean(await save("itunes", { trackId: itunesTarget, itunesId: song.reference.id, country: song.reference.country }))} onRemove={async () => Boolean(await save("itunes", { trackId: itunesTarget, remove: true }))} />}
      {addOpen && addMode === "netease" && <SongNeteaseSearch initialOpen tracks={board.document.tracks} disabled={disabled} onSave={data => mutate({}, data)} />}
      {addOpen && addMode === "itunes" && <SongItunesSearch initialOpen disabled={disabled} onSelect={async (song, data) => { data.set("itunesId", song.reference.id); data.set("itunesCountry", song.reference.country); data.set("title", song.reference.title); data.set("artist", song.reference.artist); data.set("clipStart", "0"); data.set("clipLength", "30"); return mutate({}, data); }} />}
      {addOpen && batchOpen && <SongBatchImport tracks={board.document.tracks} disabled={busy || conflict || loading || login} onRunning={setImporting} onPendingChange={setTaskDirty} onSave={data => mutate({}, data)} onCancel={hasPending => { if (!hasPending || window.confirm("收起导入面板？已保存歌曲会保留，待导入文件需重新选择。")) { clearTask(); } }} />}
      {editing && <SongForm boardId={boardId} key={editing === "new" ? "new" : editing.id} track={editing === "new" ? undefined : editing} busy={disabled} onCancel={closeTask} onSave={async data => { const saved = await mutate({}, data); if (saved) { clearTask(); } return saved; }} />}

          {detailId && (() => { const track = board.document.tracks.find(t => t.id === detailId); if (!track) return <p>歌曲已移除</p>; const score = ranking?.scores.find(s => s.animeId === track.id); return <section className="space-y-4"><SongCover src={track.coverUrl} title={track.title} className="w-28" /><h3 className="break-words text-xl font-bold">{track.title}</h3><p>{track.artist || "歌手未填写"}</p><dl className="space-y-2 text-sm text-slate-400"><div>所属动画：{track.anime || "未填写"}</div><div>年份 / 季度：{track.year ?? "未填写"} / {track.quarter ?? "未填写"}</div><div>标签：{track.tags.join("、") || "无"}</div><div>比较次数：{score?.compareCount ?? 0}</div><div>参赛状态：{score?.isHidden ? "未听过" : board.document.candidateIds && !board.document.candidateIds.includes(track.id) ? "未参赛" : "参赛中"}</div></dl><div className="flex flex-wrap gap-2">{!board.templateId && <><AppButton onClick={() => editTrack(track)}>编辑歌曲</AppButton><AppButton onClick={() => { if (canChangeTask()) { clearTask(); setItunesTarget(track.id); } }}>匹配 iTunes</AppButton>{score?.isHidden && <AppButton onClick={() => void mutate({ action: "restore", trackId: track.id })}>恢复参赛</AppButton>}<AppButton variant="danger" disabled={busy} onClick={() => { if (window.confirm(`永久移除「${track.title}」及相关对决记录？`)) void mutate({ action: "remove", trackId: track.id }).then(saved => { if (saved) clearTask(); }); }}>移除歌曲</AppButton></>}{board.templateId && score?.isHidden && <AppButton onClick={() => void mutate({ action: "restore", trackId: track.id })}>恢复参赛</AppButton>}</div></section>; })()}
        </div>
      </SongEditDrawer>}
      {(libraryTab === "wall" || libraryTab === "range") && <AppCard role="tabpanel" id="song-library-panel" aria-labelledby={`song-library-tab-${libraryTab}`} className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="sr-only">{libraryTab === "wall" ? "歌曲谱" : "参赛范围"}</h2>
        {!board.templateId && <AppButton variant="primary" size="sm" aria-expanded={addOpen} aria-controls="song-add-methods" disabled={disabled} onClick={toggleAdd}>＋ 添加歌曲</AppButton>}</div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
        <input aria-label="搜索歌曲或风格" placeholder="搜索当前歌曲…" className="anime-field col-span-2 sm:col-span-1" disabled={bulkEditing || busy || importing} value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="歌曲类型" className="anime-field" disabled={bulkEditing || busy || importing} value={kind} onChange={e => setKind(e.target.value)}><option value="">全部类型</option>{SONG_KINDS.map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}</select>
        <details className="relative"><summary className="flex min-h-11 cursor-pointer items-center rounded-xl border border-anime-border px-3 text-xs text-slate-300">筛选{year || quarter ? " · 已选" : ""}</summary><div className="absolute right-0 z-20 mt-2 w-52 space-y-2 rounded-xl border border-white/15 bg-[#0c0d10] p-3 shadow-xl">
        <select aria-label="年份" className="anime-field" disabled={bulkEditing || busy || importing} value={year} onChange={e => setYear(e.target.value)}><option value="">全部年份</option>{[...new Set([...board.document.tracks.map(t => t.year).filter((v): v is number => v !== null), ...(year ? [Number(year)] : [])])].sort((a, b) => b - a).map(y => <option key={y}>{y}</option>)}</select>
        <select aria-label="季度" className="anime-field" disabled={bulkEditing || busy || importing} value={quarter} onChange={e => setQuarter(e.target.value)}><option value="">全部季度</option>{["冬季", "春季", "夏季", "秋季"].map((s, i) => <option key={s} value={i + 1}>{s}</option>)}</select>
        </div></details>
      </div>
      {(search || kind || year || quarter) && <div className="flex items-center gap-3 text-xs text-slate-400"><span>{visibleTracks.length} 首结果</span><AppButton size="sm" variant="quiet" disabled={disabled || bulkEditing} onClick={() => { setSearch(""); setKind(""); setYear(""); setQuarter(""); }}>清除筛选</AppButton></div>}
      {libraryTab === "range" && <>
      <p className="text-xs text-slate-400">参赛 {board.document.candidateIds?.length ?? board.document.tracks.length} 首 · 未听过 {ranking?.hidden.length ?? 0} 首</p>
      {!board.templateId && (board.document.tracks.length > 0 || bulkEditing) && <SongBulkTools tracks={board.document.tracks} visible={visibleTracks} selectedIds={selectedIds} hiddenIds={ranking?.scores.filter(score => score.isHidden).map(score => score.animeId) ?? []} candidateIds={board.document.candidateIds} disabled={disabled || Boolean(editing) || batchOpen || addMode !== "none"} open={bulkEditing} onOpen={next => { if (next) { if (!canChangeTask()) return; clearTask(); } setBulkEditing(next); }} onSelection={setSelectedIds}
        onSave={(trackIds, patch) => mutate({ action: "bulkEdit", trackIds, patch })}
        onCandidates={async (trackIds, mode) => { const saved = await mutate(mode === "only" ? { action: "candidates", trackIds } : { action: "candidateSelection", trackIds, mode }); if (saved && mode === "only") navigate("match"); return saved; }} />}
      {board.templateId && <div className="flex flex-wrap items-center gap-2">
        <AppButton variant="ghost" size="sm" disabled={disabled || !visibleTracks.length} onClick={() => setSelectedIds(ids => [...new Set([...ids, ...visibleTracks.map(track => track.id)])])}>选择筛选结果</AppButton>
        <AppButton variant="quiet" size="sm" disabled={disabled || !selectedIds.length} onClick={() => setSelectedIds([])}>清除勾选</AppButton>
        <AppButton variant="secondary" size="sm" disabled={disabled || selectedIds.length < 2} onClick={async () => { if (await mutate({ action: "candidates", trackIds: selectedIds })) navigate("match"); }}>仅用已勾选 {selectedIds.length} 首开始</AppButton>
      </div>}
      <div className="flex flex-wrap items-center gap-3"><AppButton variant="secondary" size="sm" disabled={disabled || Boolean(editing) || batchOpen || bulkEditing || addMode !== "none" || visibleMatchCount < 2} onClick={async () => { if (await mutate({ action: "candidates", trackIds: visibleTracks.map(t => t.id) })) navigate("match"); }}>用筛选的 {visibleTracks.length} 首开始对决</AppButton>{board.document.candidateIds !== null && <AppButton variant="ghost" size="sm" disabled={disabled || bulkEditing} onClick={() => void mutate({ action: "candidates", trackIds: null })}>恢复全曲单参赛</AppButton>}</div>
      {board.templateId && <div className="border-t border-white/10 pt-3">
        <AppButton variant="quiet" size="sm" disabled={disabled} onClick={() => void removeBoard()}>退出参与（仅删除我的进度）</AppButton>
      </div>}
      </>}
      {visibleTracks.length === 0 ? <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center"><p className="text-lg font-semibold">{board.document.tracks.length ? "没有符合筛选的歌曲" : "把舍不得跳过的歌放进来"}</p><p className="mt-1 text-xs text-slate-400">{board.document.tracks.length ? "试试其他季度、类型或关键词。" : "添加至少两首歌曲，就能开始第一场对决。"}</p></div> : <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {pageTracks.map(track => {
          const score = ranking?.scores.find(s => s.animeId === track.id);
          const excluded = board.document.candidateIds !== null && !board.document.candidateIds.includes(track.id);
          return <article key={playbackKey(track)} className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#14161b]">
            <div className="relative"><SongCover src={track.coverUrl} title={track.title} className="w-full !rounded-none !border-0" />{libraryTab === "range" && <label className="absolute left-2 top-2 flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-[#0c0d10]/90 px-2 text-xs text-slate-300"><input type="checkbox" aria-label={`选择歌曲：${track.title}`} checked={selectedIds.includes(track.id)} disabled={disabled || bulkEditing || Boolean(editing) || batchOpen} className="h-4 w-4 accent-zinc-200" onChange={e => setSelectedIds(previous => e.target.checked ? [...new Set([...previous, track.id])] : previous.filter(id => id !== track.id))} /><span className="sr-only">选择歌曲</span></label>}<span className="absolute right-2 top-2 rounded-md bg-[#0c0d10]/90 px-2 py-1 text-xs text-zinc-200">{KIND_LABELS[track.kind]}</span></div>
            <div className="space-y-2 p-2"><h3 title={track.title} className="line-clamp-2 min-h-10 break-words text-sm font-semibold">{track.title}</h3><p className="line-clamp-2 min-h-8 break-words text-xs font-medium leading-4 text-zinc-300" title={track.anime || KIND_LABELS[track.kind]}>{track.anime ? `${track.anime} · ${KIND_LABELS[track.kind]}` : KIND_LABELS[track.kind]}</p><p className="truncate text-xs text-slate-400" title={track.artist}>{track.artist || "歌手未填写"}</p>
            <SongPlayer minimal track={track} boardId={boardId} />
            <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500"><span className="min-w-0 truncate">{excluded ? "未参赛" : score?.isHidden ? "未听过" : `已比较 ${score?.compareCount ?? 0} 次`}</span>{!board.templateId && <AppButton data-song-manage={track.id} size="sm" variant="quiet" disabled={disabled} onClick={() => { if (canChangeTask()) { clearTask(); setDetailId(track.id); } }}>管理</AppButton>}</div>
            {board.templateId && score?.isHidden && <AppButton variant="secondary" size="sm" className="w-full" disabled={disabled}
              onClick={() => void mutate({ action: "restore", trackId: track.id })}>{excluded ? "取消未听过" : "恢复参赛"}</AppButton>}</div>
          </article>;
        })}
      </div>}
      {libraryPages > 1 && <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-slate-400"><span>{visibleTracks.length} 首 · 第 {currentLibraryPage + 1} / {libraryPages} 页</span><div className="flex gap-2"><AppButton size="sm" disabled={currentLibraryPage === 0} onClick={() => setLibraryPage(currentLibraryPage - 1)}>上一页</AppButton><AppButton size="sm" disabled={currentLibraryPage >= libraryPages - 1} onClick={() => setLibraryPage(currentLibraryPage + 1)}>下一页</AppButton></div></div>}
      </AppCard>}
      {libraryTab === "community" && <AppCard role="tabpanel" id="song-library-panel" aria-labelledby="song-library-tab-community" className="p-4 sm:p-5">
        <SongCommunityRanking templateId={publicInfo?.templateId ?? board.templateId ?? null} />
      </AppCard>}
      {libraryTab === "settings" && !board.templateId && <AppCard role="tabpanel" id="song-library-panel" aria-labelledby="song-library-tab-settings" className="p-4 sm:p-5">
        <h2 className="text-xl font-bold">曲单设置</h2>
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-300">管理曲单名称</span><AppButton variant="ghost" size="sm" disabled={disabled} onClick={() => setRenaming(!renaming)}>{renaming ? "取消改名" : "修改名称"}</AppButton></div>
          {renaming && <form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); const data = new FormData(e.currentTarget); if (await mutate({ action: "rename", title: data.get("title") })) setRenaming(false); }}>
            <input aria-label="曲单新名称" name="title" defaultValue={board.title} maxLength={80} required className="anime-field min-w-0 flex-1" /><AppButton type="submit" disabled={disabled}>保存名称</AppButton>
          </form>}
          <section className="rounded-xl border border-white/10 p-4"><h3 className="mb-2 font-semibold">公开与分享</h3><SongVisibilityActions boardId={boardId} disabled={disabled} value={publicInfo} onChange={setPublicInfo} /></section>
          {!board.templateId && <SongTemplatePublisher board={board} disabled={disabled || Boolean(editing) || batchOpen || bulkEditing} onPublish={confirmed => save("template", { shareAudioConfirmed: confirmed })} />}
          <div className="border-t border-rose-300/15 pt-4"><p className="mb-2 text-xs text-slate-400">删除会永久移除音乐、对决记录和分享链接。</p><AppButton variant="danger" size="sm" disabled={disabled || Boolean(editing) || batchOpen || bulkEditing} onClick={() => void removeBoard()}>删除曲单</AppButton></div>
        </div>
      </AppCard>}
    </section>}
    {view === "match" && ranking && <SongMatchPanel boardId={boardId} pair={pair} ranking={ranking} document={board.document} disabled={disabled} onVote={vote} onModeChange={(mode) => { void mutate({ action: "matchMode", mode }); }} busy={busy} notice={conflict ? "请重新载入确认进度" : notice} onLibrary={() => navigate("library")} onTier={() => navigate("tier")} />}
    {view === "tier" && snapshot && <SongTierPanel board={board} snapshot={snapshot} disabled={disabled} shareUrl={shareUrl} onLayout={rows => mutate({ action: "tierLayout", rows })} onReset={() => mutate({ action: "tierReset" })} onExportPng={() => void exportPng()} onPublish={() => void mutate({ action: "publish" })} onUnpublish={() => void mutate({ action: "unpublish" })} onNotice={setNotice} onError={setError} />}
  </div>;
}
