"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageShell } from "./PageShell";
import { AppButton, appButtonClasses } from "./ui/AppButton";
import { featureRequest } from "@/lib/feature-api";
import { csvCell, referenceUrl, type SuggestedNominee } from "@/lib/award-nominations";
import { getCategoryTheme } from "@/lib/award-editorial";
import type { getAwardLive } from "@/lib/award-live-service";
import { AwardRehearsal } from "./AwardRehearsal";
import { awardPreparationScene, buildHostScript, nextUnrevealedAward } from "@/lib/award-host-tools";

type Live = Awaited<ReturnType<typeof getAwardLive>>;
type Mode = "host" | "live" | "screen" | "results";
const box = "min-w-0 rounded-2xl border border-white/10 bg-[#14161b] p-4 sm:p-6";
const field = "anime-field mt-2 w-full min-w-0";
const sceneLabels: Record<string, string> = { WAITING: "等待主持人", NOMINEES: "入围展示", VOTING: "现场投票中", CLOSED: "票箱已关闭", READY: "等待揭晓", REVEALED: "获奖揭晓", FINISHED: "本届颁奖结束" };
const methodLabels: Record<string, string> = { VOTE: "现场投票", DISCUSSION: "讨论决定", WITHHELD: "本项空缺" };

export function AwardLive({ id, mode }: { id: string; mode: Mode }) {
  const root = `/ceremonies/${encodeURIComponent(id)}`, api = `/api/ceremonies/${encodeURIComponent(id)}`;
  const host = mode === "host", screen = mode === "screen";
  const [data, setData] = useState<Live | null>(null), [actionError, setError] = useState(""), [notice, setNotice] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const error = actionError || connectionError;
  const [selected, setSelected] = useState(""), [busy, setBusy] = useState(false), [method, setMethod] = useState("DISCUSSION"), [reason, setReason] = useState("");
  const [winnerKeys, setWinnerKeys] = useState<string[]>([]), [category, setCategory] = useState("全部"), [rehearsing, setRehearsing] = useState(false);
  const requestVersion = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const next = await featureRequest<Live>(`${api}/${host ? "host" : "live"}`);
      if (version !== requestVersion.current) return;
      setData(next); setConnectionError(""); setSelected((old) => old || next.stage.awardId || next.awards[0]?.id || "");
    } catch (e) { if (version === requestVersion.current) setConnectionError(e instanceof Error ? e.message : "连接中断，保留上次画面"); }
  }, [api, host]);
  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>;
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
      if (!document.hidden && !stopped && mode !== "results") {
        void refresh();
      }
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
  useEffect(() => { setReason(""); setWinnerKeys([]); setNotice(""); }, [selected]);

  async function control(action: string, extra: Record<string, unknown> = {}) {
    if (!data || busy || rehearsing) return;
    const confirmations: Record<string, string> = { close: "关闭本轮票箱？关闭后不能改票。", decide: "确认这个结果？确认后将固定，下一步才向观众揭晓。", reveal: "正式向所有参与者揭晓？公布后不能撤回。", finish: "结束本届颁奖并保存为年度回顾？" };
    if (confirmations[action] && !window.confirm(confirmations[action])) return;
    setBusy(true); setError(""); setNotice("");
    try { await featureRequest(`${api}/host`, { method: "POST", body: JSON.stringify({ action, awardId: selected, revision: data.revision, ...extra }) }); setNotice("已更新现场状态"); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "操作失败"); }
    finally { setBusy(false); }
  }
  async function vote(candidateKey: string | null) {
    if (!data || busy) return;
    const round = data.rounds.find((r) => r.status === "OPEN");
    if (!round) return;
    setBusy(true); setError("");
    try { await featureRequest(`${api}/live`, { method: "PUT", body: JSON.stringify({ roundId: round.id, revision: round.mine?.revision ?? 0, candidateKey }) }); setNotice(candidateKey === null ? "已记录弃权，关票前可以改选" : "选票已保存，关票前可以改选"); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "投票失败"); }
    finally { setBusy(false); }
  }
  function exportResults() {
    if (!data) return;
    const rows = [["奖项", "产生方式", "获奖者", "说明", "揭晓时间"]];
    for (const d of data.decisions.filter((d) => d.revealedAt)) rows.push([data.awards.find((a) => a.id === d.awardId)?.title ?? "", methodLabels[d.method], d.winners.map((w) => w.title).join(" / "), d.reason, d.revealedAt!]);
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `${data.year}-年度获奖记录.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportHostScript() {
    if (!data || !host) return;
    const url = URL.createObjectURL(new Blob(["\uFEFF" + buildHostScript(data)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `${data.year}-主持准备稿.txt`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!data) return <PageShell><div className={box}><h1 className="text-xl font-bold">{error ? "暂时无法进入现场" : "正在连接现场…"}</h1>{error && <p role="alert" className="mt-4 text-rose-200">{error}</p>}<div className="mt-4 flex flex-wrap gap-2"><Link className={appButtonClasses()} href={`${root}`}>返回活动 / 申请加入</Link><Link className={appButtonClasses({ variant: "ghost" })} href={`/login?next=${encodeURIComponent(`${root}/${mode}`)}`}>登录</Link><AppButton onClick={refresh}>重试</AppButton></div></div></PageShell>;

  const awardId = host ? selected : data.stage.awardId;
  const award = data.awards.find((a) => a.id === awardId);
  const candidates = data.published.find((a) => a.awardId === awardId)?.candidates ?? [];
  const rounds = data.rounds.filter((r) => r.awardId === awardId), round = rounds.at(-1);
  const decision = data.decisions.find((d) => d.awardId === awardId);
  const active = data.rounds.find((r) => r.status === "OPEN");
  const revealed = data.decisions.filter((d) => d.revealedAt);
  const scene = host ? awardPreparationScene(decision, round) : data.stage.scene;
  const waiting = scene === "WAITING" || scene === "FINISHED";
  const canVote = mode === "live" && scene === "VOTING" && round?.status === "OPEN" && data.status === "LIVE";
  const selectedIndex = data.awards.findIndex((a) => a.id === selected);
  const nextAward = nextUnrevealedAward(data.awards, selected, revealed);

  const stage = <section className={`${box} ${screen ? "flex min-h-[85vh] flex-col justify-center bg-gradient-to-br from-[#181b21] via-[#14161b] to-[#0c0d10] p-6 sm:aspect-video sm:min-h-0 sm:p-12" : ""}`}>
    <p className="text-xs font-bold tracking-[0.2em] text-amber-200">{data.year} ANIMATCH AWARDS {host && "· 主持准备预览"}</p>
    <p className="mt-3 text-sm text-slate-300">{sceneLabels[scene]}{!waiting && round && ` · 第 ${round.number} 轮`}</p>
    <h1 className={`mt-3 font-black ${screen ? "text-3xl sm:text-5xl" : "text-2xl"}`}>{waiting ? data.title : award?.title ?? data.title}</h1>
    {waiting ? <p className="mt-8 text-lg text-slate-300">{scene === "FINISHED" ? "谢谢你们一起留下这一年的记忆。" : "准备好，一起回顾这一年的喜欢。"}</p>
      : decision?.revealedAt ? <div className="mt-6 rounded-2xl border border-amber-200/40 bg-amber-200/10 p-6"><p className="text-sm text-amber-200">{methodLabels[decision.method]}</p><p className="mt-3 break-words text-3xl font-black sm:text-4xl">{decision.winners.map((w) => w.title).join(" · ") || "本项空缺"}</p>{decision.reason && <p className="mt-4 whitespace-pre-wrap break-words text-slate-200">{decision.reason}</p>}</div>
      : <div className={`mt-6 grid gap-3 ${screen ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>{(round?.status === "OPEN" ? round.candidates : candidates).map((c) => <Candidate key={c.key} candidate={c} selected={canVote && round?.mine?.candidateKey === c.key} onChoose={canVote ? () => vote(c.key) : undefined} disabled={busy} />)}{!candidates.length && <p className="text-slate-400">本项未设入围，等待主持人说明。</p>}</div>}
    {!waiting && round?.status === "OPEN" && <p className="mt-5 text-sm text-slate-300">{round.total} 人已提交 · 票数在揭晓后公开</p>}
    {canVote && <div className="mt-4 flex flex-wrap items-center gap-3"><AppButton variant="ghost" disabled={busy} onClick={() => vote(null)}>本轮弃权</AppButton><p className="text-sm text-amber-100">{round?.mine ? round.mine.candidateKey === null ? "你已弃权" : "你已投票，点击其他候选可改选" : "点选你支持的候选"}</p></div>}
  </section>;

  if (mode === "results") {
    const categories = ["全部", ...new Set(data.awards.map((a) => a.category))];
    return (
      <div className="min-h-screen bg-[#0c0d10] text-zinc-100">
        <header className="border-b border-white/[0.08] bg-[#0c0d10]">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <Link href={root} className="text-sm text-zinc-400 hover:text-white">← {data.title}</Link>
            <div className="flex items-center gap-2 text-xs">
              <button type="button" onClick={exportResults} className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-medium text-zinc-200 hover:border-white/30">导出奖单</button>
              <Link href={`${root}/live`} className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-medium text-zinc-200 hover:border-white/30">现场投票</Link>
              <Link href="/awards" className="rounded-xl bg-white px-3.5 py-1.5 font-semibold text-zinc-950">年度大赏主页</Link>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-24 pt-6 sm:px-6">
          <div className="rounded-3xl border border-white/10 p-6 sm:p-8" style={{ background: "linear-gradient(135deg, rgba(136, 19, 55, 0.34) 0%, rgba(20, 22, 27, 0.96) 70%)" }}>
            <p className="font-mono text-xs tracking-widest text-rose-300">ANNUAL RESULTS · 已揭晓 {revealed.length} / {data.awards.length}</p>
            <h1 className="awards-display-font mt-2 text-3xl font-bold tracking-tight text-white sm:text-5xl">{data.title} · 获奖总览</h1>
            <div className="mt-5 flex flex-wrap gap-2">
              {categories.map((c) => (
                <button key={c} type="button" onClick={() => setCategory(c)} className={`rounded-xl border px-3.5 py-1.5 text-xs ${category === c ? "border-white bg-white font-semibold text-zinc-950" : "border-white/15 bg-white/[0.04] text-zinc-300 hover:text-white"}`}>{c}</button>
              ))}
            </div>
          </div>
          {!revealed.length ? (
            <p className="rounded-2xl border border-dashed border-white/15 bg-[#14161b] py-12 text-center text-sm text-zinc-400">尚未揭晓，结果会在公布后显示在此。</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {data.awards.filter((a) => category === "全部" || a.category === category).map((a) => {
                const d = revealed.find((item) => item.awardId === a.id);
                if (!d) return null;
                const theme = getCategoryTheme(a.category);
                const isGrand = a.title === "年度最佳动画";
                const finalRound = [...data.rounds].reverse().find((r) => r.awardId === a.id && r.tally);
                const totalVotes = finalRound?.tally ? Object.values(finalRound.tally.counts).reduce((sum, n) => sum + n, 0) : 0;
                return (
                  <article key={a.id} className={`rounded-2xl border p-6 ${isGrand ? "sm:col-span-2" : ""}`} style={{ background: theme.gradient, borderColor: theme.border }}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold" style={{ color: theme.accent }}>{a.category}</span>
                      <span className="font-mono text-zinc-400">{methodLabels[d.method]}</span>
                    </div>
                    <h2 className="awards-display-font mt-1.5 text-base font-bold text-zinc-300">{a.title}</h2>
                    <p className={`awards-display-font mt-2 font-bold text-white ${isGrand ? "text-3xl sm:text-4xl" : "text-2xl"}`}>
                      {d.winners.map((w) => w.title).join(" / ") || "本项空缺"}
                    </p>
                    {d.reason && <p className="mt-3 text-sm leading-6 text-zinc-300">{d.reason}</p>}
                    {finalRound?.tally && totalVotes > 0 && (
                      <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
                        {finalRound.candidates.map((c) => {
                          const count = finalRound.tally!.counts[c.key] ?? 0;
                          const pct = Math.round((count / totalVotes) * 100);
                          return (
                            <div key={c.key} className="space-y-1 text-xs">
                              <div className="flex justify-between gap-2"><span className="truncate font-medium text-zinc-100">{c.title}</span><span className="shrink-0 font-mono tabular-nums text-zinc-400">{count} 票 ({pct}%)</span></div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: theme.accent }} /></div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <details className="mt-3 text-xs text-zinc-400"><summary className="cursor-pointer py-1">入围名单</summary><p className="mt-1 text-zinc-300">{data.published.find((p) => p.awardId === a.id)?.candidates.map((c) => c.title).join("、") || "无入围"}</p></details>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }
  if (screen) return <main className="min-h-screen bg-[#0c0d10] p-3 text-white sm:p-6"><div className="mx-auto max-w-[100rem]">{stage}{error && <p role="alert" className="mt-3 text-amber-200">连接中断，显示上次同步画面。{error}</p>}<Link href={`${root}/live`} className="mt-3 inline-flex min-h-11 items-center text-sm text-slate-400">退出展示屏</Link></div></main>;
  return <PageShell><div className="mx-auto max-w-6xl">
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><Link href={root} className="text-sm text-slate-400">← {data.title}</Link><h1 className="mt-2 text-2xl font-black">{host ? "主持颁奖" : "颁奖现场"}</h1><p className="mt-2 text-sm text-slate-400">已揭晓 {revealed.length} / {data.awards.length} 项</p></div><div className="flex flex-wrap gap-2"><Link className={appButtonClasses({ variant: "ghost" })} href={`${root}/live`}>现场投票</Link><Link className={appButtonClasses({ variant: "ghost" })} href={`${root}/results`}>年度回顾</Link>{data.isOwner && <Link className={appButtonClasses({ variant: "secondary" })} href={`${root}/host`}>主持台</Link>}</div></header>
    {error && <p role="alert" className="mb-4 rounded-xl border border-rose-300/30 p-3 text-rose-200">{error} <AppButton variant="quiet" onClick={refresh}>刷新</AppButton></p>}{notice && <p role="status" className="mb-4 text-emerald-200">{notice}</p>}
    {host && rehearsing ? <AwardRehearsal awards={data.awards} published={data.published} initialAwardId={selected} onExit={() => { setRehearsing(false); void refresh(); }} /> : host ? <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className={`${box} lg:sticky lg:top-24`}>
        <h2 className="font-bold">节目单 <span className="ml-2 text-sm font-normal text-slate-400">{selectedIndex + 1} / {data.awards.length}</span></h2>
        <label className="mt-3 block text-sm">准备奖项<select aria-label="准备奖项" className={field} value={selected} onChange={(e) => setSelected(e.target.value)}>{data.awards.map((a, i) => <option key={a.id} value={a.id}>{i + 1}. {a.title}{revealed.some((d) => d.awardId === a.id) ? " · 已揭晓" : ""}</option>)}</select></label>
        <div className="mt-3 grid grid-cols-2 gap-2"><AppButton disabled={busy || selectedIndex <= 0} onClick={() => setSelected(data.awards[selectedIndex - 1].id)}>上一项</AppButton><AppButton disabled={busy || selectedIndex < 0 || selectedIndex >= data.awards.length - 1} onClick={() => setSelected(data.awards[selectedIndex + 1].id)}>下一项</AppButton></div>
        <p className="mt-3 hidden text-xs leading-6 text-slate-400 lg:block">切换只用于准备，推送后观众才会看到。</p>
        <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#14161b] p-3 text-sm">
          <p className="text-xs text-zinc-200">正式现场 · {sceneLabels[data.stage.scene]}</p>
          <p className="mt-2 break-words">{data.stage.scene === "WAITING" || data.stage.scene === "FINISHED" ? data.title : data.awards.find((a) => a.id === data.stage.awardId)?.title ?? "等待画面"}</p>
          {active && active.awardId !== selected && <AppButton className="mt-2" variant="quiet" onClick={() => setSelected(active.awardId)}>返回正在投票的奖项</AppButton>}
        </div>
        <div className="mt-3 grid gap-2">
          <AppButton disabled={busy || !selected || (!!active && active.awardId !== selected)} onClick={() => control("show")}>推送当前奖项到现场</AppButton>
          <AppButton disabled={busy || !data.awards.length} onClick={() => { setRehearsing(true); setError(""); setNotice(""); }}>进入本机排练</AppButton>
        </div>
        <details className="mt-4 border-t border-white/10 pt-2">
          <summary className="cursor-pointer py-3 text-sm text-slate-300">展示屏、主持稿与收尾</summary>
          <div className="grid gap-2 pt-2">
            <Link target="_blank" className={appButtonClasses({ variant: "ghost" })} href={`${root}/screen`}>打开直播展示屏 ↗</Link>
            <AppButton variant="ghost" onClick={exportHostScript}>下载主持准备稿</AppButton>
            <AppButton variant="ghost" disabled={busy || !!active} onClick={() => control("wait")}>切换等待画面</AppButton>
            <AppButton variant="quiet" disabled={busy || !!active || data.status === "COMPLETED" || revealed.length !== data.awards.length} onClick={() => control("finish")}>结束本届颁奖</AppButton>
          </div>
        </details>
      </aside>
      <div className="min-w-0 space-y-4">{stage}<section className={box}><h2 className="text-lg font-bold">现场控制</h2><p className="mt-2 text-sm text-slate-400">以下操作会更新正式现场。提前试流程请进入本机排练。</p><fieldset disabled={busy || data.status === "COMPLETED"} className="mt-4 space-y-4">
        {!decision && <div className="flex flex-wrap gap-2"><AppButton variant="primary" disabled={!!active || !candidates.length || !!round?.tally?.leaders.length} onClick={() => control("open")}>{round?.status === "OPEN" ? "本轮投票中" : round ? "重新开一轮（上一轮无有效票）" : "开启本奖投票"}</AppButton>{round?.status === "OPEN" && <AppButton variant="secondary" onClick={() => control("close", { roundId: round.id })}>关闭本轮票箱</AppButton>}{round?.status === "CLOSED" && (round.tally?.leaders.length ?? 0) > 1 && <AppButton disabled={!!active} onClick={() => control("runoff")}>并列候选加赛</AppButton>}</div>}
        {round?.tally && <div className="rounded-xl bg-white/5 p-4 text-sm"><p className="mb-2 text-slate-400">第 {round.number} 轮 · {round.tally.voters} 人参与 · {round.tally.abstained} 人弃权 · 仅主持人可提前看</p>{round.candidates.map((c) => <p key={c.key} className="flex justify-between gap-4 py-1"><span>{c.title}</span><strong>{round.tally!.counts[c.key]} 票</strong></p>)}</div>}
        {!decision && !active && <><div className="flex flex-wrap gap-2">{round?.tally?.leaders.length ? <AppButton variant="primary" onClick={() => control("decide", { method: "VOTE", roundId: round.id })}>{round.tally.leaders.length > 1 ? "确认并列获奖" : "确认投票结果"}</AppButton> : null}</div><details className="rounded-xl border border-white/10 p-3"><summary className="cursor-pointer py-2">讨论决定 / 本项空缺</summary><label className="mt-3 block text-sm">决定方式<select className={field} value={method} onChange={(e) => { setMethod(e.target.value); setWinnerKeys([]); }}><option value="DISCUSSION">讨论决定</option><option value="WITHHELD">本项空缺</option></select></label>{method === "DISCUSSION" && <div className="mt-3">{candidates.map((c) => <label key={c.key} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={winnerKeys.includes(c.key)} onChange={(e) => setWinnerKeys((old) => e.target.checked ? [...old, c.key] : old.filter((k) => k !== c.key))} />{c.title}</label>)}</div>}<label className="mt-3 block text-sm">结论与理由（必填）<textarea className={field} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></label><AppButton className="mt-3" disabled={!reason.trim() || (method === "DISCUSSION" && !winnerKeys.length)} onClick={() => control("decide", { method, winnerKeys, reason })}>确认讨论结论</AppButton></details></>}
        {decision && !decision.revealedAt && <div className="rounded-xl border border-amber-200/30 p-4"><p className="text-sm text-amber-100">待揭晓 · {methodLabels[decision.method]}</p><p className="my-3 text-xl font-bold">{decision.winners.map((w) => w.title).join(" / ") || "本项空缺"}</p><AppButton variant="primary" disabled={!!active} onClick={() => control("reveal")}>正式揭晓获奖</AppButton></div>}
        {decision?.revealedAt && (nextAward ? <AppButton onClick={() => setSelected(nextAward)}>准备下一未揭晓奖项 →</AppButton> : <p className="text-sm text-emerald-200">所有奖项均已揭晓，可在节目单的“展示屏、主持稿与收尾”中结束本届颁奖。</p>)}
      </fieldset></section><details className={box}><summary className="cursor-pointer font-semibold">主持素材与操作记录</summary><div className="mt-4 space-y-3">{data.materials.filter((m) => m.awardId === selected && (m.reason || m.mediaUrl)).map((m, i) => <div key={i} className="rounded-lg bg-white/5 p-3 text-sm"><strong>{m.title}</strong><p className="mt-2 whitespace-pre-wrap break-words text-slate-300">{m.reason}</p>{m.mediaUrl && <a target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-amber-200" href={m.mediaUrl}>打开播放素材 ↗</a>}</div>)}<details><summary className="cursor-pointer py-3 text-sm text-slate-400">最近操作</summary>{data.history.slice(0, 15).map((h, i) => <p className="py-1 text-xs text-slate-400" key={i}>{new Date(h.createdAt).toLocaleString("zh-CN")} · {h.action}</p>)}</details></div></details></div>
    </div> : stage}
  </div></PageShell>;
}

function Candidate({ candidate: c, selected, onChoose, disabled }: { candidate: SuggestedNominee; selected?: boolean; onChoose?: () => void; disabled?: boolean }) {
  const content = <><p className="break-words text-lg font-bold">{c.title}</p>{c.workTitle && <p className="mt-2 break-words text-sm text-slate-300">{c.workTitle}</p>}{onChoose && <p className="mt-4 text-sm text-amber-200">{selected ? "✓ 你当前的选择" : "投给这位候选"}</p>}</>;
  return onChoose ? <button type="button" disabled={disabled} aria-pressed={selected} onClick={onChoose} className={`min-h-32 rounded-xl border p-5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200 ${selected ? "border-amber-200 bg-amber-200/15" : "border-white/15 bg-white/5 hover:border-amber-200/50"}`}>{content}</button>
    : <article className="min-h-28 rounded-xl border border-white/15 bg-white/5 p-5">{content}{c.reference && <a className="mt-3 inline-flex min-h-11 items-center text-xs text-amber-200" href={referenceUrl(c.reference)} target="_blank" rel="noopener noreferrer">Bangumi 资料 ↗</a>}</article>;
}
