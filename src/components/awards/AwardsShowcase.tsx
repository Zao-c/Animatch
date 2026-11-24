"use client";
/* eslint-disable @next/next/no-img-element */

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

type HeroPoster = {
  id: string;
  title: string;
  coverUrl: string;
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
  initialCeremonies,
  heroPosters
}: {
  signedIn: boolean;
  username: string | null;
  initialCeremonies: CeremonySummary[];
  heroPosters: HeroPoster[];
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

  const activeCeremonies = useMemo(
    () => ceremonies.filter((c) => c.status !== "COMPLETED"),
    [ceremonies]
  );
  const primaryActive = activeCeremonies.length === 1 ? activeCeremonies[0] : activeCeremonies[0] ?? null;

  const visibleAwards = useMemo(
    () => (activeCategory === "全部" ? AWARD_TEMPLATE : AWARD_TEMPLATE.filter((a) => a.category === activeCategory)),
    [activeCategory]
  );

  // Split posters into 3 rows for tilted marquee wall
  const posterRows = useMemo(() => {
    const base = heroPosters.length ? heroPosters : [];
    const r1 = base.filter((_, i) => i % 3 === 0);
    const r2 = base.filter((_, i) => i % 3 === 1);
    const r3 = base.filter((_, i) => i % 3 === 2);
    return [r1, r2, r3].map((row) => (row.length ? [...row, ...row, ...row] : []));
  }, [heroPosters]);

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
          description: "评选本年度看过的动画。每项最多锁定 3 个席位，不了解的奖项可以直接跳过。",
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
    <div className="street-bg min-h-screen overflow-x-hidden text-white">
      {/* Topbar */}
      <header className="sticky top-0 z-40 border-b-2 border-[#2A2A32] bg-[#0E0E11]/95">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/awards" className="flex items-center gap-2.5">
              <span className="street-skew inline-flex h-8 w-8 items-center justify-center bg-[#D4FF00] text-sm font-black text-black">
                <span className="street-unskew">賞</span>
              </span>
              <span className="text-base font-black tracking-tight text-white">
                ANIMATCH <span className="text-[#D4FF00]">AWARDS</span>
              </span>
            </Link>
            <span className="hidden h-4 w-px bg-[#2A2A32] sm:inline-block" />
            <Link href="/" className="hidden text-xs font-bold text-[#9CA3AF] hover:text-white sm:inline">
              返回对决主站
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {signedIn ? (
              <span className="hidden font-mono text-xs font-bold text-[#9CA3AF] sm:inline">@{username}</span>
            ) : (
              <Link href="/login?next=%2Fawards" className="text-xs font-bold text-[#9CA3AF] hover:text-white">
                登录 / 注册
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                if (!signedIn) window.location.assign("/login?next=%2Fawards");
                else setCreating(true);
              }}
              className="border-2 border-[#2A2A32] bg-[#18181D] px-3.5 py-1.5 text-xs font-extrabold text-white transition-colors hover:border-[#D4FF00] hover:text-[#D4FF00]"
            >
              + 发起新一届
            </button>
          </div>
        </div>
      </header>

      {/* Hero: 3-row -8deg Scrolling Poster Wall + Magazine Cover */}
      <section className="relative overflow-hidden border-b-2 border-[#2A2A32] bg-[#0E0E11]">
        {/* Background Tilted Poster Wall */}
        {posterRows[0].length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-24 -inset-y-16 flex flex-col justify-center gap-3 opacity-65"
            style={{ transform: "rotate(-8deg)" }}
          >
            {posterRows.map((row, rIdx) => (
              <div
                key={rIdx}
                className={`flex w-max gap-3 ${rIdx % 2 === 0 ? "street-marquee-left" : "street-marquee-right"}`}
              >
                {row.map((poster, pIdx) => (
                  <img
                    key={`${poster.id}-${pIdx}`}
                    src={poster.coverUrl}
                    alt=""
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-44 w-32 shrink-0 object-cover sm:h-52 sm:w-36"
                  />
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Left-to-Right Dark Scrim + Halftone dot overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: "linear-gradient(90deg, rgba(14,14,17,0.95) 0%, rgba(14,14,17,0.86) 46%, rgba(14,14,17,0.52) 100%)"
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.25) 1px, transparent 1px)",
            backgroundSize: "6px 6px"
          }}
        />

        {/* Foreground Magazine Cover Typography */}
        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-3">
              <span className="street-skew inline-block bg-[#FF2A54] px-3 py-1 text-xs font-black tracking-wide text-white shadow-[3px_3px_0_#000000]">
                <span className="street-unskew">
                  {primaryActive ? "朋友内部特刊 · 提名开启" : "ANNUAL SPECIAL ISSUE"}
                </span>
              </span>
              <span className="street-num text-xs font-bold tracking-widest text-[#D4FF00]">
                ANIMATCH AWARDS
              </span>
            </div>

            <div className="relative mt-4">
              <span className="street-num street-outline-year block text-7xl font-black leading-none sm:text-9xl">
                {year}
              </span>
              <h1 className="-mt-4 text-4xl font-black tracking-tight text-white drop-shadow-[4px_4px_0_#000000] sm:-mt-6 sm:text-6xl">
                年度动画大赏
              </h1>
            </div>

            <p className="mt-5 max-w-lg text-base font-medium leading-7 text-zinc-200 sm:text-lg">
              这一年追过的番、记住的角色与神回，在这里给它们留一个正式席位。
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              {primaryActive ? (
                <Link
                  href={
                    primaryActive.status === "LIVE" || primaryActive.status === "PUBLISHED"
                      ? `/ceremonies/${primaryActive.id}/live`
                      : `/ceremonies/${primaryActive.id}`
                  }
                  className="street-btn-acid street-clip inline-flex items-center gap-2 px-7 py-3.5 text-base font-black"
                >
                  {primaryActive.status === "LIVE" || primaryActive.status === "PUBLISHED"
                    ? "立刻进入决选现场 →"
                    : "立刻进入提名 →"}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!signedIn) window.location.assign("/login?next=%2Fawards");
                    else setCreating(true);
                  }}
                  className="street-btn-acid street-clip inline-flex items-center gap-2 px-7 py-3.5 text-base font-black"
                >
                  发起 {year} 年度大赏 →
                </button>
              )}

              <a
                href="#archive-section"
                className="border-2 border-white bg-[#0E0E11]/85 px-5 py-3.5 text-sm font-extrabold text-white transition-colors hover:bg-white hover:text-black"
              >
                查看全部活动（{ceremonies.length}）
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Industrial Ticker Marquee */}
      <div className="overflow-hidden border-b-2 border-[#000000] bg-[#D4FF00] py-2 text-black">
        <div className="street-ticker street-num flex w-max gap-8 text-sm font-black tracking-widest">
          {Array.from({ length: 8 }).map((_, i) => (
            <span key={i}>
              {"///"} {year} ANIME AWARDS {"///"} NOW VOTING {"///"} PICK YOUR FAVORITES {"///"} ANIMATCH SPECIAL
            </span>
          ))}
        </div>
      </div>

      <main className="mx-auto w-full max-w-6xl space-y-16 px-4 pb-24 pt-12 sm:px-6">
        {/* Award Categories Wall (Hard border + left color bar + hover full-card invert) */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="street-num text-xs font-bold tracking-widest text-[#D4FF00]">
                {"///"} CATEGORIES · {AWARD_TEMPLATE.length} AWARDS
              </p>
              <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">本届奖项目录</h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {["全部", ...CATEGORIES].map((cat) => {
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`border-2 px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                      active
                        ? "border-[#D4FF00] bg-[#D4FF00] text-black"
                        : "border-[#2A2A32] bg-[#18181D] text-[#9CA3AF] hover:border-white hover:text-white"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleAwards.map((award, idx) => {
              const theme = getCategoryTheme(award.category);
              return (
                <article
                  key={award.id}
                  className="street-card-invert street-clip relative overflow-hidden p-5"
                  style={{ borderLeftWidth: 5, borderLeftColor: theme.accent }}
                >
                  <span
                    aria-hidden="true"
                    className="street-num street-ghost-num pointer-events-none absolute -right-1 -top-3 text-6xl font-black text-white/[0.06]"
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <p className="street-num text-[11px] font-bold tracking-wider" style={{ color: theme.accent }}>
                    {award.category} · {theme.en}
                  </p>
                  <h3 className="mt-2 text-lg font-black">{award.title}</h3>
                  <p className="street-muted mt-1.5 text-sm leading-6 text-[#9CA3AF]">
                    {getAwardNote(award.title)}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* Hazard Divider */}
        <div className="street-hazard h-3 w-full" aria-hidden="true" />

        {/* Archive / Active Ceremonies Section (Moved to bottom) */}
        <section id="archive-section" className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <p className="street-num text-xs font-bold tracking-widest text-[#FF2A54]">
                {"///"} ARCHIVE &amp; LIVE EVENTS
              </p>
              <h2 className="mt-1 text-2xl font-black text-white">进行中与往期大赏</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!signedIn) window.location.assign("/login?next=%2Fawards");
                else setCreating(true);
              }}
              className="border-2 border-[#D4FF00] bg-[#0E0E11] px-4 py-2 text-xs font-extrabold text-[#D4FF00] hover:bg-[#D4FF00] hover:text-black"
            >
              + 发起新大赏
            </button>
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
                    className="street-card-invert street-clip flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`street-skew inline-block px-2 py-0.5 text-[11px] font-black ${isDone ? "bg-[#2A2A32] text-white" : "bg-[#FF2A54] text-white"}`}>
                          <span className="street-unskew">{CEREMONY_STATUS[event.status] ?? event.status}</span>
                        </span>
                        <span className="street-num text-sm font-black opacity-70">{event.year}</span>
                      </div>
                      <h3 className="mt-3 text-xl font-black">{event.title}</h3>
                      <p className="street-muted mt-2 font-mono text-xs text-[#9CA3AF]">
                        截止 {new Date(event.deadline).toLocaleDateString("zh-CN")}
                      </p>
                    </div>
                    <p className="mt-6 border-t border-current/15 pt-3 text-xs font-extrabold">
                      {ctaLabel}
                    </p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="border-2 border-dashed border-[#2A2A32] bg-[#18181D] p-8 text-center">
              <p className="text-sm text-[#9CA3AF]">
                {signedIn ? "还没有大赏记录，点击右上角发起第一届。" : "登录后可发起年度动画大赏，或通过朋友分享的链接直接参与。"}
              </p>
            </div>
          )}
        </section>
      </main>

      {/* Create Drawer */}
      {creating && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75" onClick={() => setCreating(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l-2 border-[#D4FF00] bg-[#18181D] p-6 text-white"
          >
            <div className="flex items-center justify-between border-b-2 border-[#2A2A32] pb-3">
              <h2 className="text-lg font-black">发起年度动画大赏</h2>
              <button type="button" onClick={() => setCreating(false)} className="px-2 py-1 text-sm font-bold text-[#9CA3AF] hover:text-white">
                ✕
              </button>
            </div>

            {error && <p role="alert" className="mt-3 border-2 border-[#FF2A54] bg-[#0E0E11] p-3 text-xs font-bold text-[#FF2A54]">{error}</p>}

            <div className="mt-4 space-y-4">
              <label className="block text-xs font-bold text-[#9CA3AF]">
                活动名称
                <input required maxLength={100} className="mt-1.5 min-h-11 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white focus:border-[#D4FF00]" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-[#9CA3AF]">
                  年份
                  <input required type="number" min={1960} max={2200} className="mt-1.5 min-h-11 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white focus:border-[#D4FF00]" value={awardYear} onChange={(e) => setAwardYear(Number(e.target.value))} />
                </label>
                <label className="block text-xs font-bold text-[#9CA3AF]">
                  提名截止时间
                  <input required type="datetime-local" className="mt-1.5 min-h-11 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white focus:border-[#D4FF00]" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-[#9CA3AF]">
                  参与范围
                  <select className="mt-1.5 min-h-11 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white" value={accessMode} onChange={(e) => setAccessMode(e.target.value)}>
                    <option value="LINK">持链接登录即可参与</option>
                    <option value="APPROVAL">组织者审核加入</option>
                  </select>
                </label>
                <label className="block text-xs font-bold text-[#9CA3AF]">
                  提名方式
                  <select className="mt-1.5 min-h-11 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white" value={nominationMode} onChange={(e) => setNominationMode(e.target.value)}>
                    <option value="ASSISTED">群友互助（可复用候选）</option>
                    <option value="INDEPENDENT">独立匿名提名</option>
                  </select>
                </label>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#9CA3AF]">选择奖项（已选 {selected.length} 项）</span>
                  <div className="flex gap-1.5">
                    {PRESETS.map((preset) => (
                      <button key={preset.id} type="button" onClick={() => setSelected(preset.ids)} className="border border-[#2A2A32] bg-[#0E0E11] px-2.5 py-1 font-bold text-white hover:border-[#D4FF00] hover:text-[#D4FF00]">
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-2 max-h-60 space-y-1 overflow-y-auto border-2 border-[#2A2A32] bg-[#0E0E11] p-2">
                  {AWARD_TEMPLATE.map((a) => (
                    <label key={a.id} className="flex cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-xs hover:bg-[#18181D]">
                      <span className="flex items-center gap-2.5 font-bold text-white">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[#D4FF00]"
                          checked={selected.includes(a.id)}
                          onChange={(e) => setSelected((old) => (e.target.checked ? [...old, a.id] : old.filter((id) => id !== a.id)))}
                        />
                        {a.title}
                      </span>
                      <span className="text-[11px] text-[#6B7280]">{a.category}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-2 border-t-2 border-[#2A2A32] pt-4">
              <button type="submit" disabled={busy || !selected.length} className="street-btn-acid flex-1 py-2.5 text-sm font-black disabled:opacity-40">
                {busy ? "创建中…" : "创建并进入提名册"}
              </button>
              <button type="button" disabled={busy} onClick={() => setCreating(false)} className="border-2 border-[#2A2A32] px-4 py-2.5 text-sm font-bold text-[#9CA3AF]">
                取消
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
