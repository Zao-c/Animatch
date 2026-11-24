"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AWARD_TEMPLATE, CEREMONY_STATUS } from "@/lib/award-nominations";
import { getAwardNote, getCategoryTheme } from "@/lib/award-editorial";
import { featureRequest } from "@/lib/feature-api";

type CeremonySummary = {
  id: string;
  title: string;
  year: number;
  status: string;
  deadline: string;
};

const PRESETS = [
  {
    id: "compact",
    label: "精简 8 项",
    ids: AWARD_TEMPLATE.filter((a) =>
      ["年度最佳动画", "年度最佳单集", "年度最佳男主角", "年度最佳女主角", "年度最佳 OP", "年度最佳 ED", "年度最佳作画片段", "年度最想安利动画"].includes(a.title)
    ).map((a) => a.id)
  },
  {
    id: "classic",
    label: "经典 16 项",
    ids: AWARD_TEMPLATE.slice(0, 16).map((a) => a.id)
  },
  {
    id: "all",
    label: `全部 ${AWARD_TEMPLATE.length} 项`,
    ids: AWARD_TEMPLATE.map((a) => a.id)
  }
];

const CATEGORIES = [...new Set(AWARD_TEMPLATE.map((a) => a.category))];

function defaultDeadline() {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}

export function AwardsShowcase({
  signedIn,
  username,
  initialCeremonies
}: {
  signedIn: boolean;
  username: string | null;
  initialCeremonies: CeremonySummary[];
}) {
  const year = new Date().getFullYear();
  const [ceremonies, setCeremonies] = useState<CeremonySummary[]>(initialCeremonies);
  const [activeCategory, setActiveCategory] = useState<string>("全部");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState(`${year} 年度动画大赏`);
  const [awardYear, setAwardYear] = useState(year);
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [accessMode, setAccessMode] = useState("LINK");
  const [nominationMode, setNominationMode] = useState("ASSISTED");
  const [selected, setSelected] = useState<string[]>(PRESETS[0].ids);

  useEffect(() => {
    if (!signedIn) return;
    featureRequest<CeremonySummary[]>("/api/ceremonies")
      .then(setCeremonies)
      .catch(() => {});
  }, [signedIn]);

  const visibleAwards = useMemo(
    () => (activeCategory === "全部" ? AWARD_TEMPLATE : AWARD_TEMPLATE.filter((a) => a.category === activeCategory)),
    [activeCategory]
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!signedIn) {
      window.location.assign("/login?next=%2Fawards");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await featureRequest<{ id: string }>("/api/ceremonies", {
        method: "POST",
        body: JSON.stringify({
          title,
          year: awardYear,
          description: "评选本年度看过的动画。每项最多提名 3 位候选，不了解的奖项可以直接跳过。",
          deadline: new Date(deadline).toISOString(),
          awardIds: selected,
          nominationMode,
          accessMode,
          eligibility: { yearBasis: "WATCHED", allowSequels: true, allowMovies: true }
        })
      });
      window.location.assign(`/ceremonies/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0c0d10] text-zinc-100">
      {/* Unified Dark Awards Topbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0c0d10]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/awards" className="flex items-center gap-2.5">
              <span className="awards-display-font inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-400/40 bg-rose-500/15 text-sm font-bold text-rose-300">
                賞
              </span>
              <span className="awards-display-font text-base font-bold tracking-tight text-white sm:text-lg">
                AniMatch 年度动画大赏
              </span>
            </Link>
            <span className="hidden h-4 w-px bg-white/15 sm:inline-block" />
            <Link href="/" className="hidden text-sm text-zinc-400 transition-colors hover:text-white sm:inline">
              返回对决主站
            </Link>
          </div>
          <div className="flex items-center gap-3">
            {signedIn ? (
              <span className="hidden text-sm text-zinc-400 sm:inline">@{username}</span>
            ) : (
              <Link href="/login?next=%2Fawards" className="text-sm text-zinc-300 hover:text-white">
                登录 / 注册
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                if (!signedIn) window.location.assign("/login?next=%2Fawards");
                else setCreating(true);
              }}
              className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-rose-100"
            >
              发起大赏
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-12 px-4 pb-24 pt-8 sm:px-6">
        {/* Hero */}
        <section
          className="relative overflow-hidden rounded-3xl border border-white/10 p-7 sm:p-11"
          style={{
            background: "linear-gradient(135deg, rgba(136, 19, 55, 0.34) 0%, rgba(30, 58, 138, 0.22) 48%, rgba(20, 22, 27, 0.98) 100%)"
          }}
        >
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-[0.2em] text-rose-300">
                ANNUAL ANIME AWARDS · {year}
              </p>
              <h1 className="awards-display-font mt-3 text-4xl font-bold tracking-tight text-white sm:text-5xl">
                {year} 年度动画大赏
              </h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-zinc-300">
                发一个链接给同好，依次完成征集提名、整理入围与决选投票，留存属于你们这一年的动画记录。
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!signedIn) window.location.assign("/login?next=%2Fawards");
                    else setCreating(true);
                  }}
                  className="rounded-xl bg-white px-6 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-rose-100"
                >
                  发起 {year} 年度大赏
                </button>
                <Link
                  href="/collections"
                  className="rounded-xl border border-white/15 bg-white/[0.06] px-5 py-3 text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-white/[0.1]"
                >
                  查看四季年度组合
                </Link>
              </div>
            </div>

            <ol className="space-y-3 rounded-2xl border border-white/10 bg-[#0c0d10]/70 p-5 text-sm">
              {[
                { no: "01", title: "征集提名", desc: "站内已看番剧一键点选 + Bangumi 检索" },
                { no: "02", title: "确认入围", desc: "合并重复候选，公布本届入围名单" },
                { no: "03", title: "决选与总览", desc: "投票揭晓桂冠，留存年度奖单" }
              ].map((step) => (
                <li key={step.no} className="flex items-start gap-3">
                  <span className="font-mono text-sm font-bold text-rose-300">{step.no}</span>
                  <div>
                    <p className="font-semibold text-white">{step.title}</p>
                    <p className="mt-0.5 text-xs text-zinc-400">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Active / Past Ceremonies */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="awards-display-font text-xl font-bold text-white">
              {signedIn ? "进行中与往期大赏" : "公开大赏"}
            </h2>
            <span className="font-mono text-xs text-zinc-500">{ceremonies.length} 场</span>
          </div>

          {ceremonies.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ceremonies.map((event) => {
                const isDone = event.status === "COMPLETED";
                const isLive = event.status === "LIVE" || event.status === "PUBLISHED";
                const targetHref = isDone ? `/ceremonies/${event.id}/results` : isLive ? `/ceremonies/${event.id}/live` : `/ceremonies/${event.id}`;
                const ctaLabel = isDone ? "查看获奖总览 →" : isLive ? "进入决选现场 →" : "进入提名册 →";
                return (
                  <Link
                    key={event.id}
                    href={targetHref}
                    className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#14161b] p-5 transition-colors hover:border-rose-400/40 hover:bg-[#191c23]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="rounded-md border border-rose-400/30 bg-rose-500/15 px-2.5 py-0.5 font-medium text-rose-200">
                          {CEREMONY_STATUS[event.status] ?? event.status}
                        </span>
                        <span className="font-mono text-zinc-500">{event.year}</span>
                      </div>
                      <h3 className="awards-display-font mt-3 text-xl font-bold text-white group-hover:text-rose-200">
                        {event.title}
                      </h3>
                      <p className="mt-2 font-mono text-xs text-zinc-400">
                        截止 {new Date(event.deadline).toLocaleDateString("zh-CN")}
                      </p>
                    </div>
                    <p className="mt-6 border-t border-white/[0.08] pt-3 text-sm font-medium text-rose-200">
                      {ctaLabel}
                    </p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#14161b]/60 p-8 text-center">
              <p className="text-sm text-zinc-400">
                {signedIn ? "还没有大赏活动，点击右上角「发起大赏」创建第一届。" : "登录后可发起年度动画大赏，或打开群友分享的活动链接参与。"}
              </p>
            </div>
          )}
        </section>

        {/* Award Categories Preview */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="awards-display-font text-xl font-bold text-white">本届可选奖项</h2>
              <p className="mt-1 text-sm text-zinc-400">按类别分色，发起时可自由勾选精简版或完整版。</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {["全部", ...CATEGORIES].map((cat) => {
                const theme = getCategoryTheme(cat);
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`rounded-xl border px-3.5 py-1.5 text-sm transition-colors ${
                      active
                        ? "border-white/30 bg-white text-zinc-950 font-semibold"
                        : "border-white/10 bg-[#14161b] text-zinc-300 hover:border-white/25 hover:text-white"
                    }`}
                    style={!active && cat !== "全部" ? { borderLeftWidth: 3, borderLeftColor: theme.accent } : undefined}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleAwards.map((award, idx) => {
              const theme = getCategoryTheme(award.category);
              return (
                <article
                  key={award.id}
                  className="rounded-2xl border border-white/10 p-5"
                  style={{ background: theme.gradient, borderColor: theme.border }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold" style={{ color: theme.accent }}>
                      {award.category} · {theme.en}
                    </span>
                    <span className="font-mono text-zinc-500">{String(idx + 1).padStart(2, "0")}</span>
                  </div>
                  <h3 className="awards-display-font mt-2.5 text-lg font-bold text-white">{award.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-zinc-300">{getAwardNote(award.title)}</p>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {/* Create Drawer */}
      {creating && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm" onClick={() => setCreating(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-white/10 bg-[#14161b] p-6 text-zinc-100"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="awards-display-font text-lg font-bold text-white">发起年度动画大赏</h2>
              <button type="button" onClick={() => setCreating(false)} className="rounded-lg px-2 py-1 text-sm text-zinc-400 hover:text-white">
                ✕
              </button>
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-sm text-rose-200">
                {error}
              </p>
            )}

            <div className="mt-4 space-y-4">
              <label className="block text-sm text-zinc-300">
                活动名称
                <input required maxLength={100} className="anime-field mt-1.5" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm text-zinc-300">
                  年份
                  <input required type="number" min={1960} max={2200} className="anime-field mt-1.5" value={awardYear} onChange={(e) => setAwardYear(Number(e.target.value))} />
                </label>
                <label className="block text-sm text-zinc-300">
                  提名截止时间
                  <input required type="datetime-local" className="anime-field mt-1.5" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm text-zinc-300">
                  参与范围
                  <select className="anime-field mt-1.5" value={accessMode} onChange={(e) => setAccessMode(e.target.value)}>
                    <option value="LINK">持链接登录即可参与</option>
                    <option value="APPROVAL">组织者审核加入</option>
                  </select>
                </label>
                <label className="block text-sm text-zinc-300">
                  提名方式
                  <select className="anime-field mt-1.5" value={nominationMode} onChange={(e) => setNominationMode(e.target.value)}>
                    <option value="ASSISTED">群友互助（可复用候选）</option>
                    <option value="INDEPENDENT">独立匿名提名</option>
                  </select>
                </label>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-zinc-300">选择奖项（已选 {selected.length} 项）</span>
                  <div className="flex gap-1.5">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelected(preset.ids)}
                        className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs text-zinc-200 hover:border-white/35"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-2 max-h-60 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#0c0d10] p-2">
                  {AWARD_TEMPLATE.map((a) => (
                    <label key={a.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-white/[0.05]">
                      <span className="flex items-center gap-2.5 text-zinc-100">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-rose-400"
                          checked={selected.includes(a.id)}
                          onChange={(e) =>
                            setSelected((old) => (e.target.checked ? [...old, a.id] : old.filter((id) => id !== a.id)))
                          }
                        />
                        {a.title}
                      </span>
                      <span className="text-xs text-zinc-500">{a.category}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-2 border-t border-white/10 pt-4">
              <button
                type="submit"
                disabled={busy || !selected.length}
                className="flex-1 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-rose-100 disabled:opacity-40"
              >
                {busy ? "创建中…" : "创建并进入提名册"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setCreating(false)}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-zinc-300"
              >
                取消
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
