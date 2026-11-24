"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimeCover } from "./AnimeCover";
import { featureRequest } from "@/lib/feature-api";
import { csvCell, type SuggestedNominee } from "@/lib/award-nominations";
import { getCategoryTheme } from "@/lib/award-editorial";
import type { getAwardLive } from "@/lib/award-live-service";
import { AwardRehearsal } from "./AwardRehearsal";
import { awardPreparationScene, buildHostScript, nextUnrevealedAward } from "@/lib/award-host-tools";

type Live = Awaited<ReturnType<typeof getAwardLive>>;
type Mode = "host" | "live" | "screen" | "results";
const sceneLabels: Record<string, string> = {
  WAITING: "等待主持人",
  NOMINEES: "入围展示",
  VOTING: "现场投票中",
  CLOSED: "票箱已关闭",
  READY: "等待揭晓",
  REVEALED: "获奖揭晓",
  FINISHED: "本届颁奖结束"
};
const methodLabels: Record<string, string> = {
  VOTE: "现场投票",
  DISCUSSION: "讨论决定",
  WITHHELD: "本项空缺"
};

export function AwardLive({ id, mode }: { id: string; mode: Mode }) {
  const root = `/ceremonies/${encodeURIComponent(id)}`;
  const api = `/api/ceremonies/${encodeURIComponent(id)}`;
  const host = mode === "host";
  const screen = mode === "screen";
  const [data, setData] = useState<Live | null>(null);
  const [actionError, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [notice, setNotice] = useState("");
  const error = actionError || connectionError;
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState("DISCUSSION");
  const [reason, setReason] = useState("");
  const [winnerKeys, setWinnerKeys] = useState<string[]>([]);
  const [category, setCategory] = useState("全部");
  const [rehearsing, setRehearsing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mouseActive, setMouseActive] = useState(false);
  const requestVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const next = await featureRequest<Live>(`${api}/${host ? "host" : "live"}`);
      if (version !== requestVersion.current) return;
      setData(next);
      setConnectionError("");
      setSelected((old) => old || next.stage.awardId || next.awards[0]?.id || "");
    } catch (e) {
      if (version === requestVersion.current) setConnectionError(e instanceof Error ? e.message : "连接中断，保留上次画面");
    }
  }, [api, host]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const counter = requestVersion;
    const tick = async () => {
      if (typeof document === "undefined" || !document.hidden) {
        await refresh();
      }
      if (!stopped && mode !== "results") {
        timer = setTimeout(tick, 4000);
      }
    };
    const onVisible = () => {
      if (!document.hidden && !stopped && mode !== "results") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      counter.current++;
    };
  }, [refresh, mode]);

  useEffect(() => {
    setReason("");
    setWinnerKeys([]);
    setNotice("");
  }, [selected]);

  // Subtle exit button visibility on /screen only when mouse moves
  useEffect(() => {
    if (!screen) return;
    let hideTimer: ReturnType<typeof setTimeout>;
    const onMove = () => {
      setMouseActive(true);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setMouseActive(false), 2500);
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      clearTimeout(hideTimer);
    };
  }, [screen]);

  async function control(action: string, extra: Record<string, unknown> = {}) {
    if (!data || busy || rehearsing) return;
    const confirmations: Record<string, string> = {
      close: "关闭本轮票箱？关闭后不能改票。",
      decide: "确认这个结果？确认后将固定，下一步向观众揭晓。",
      reveal: "正式向所有参与者揭晓？公布后不能撤回。",
      finish: "结束本届颁奖并保存为年度回顾？"
    };
    if (confirmations[action] && !window.confirm(confirmations[action])) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await featureRequest(`${api}/host`, {
        method: "POST",
        body: JSON.stringify({ action, awardId: selected, revision: data.revision, ...extra })
      });
      setNotice("现场状态已更新");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  async function vote(candidateKey: string | null) {
    if (!data || busy) return;
    const round = data.rounds.find((r) => r.status === "OPEN");
    if (!round) return;
    setBusy(true);
    setError("");
    try {
      await featureRequest(`${api}/live`, {
        method: "PUT",
        body: JSON.stringify({ roundId: round.id, revision: round.mine?.revision ?? 0, candidateKey })
      });
      setNotice(candidateKey === null ? "已记录弃权，关票前可改选" : "选票已锁定，关票前可改选");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "投票失败");
    } finally {
      setBusy(false);
    }
  }

  function exportResults() {
    if (!data) return;
    const rows = [["奖项", "产生方式", "获奖者", "说明", "揭晓时间"]];
    for (const d of data.decisions.filter((item) => item.revealedAt)) {
      rows.push([
        data.awards.find((a) => a.id === d.awardId)?.title ?? "",
        methodLabels[d.method],
        d.winners.map((w) => w.title).join(" / "),
        d.reason,
        d.revealedAt!
      ]);
    }
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${data.year}-年度获奖记录.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportHostScript() {
    if (!data || !host) return;
    const url = URL.createObjectURL(new Blob(["\uFEFF" + buildHostScript(data)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${data.year}-主持准备稿.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!data) {
    return (
      <div className="street-bg flex min-h-screen items-center justify-center p-6 text-white">
        <div className="w-full max-w-md border-2 border-[#2A2A32] bg-[#18181D] p-6">
          <h1 className="text-xl font-black">{error ? "暂时无法进入现场" : "正在连接现场…"}</h1>
          {error && <p role="alert" className="mt-3 text-sm font-bold text-[#FF2A54]">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={root} className="street-btn-acid px-4 py-2 text-xs font-extrabold">返回活动</Link>
            <button type="button" onClick={refresh} className="border-2 border-[#2A2A32] px-4 py-2 text-xs font-bold text-white">重试</button>
          </div>
        </div>
      </div>
    );
  }

  const awardId = host ? selected : data.stage.awardId;
  const award = data.awards.find((a) => a.id === awardId);
  const theme = getCategoryTheme(award?.category ?? "作品综合");
  const candidates = data.published.find((a) => a.awardId === awardId)?.candidates ?? [];
  const rounds = data.rounds.filter((r) => r.awardId === awardId);
  const round = rounds.at(-1);
  const decision = data.decisions.find((d) => d.awardId === awardId);
  const active = data.rounds.find((r) => r.status === "OPEN");
  const revealed = data.decisions.filter((d) => d.revealedAt);
  const scene = host ? awardPreparationScene(decision, round) : data.stage.scene;
  const waiting = scene === "WAITING" || scene === "FINISHED";
  const canVote = mode === "live" && scene === "VOTING" && round?.status === "OPEN" && data.status === "LIVE";
  const nextAward = nextUnrevealedAward(data.awards, selected, revealed);
  const winnerKeySet = new Set(decision?.winners.map((w) => w.key) ?? []);

  // ===== PAGE D: /screen (Pure Visual Broadcast Screen) =====
  if (screen) {
    const shownCandidates = round?.status === "OPEN" ? round.candidates : candidates;
    return (
      <main className="street-bg relative flex min-h-screen flex-col justify-center overflow-hidden p-6 text-white sm:p-12">
        {/* Giant Background Watermark */}
        <div
          aria-hidden="true"
          className="street-num pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden text-[18vw] font-black leading-none text-white/[0.06] select-none"
        >
          {theme.en}
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[96rem]">
          {/* Minimal Broadcast Header */}
          <div className="mb-8 flex items-end justify-between gap-6 border-b-2 border-[#2A2A32] pb-5">
            <div>
              <p className="street-num text-sm font-black tracking-[0.25em] text-[#D4FF00]">
                {"///"} {data.year} ANIMATCH AWARDS · {sceneLabels[scene]}
              </p>
              <h1 className="mt-2 text-4xl font-black tracking-tight text-white sm:text-6xl">
                {waiting ? data.title : award?.title ?? data.title}
              </h1>
            </div>
            {!waiting && round?.status === "OPEN" && (
              <div className="street-skew bg-[#FF2A54] px-5 py-2 text-lg font-black text-white">
                <span className="street-unskew street-num">{round.total} VOTES IN</span>
              </div>
            )}
          </div>

          {/* Center Poster Stage */}
          {waiting ? (
            <div className="py-20 text-center">
              <p className="street-num street-outline-year text-8xl font-black sm:text-[10rem]">{data.year}</p>
              <p className="mt-6 text-2xl font-bold text-[#9CA3AF]">
                {scene === "FINISHED" ? "本届颁奖仪式已圆满结束" : "现场即将开始 · 请稍候"}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
              {shownCandidates.map((c) => {
                const isRevealed = Boolean(decision?.revealedAt);
                const isWinner = isRevealed && winnerKeySet.has(c.key);
                const isDimmed = isRevealed && !isWinner;
                return (
                  <article
                    key={c.key}
                    className={`relative overflow-hidden rounded-sm border-2 bg-[#18181D] transition-all duration-300 ${
                      isWinner
                        ? "street-winner-pop z-20 border-4 border-[#D4FF00] shadow-[8px_8px_0_#D4FF00]"
                        : isDimmed
                          ? "scale-95 border-[#2A2A32] opacity-25 grayscale"
                          : "border-[#2A2A32]"
                    }`}
                  >
                    <div className="relative aspect-[2/3] w-full bg-[#0E0E11]">
                      <AnimeCover src={c.coverUrl} title={c.title} size="lg" loading="eager" className="h-full w-full rounded-none border-0" />
                      {isWinner && (
                        <div className="street-skew absolute left-2 top-2 z-20 bg-[#D4FF00] px-3 py-1 text-sm font-black text-black shadow-[3px_3px_0_#000000]">
                          <span className="street-unskew street-num">WINNER</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3.5">
                      <h2 className="line-clamp-2 text-lg font-black leading-snug text-white">{c.title}</h2>
                      {c.workTitle && <p className="mt-1 truncate text-xs text-[#9CA3AF]">{c.workTitle}</p>}
                    </div>
                  </article>
                );
              })}
              {!shownCandidates.length && (
                <p className="col-span-full py-16 text-center text-xl font-bold text-[#9CA3AF]">本项暂未设入围</p>
              )}
            </div>
          )}

          {decision?.revealedAt && decision.reason && (
            <div className="mt-8 border-l-4 border-[#D4FF00] bg-[#18181D] p-5 text-lg font-medium text-zinc-200">
              {decision.reason}
            </div>
          )}
        </div>

        {/* Exit button: hidden until mouse moves */}
        <Link
          href={`${root}/live`}
          className={`fixed bottom-4 right-4 z-50 border border-[#2A2A32] bg-[#18181D]/90 px-3 py-1.5 text-xs font-bold text-[#9CA3AF] transition-opacity hover:text-white ${
            mouseActive ? "opacity-80" : "pointer-events-none opacity-0"
          }`}
        >
          退出展示屏
        </Link>
      </main>
    );
  }

  // ===== RESULTS MODE: /results =====
  if (mode === "results") {
    const categories = ["全部", ...new Set(data.awards.map((a) => a.category))];
    return (
      <div className="street-bg min-h-screen text-white">
        <header className="border-b-2 border-[#2A2A32] bg-[#0E0E11]">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <Link href={root} className="text-sm font-bold text-[#9CA3AF] hover:text-[#D4FF00]">← {data.title}</Link>
            <div className="flex items-center gap-2 text-xs">
              <button type="button" onClick={exportResults} className="border-2 border-[#2A2A32] bg-[#18181D] px-3.5 py-1.5 font-bold text-white hover:border-[#D4FF00]">
                导出奖单 CSV
              </button>
              <Link href="/awards" className="street-btn-acid px-3.5 py-1.5 font-extrabold">
                年度大赏主页
              </Link>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-24 pt-6 sm:px-6">
          <div className="border-2 border-[#2A2A32] bg-[#18181D] p-6 sm:p-8">
            <p className="street-num text-xs font-bold tracking-widest text-[#D4FF00]">
              {"///"} OFFICIAL RESULTS · {revealed.length} / {data.awards.length} REVEALED
            </p>
            <h1 className="mt-2 text-3xl font-black sm:text-5xl">{data.title} · 获奖总览</h1>
            <div className="mt-5 flex flex-wrap gap-2">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`border-2 px-3.5 py-1 text-xs font-extrabold ${
                    category === c ? "border-[#D4FF00] bg-[#D4FF00] text-black" : "border-[#2A2A32] bg-[#0E0E11] text-[#9CA3AF]"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {!revealed.length ? (
            <p className="border-2 border-dashed border-[#2A2A32] bg-[#18181D] py-14 text-center text-sm text-[#9CA3AF]">
              尚未揭晓，结果会在现场公布后展示。
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {data.awards.filter((a) => category === "全部" || a.category === category).map((a) => {
                const d = revealed.find((item) => item.awardId === a.id);
                if (!d) return null;
                const aTheme = getCategoryTheme(a.category);
                const isGrand = a.title === "年度最佳动画";
                const finalRound = [...data.rounds].reverse().find((r) => r.awardId === a.id && r.tally);
                const totalVotes = finalRound?.tally ? Object.values(finalRound.tally.counts).reduce((sum, n) => sum + n, 0) : 0;
                return (
                  <article
                    key={a.id}
                    className={`border-2 border-[#2A2A32] bg-[#18181D] p-5 ${isGrand ? "border-[#D4FF00] sm:col-span-2" : ""}`}
                    style={{ borderLeftWidth: 5, borderLeftColor: aTheme.accent }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="street-num font-bold" style={{ color: aTheme.accent }}>{a.category} · {aTheme.en}</span>
                      <span className="font-mono text-[#9CA3AF]">{methodLabels[d.method]}</span>
                    </div>
                    <h2 className="mt-1.5 text-base font-bold text-[#9CA3AF]">{a.title}</h2>
                    <p className={`mt-2 font-black text-white ${isGrand ? "text-3xl text-[#D4FF00] sm:text-4xl" : "text-2xl"}`}>
                      {d.winners.map((w) => w.title).join(" / ") || "本项空缺"}
                    </p>
                    {d.reason && <p className="mt-3 text-sm text-[#9CA3AF]">{d.reason}</p>}
                    {finalRound?.tally && totalVotes > 0 && (
                      <div className="mt-4 space-y-2 border-t border-[#2A2A32] pt-3">
                        {finalRound.candidates.map((c) => {
                          const count = finalRound.tally!.counts[c.key] ?? 0;
                          const pct = Math.round((count / totalVotes) * 100);
                          return (
                            <div key={c.key} className="space-y-1 text-xs">
                              <div className="flex justify-between gap-2">
                                <span className="truncate font-bold text-white">{c.title}</span>
                                <span className="street-num shrink-0 text-[#D4FF00]">{count} ({pct}%)</span>
                              </div>
                              <div className="h-2 bg-[#0E0E11]"><div className="h-full" style={{ width: `${pct}%`, backgroundColor: aTheme.accent }} /></div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }

  // ===== PAGE C: /host (3-Zone Director Console) =====
  if (host) {
    // Compute linear state-machine primary action
    const isPushed = data.stage.awardId === selected && data.stage.scene !== "WAITING";
    let primaryLabel = "推送当前奖项到现场";
    let primaryStyle: "acid" | "magenta" = "acid";
    let primaryAction: (() => void) | null = () => void control("show");
    let primaryDisabled = busy || !selected || (Boolean(active) && active?.awardId !== selected);

    if (decision?.revealedAt) {
      if (nextAward) {
        primaryLabel = "切换至下一未揭晓奖项 →";
        primaryAction = () => setSelected(nextAward);
        primaryDisabled = busy;
      } else {
        primaryLabel = "全部已揭晓 · 结束本届颁奖";
        primaryStyle = "magenta";
        primaryAction = () => void control("finish");
        primaryDisabled = busy || Boolean(active) || data.status === "COMPLETED";
      }
    } else if (decision && !decision.revealedAt) {
      primaryLabel = "正式揭晓获奖结果";
      primaryStyle = "magenta";
      primaryAction = () => void control("reveal");
      primaryDisabled = busy || Boolean(active);
    } else if (round?.status === "OPEN") {
      primaryLabel = "关闭票箱并计票";
      primaryStyle = "magenta";
      primaryAction = () => void control("close", { roundId: round.id });
      primaryDisabled = busy;
    } else if (round?.status === "CLOSED" && round.tally?.leaders.length) {
      primaryLabel = round.tally.leaders.length > 1 ? "确认并列获奖结果" : "确认投票结果（准备揭晓）";
      primaryAction = () => void control("decide", { method: "VOTE", roundId: round.id });
      primaryDisabled = busy || Boolean(active);
    } else if (isPushed && candidates.length > 0) {
      primaryLabel = "开启本奖现场投票";
      primaryAction = () => void control("open");
      primaryDisabled = busy || Boolean(active);
    }

    return (
      <div className="street-bg min-h-screen text-white">
        {/* Rehearsal Hazard Bar */}
        {rehearsing && (
          <div className="street-hazard px-4 py-2 text-center">
            <span className="inline-block bg-[#0E0E11] px-4 py-0.5 text-xs font-black tracking-wider text-[#D4FF00]">
              本机排练中 · 不影响正式现场
            </span>
          </div>
        )}

        {/* Zone 1: Top Environment & Status Bar */}
        <header className="border-b-2 border-[#2A2A32] bg-[#0E0E11]">
          <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <Link href={root} className="text-xs font-bold text-[#9CA3AF] hover:text-white">← {data.title}</Link>
              <span className="street-skew bg-[#D4FF00] px-2.5 py-0.5 text-xs font-black text-black">
                <span className="street-unskew street-num">DIRECTOR CONSOLE</span>
              </span>
              <span className="font-mono text-xs text-[#9CA3AF]">
                已揭晓 {revealed.length}/{data.awards.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Rehearsal Mode Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={rehearsing}
                onClick={() => {
                  setRehearsing((v) => !v);
                  setError("");
                  setNotice("");
                  if (rehearsing) void refresh();
                }}
                className={`flex items-center gap-2 border-2 px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  rehearsing
                    ? "border-[#D4FF00] bg-[#D4FF00] text-black"
                    : "border-[#2A2A32] bg-[#18181D] text-white hover:border-[#D4FF00]"
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${rehearsing ? "bg-black" : "bg-[#6B7280]"}`} />
                排练模式：{rehearsing ? "开" : "关"}
              </button>

              {/* One-click Broadcast Screen */}
              <Link
                target="_blank"
                href={`${root}/screen`}
                className="border-2 border-white bg-[#0E0E11] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-white hover:text-black"
              >
                打开展示屏 ↗
              </Link>

              {/* Drawer Trigger for Low-frequency / Exception tools */}
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="border-2 border-[#2A2A32] bg-[#18181D] px-3.5 py-1.5 text-xs font-bold text-[#9CA3AF] hover:border-[#FF2A54] hover:text-white"
              >
                异常干预 / 更多
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[90rem] px-4 py-5 sm:px-6">
          {error && <p role="alert" className="mb-4 border-2 border-[#FF2A54] bg-[#18181D] p-3 text-xs font-bold text-[#FF2A54]">{error}</p>}
          {notice && <p role="status" className="mb-4 border-2 border-[#D4FF00] bg-[#18181D] p-3 text-xs font-bold text-[#D4FF00]">{notice}</p>}

          {rehearsing ? (
            <AwardRehearsal
              awards={data.awards}
              published={data.published}
              initialAwardId={selected}
              onExit={() => {
                setRehearsing(false);
                void refresh();
              }}
            />
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
              {/* Zone 2: Compact Scrollable Program List (no dropdowns!) */}
              <aside className="border-2 border-[#2A2A32] bg-[#18181D] p-3">
                <div className="mb-2 flex items-center justify-between border-b border-[#2A2A32] px-1 pb-2 text-xs">
                  <span className="street-num font-bold text-[#D4FF00]">PROGRAM LIST</span>
                  <span className="text-[11px] text-[#9CA3AF]">点击预览</span>
                </div>
                <div className="max-h-[70dvh] space-y-1 overflow-y-auto pr-1">
                  {data.awards.map((a, idx) => {
                    const isRev = revealed.some((d) => d.awardId === a.id);
                    const isOnStage = data.stage.awardId === a.id && data.stage.scene !== "WAITING";
                    const isSel = selected === a.id;
                    const dotColor = isRev ? "#22C55E" : isOnStage ? "#D4FF00" : "#52525B";
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setSelected(a.id)}
                        className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                          isSel ? "bg-[#D4FF00] text-black" : "text-zinc-200 hover:bg-[#2A2A32]"
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: isSel ? "#000000" : dotColor }}
                        />
                        <span className="street-num shrink-0 opacity-60">{String(idx + 1).padStart(2, "0")}</span>
                        <span className="min-w-0 flex-1 truncate">{a.title.replace(/^年度/, "")}</span>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Zone 3: Core Control Stage + Single Linear State-Machine Action Bar */}
              <div className="space-y-5">
                <section className="border-2 border-[#2A2A32] bg-[#18181D] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A2A32] pb-4">
                    <div>
                      <p className="street-num text-xs font-bold text-[#D4FF00]">
                        {award?.category} · 现场状态：{sceneLabels[scene]}
                      </p>
                      <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">{award?.title ?? data.title}</h1>
                    </div>
                    {round?.status === "OPEN" && (
                      <span className="street-skew bg-[#FF2A54] px-3 py-1 text-xs font-black text-white">
                        <span className="street-unskew street-num">LIVE · {round.total} VOTES</span>
                      </span>
                    )}
                  </div>

                  {/* Candidates with thumbnail posters & live tally */}
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {candidates.map((c) => {
                      const votes = round?.tally?.counts[c.key];
                      const isWin = winnerKeySet.has(c.key);
                      return (
                        <div
                          key={c.key}
                          className={`flex items-center gap-3 border-2 p-3 ${
                            isWin ? "border-[#D4FF00] bg-[#161722]" : "border-[#2A2A32] bg-[#0E0E11]"
                          }`}
                        >
                          <AnimeCover src={c.coverUrl} title={c.title} size="sm" className="h-16 w-12 shrink-0 rounded-none" />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm font-bold text-white">{c.title}</p>
                            {c.workTitle && <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">{c.workTitle}</p>}
                            {votes !== undefined && (
                              <p className="street-num mt-1 text-sm font-black text-[#D4FF00]">{votes} 票</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {!candidates.length && <p className="text-sm text-[#9CA3AF]">本项未设入围候选。</p>}
                  </div>
                </section>

                {/* Single Linear State-Machine Action Bar */}
                <section className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#D4FF00] bg-[#161722] p-5">
                  <div>
                    <p className="street-num text-xs font-bold text-[#D4FF00]">NEXT ACTION</p>
                    <p className="mt-1 text-sm text-[#9CA3AF]">
                      {isPushed ? "当前奖项已在正式展示屏就绪" : "当前仅在导播台预览，推送后观众可见"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={primaryDisabled}
                    onClick={() => primaryAction?.()}
                    className={`${primaryStyle === "magenta" ? "street-btn-magenta" : "street-btn-acid"} street-clip px-7 py-3.5 text-sm font-black disabled:opacity-40`}
                  >
                    {busy ? "执行中…" : primaryLabel}
                  </button>
                </section>
              </div>
            </div>
          )}
        </main>

        {/* Exception / Advanced Drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/75" onClick={() => setDrawerOpen(false)}>
            <div className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l-2 border-[#FF2A54] bg-[#18181D] p-6 text-white" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-[#2A2A32] pb-3">
                <h2 className="text-base font-black text-white">异常干预与更多工具</h2>
                <button type="button" onClick={() => setDrawerOpen(false)} className="text-sm font-bold text-[#9CA3AF] hover:text-white">✕</button>
              </div>

              <div className="mt-5 space-y-5 text-xs">
                {/* Runoff / Reopen */}
                {!decision && round?.status === "CLOSED" && (round.tally?.leaders.length ?? 0) > 1 && (
                  <button type="button" disabled={busy || Boolean(active)} onClick={() => { void control("runoff"); setDrawerOpen(false); }} className="street-btn-acid w-full py-2.5 font-extrabold">
                    发起并列候选加赛
                  </button>
                )}

                {/* Manual Discussion / Withheld */}
                {!decision && !active && (
                  <div className="space-y-3 border-2 border-[#2A2A32] bg-[#0E0E11] p-4">
                    <p className="font-black text-[#D4FF00]">讨论决定 / 本项空缺</p>
                    <select className="w-full border border-[#2A2A32] bg-[#18181D] p-2 text-white" value={method} onChange={(e) => { setMethod(e.target.value); setWinnerKeys([]); }}>
                      <option value="DISCUSSION">讨论决定获奖</option>
                      <option value="WITHHELD">本项空缺</option>
                    </select>
                    {method === "DISCUSSION" && (
                      <div className="space-y-1">
                        {candidates.map((c) => (
                          <label key={c.key} className="flex items-center gap-2 py-1">
                            <input type="checkbox" className="accent-[#D4FF00]" checked={winnerKeys.includes(c.key)} onChange={(e) => setWinnerKeys((old) => (e.target.checked ? [...old, c.key] : old.filter((k) => k !== c.key)))} />
                            <span>{c.title}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    <textarea rows={3} className="w-full border border-[#2A2A32] bg-[#18181D] p-2 text-white" placeholder="填写结论与理由（必填）" value={reason} onChange={(e) => setReason(e.target.value)} />
                    <button
                      type="button"
                      disabled={!reason.trim() || (method === "DISCUSSION" && !winnerKeys.length)}
                      onClick={() => { void control("decide", { method, winnerKeys, reason }); setDrawerOpen(false); }}
                      className="street-btn-magenta w-full py-2 font-extrabold disabled:opacity-40"
                    >
                      确认讨论结论
                    </button>
                  </div>
                )}

                {/* Quick utilities */}
                <div className="grid gap-2">
                  <button type="button" onClick={exportHostScript} className="border-2 border-[#2A2A32] bg-[#0E0E11] py-2.5 font-bold text-white hover:border-[#D4FF00]">
                    下载主持准备稿 (.txt)
                  </button>
                  <button type="button" disabled={busy || Boolean(active)} onClick={() => { void control("wait"); setDrawerOpen(false); }} className="border-2 border-[#2A2A32] bg-[#0E0E11] py-2.5 font-bold text-white hover:border-[#D4FF00] disabled:opacity-40">
                    切换展示屏为等待画面
                  </button>
                </div>

                {/* Materials & History */}
                <div className="space-y-2 border-t border-[#2A2A32] pt-4">
                  <p className="font-black text-[#9CA3AF]">当前奖项提名素材</p>
                  {data.materials.filter((m) => m.awardId === selected && (m.reason || m.mediaUrl)).map((m, i) => (
                    <div key={i} className="border border-[#2A2A32] bg-[#0E0E11] p-3">
                      <p className="font-bold text-white">{m.title}</p>
                      {m.reason && <p className="mt-1 whitespace-pre-wrap text-[#9CA3AF]">{m.reason}</p>}
                      {m.mediaUrl && <a target="_blank" rel="noopener noreferrer" href={m.mediaUrl} className="mt-1 inline-block text-[#D4FF00] underline">打开播放素材 ↗</a>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== AUDIENCE LIVE VOTING MODE: /live =====
  const shownLiveCandidates = round?.status === "OPEN" ? round.candidates : candidates;
  return (
    <div className="street-bg min-h-screen text-white">
      <header className="border-b-2 border-[#2A2A32] bg-[#0E0E11]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href={root} className="text-sm font-bold text-[#9CA3AF] hover:text-[#D4FF00]">← {data.title}</Link>
          <div className="flex items-center gap-2 text-xs">
            <Link href={`${root}/results`} className="border-2 border-[#2A2A32] bg-[#18181D] px-3 py-1.5 font-bold text-white hover:border-[#D4FF00]">获奖总览</Link>
            {data.isOwner && <Link href={`${root}/host`} className="street-btn-acid px-3 py-1.5 font-extrabold">导播主持台</Link>}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 pb-24 pt-6 sm:px-6">
        {error && <p role="alert" className="border-2 border-[#FF2A54] bg-[#18181D] p-3 text-sm font-bold text-[#FF2A54]">{error}</p>}
        {notice && <p role="status" className="border-2 border-[#D4FF00] bg-[#18181D] p-3 text-sm font-bold text-[#D4FF00]">{notice}</p>}

        <section className="border-2 border-[#2A2A32] bg-[#18181D] p-6">
          <p className="street-num text-xs font-bold tracking-widest text-[#D4FF00]">
            {"///"} {data.year} LIVE STAGE · {sceneLabels[scene]}
          </p>
          <h1 className="mt-2 text-3xl font-black text-white sm:text-4xl">
            {waiting ? data.title : award?.title ?? data.title}
          </h1>

          {waiting ? (
            <p className="mt-6 text-base text-[#9CA3AF]">
              {scene === "FINISHED" ? "本届颁奖已结束，可前往获奖总览查看全部结果。" : "等待主持人推送下一奖项…"}
            </p>
          ) : decision?.revealedAt ? (
            <div className="mt-6 border-2 border-[#D4FF00] bg-[#0E0E11] p-6 shadow-[5px_5px_0_#D4FF00]">
              <span className="street-skew inline-block bg-[#D4FF00] px-3 py-0.5 text-xs font-black text-black">
                <span className="street-unskew street-num">WINNER · {methodLabels[decision.method]}</span>
              </span>
              <p className="mt-3 text-3xl font-black text-white sm:text-4xl">
                {decision.winners.map((w) => w.title).join(" / ") || "本项空缺"}
              </p>
              {decision.reason && <p className="mt-3 text-sm text-[#9CA3AF]">{decision.reason}</p>}
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {shownLiveCandidates.map((c: SuggestedNominee) => {
                const isSelected = canVote && round?.mine?.candidateKey === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    disabled={!canVote || busy}
                    onClick={() => canVote && void vote(c.key)}
                    className={`overflow-hidden rounded-sm border-2 text-left transition-all ${
                      isSelected
                        ? "border-[#D4FF00] bg-[#161722] shadow-[4px_4px_0_#D4FF00]"
                        : "border-[#2A2A32] bg-[#0E0E11] hover:border-white disabled:hover:border-[#2A2A32]"
                    }`}
                  >
                    <div className="relative aspect-[2/3] w-full">
                      <AnimeCover src={c.coverUrl} title={c.title} size="md" className="h-full w-full rounded-none border-0" />
                      {isSelected && (
                        <span className="absolute inset-x-0 bottom-0 z-20 bg-[#D4FF00] py-1 text-center text-xs font-black text-black">
                          已投此项
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="line-clamp-2 text-sm font-black text-white">{c.title}</p>
                      {c.workTitle && <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">{c.workTitle}</p>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {canVote && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#2A2A32] pt-4 text-xs">
              <button type="button" disabled={busy} onClick={() => void vote(null)} className="border border-[#2A2A32] bg-[#0E0E11] px-4 py-2 font-bold text-[#9CA3AF] hover:border-white hover:text-white">
                本轮弃权
              </button>
              <span className="font-bold text-[#D4FF00]">
                {round?.mine ? (round.mine.candidateKey === null ? "你已弃权" : "选票已锁定，关票前可改选") : "点击海报为你支持的候选投票"}
              </span>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
