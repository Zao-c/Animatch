"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useMemo, useState } from "react";
import { AWARD_TEMPLATE, CEREMONY_STATUS } from "@/lib/award-nominations";
import { getAwardNote, getCategoryTheme } from "@/lib/award-editorial";
import { CeremonyWorkspace } from "@/components/awards/CeremonyWorkspace";

type ActiveEvent = {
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

const CATEGORIES = [...new Set(AWARD_TEMPLATE.map((a) => a.category))];

export function AwardsShowcase({
  signedIn,
  username,
  isOwner,
  activeEvent,
  heroPosters
}: {
  signedIn: boolean;
  username: string | null;
  isOwner: boolean;
  activeEvent: ActiveEvent | null;
  heroPosters: HeroPoster[];
}) {
  const year = activeEvent?.year ?? 2026;
  const [activeCategory, setActiveCategory] = useState<string>("全部");

  const posterRows = useMemo(() => {
    const base = heroPosters.length ? heroPosters : [];
    const r1 = base.filter((_, i) => i % 3 === 0);
    const r2 = base.filter((_, i) => i % 3 === 1);
    const r3 = base.filter((_, i) => i % 3 === 2);
    return [r1, r2, r3].map((row) => (row.length ? [...row, ...row, ...row] : []));
  }, [heroPosters]);

  const visibleAwards = useMemo(
    () => (activeCategory === "全部" ? AWARD_TEMPLATE : AWARD_TEMPLATE.filter((a) => a.category === activeCategory)),
    [activeCategory]
  );

  function scrollToNomination() {
    const el = document.getElementById("nomination-start");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="street-bg min-h-screen overflow-x-hidden text-white">
      {/* Topbar — Pure Single-Event 2026 Awards Header */}
      <header className="sticky top-0 z-40 border-b-2 border-[#2A2A32] bg-[#0E0E11]/95">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/awards" className="flex items-center gap-2.5">
              <span className="street-skew inline-flex h-8 w-8 items-center justify-center bg-[#D4FF00] text-sm font-black text-black">
                <span className="street-unskew">賞</span>
              </span>
              <span className="text-base font-black tracking-tight text-white">
                ANIMATCH <span className="text-[#D4FF00]">{year} AWARDS</span>
              </span>
            </Link>
            <span className="hidden h-4 w-px bg-[#2A2A32] sm:inline-block" />
            <Link href="/" className="hidden text-xs font-bold text-[#9CA3AF] hover:text-white sm:inline">
              返回对决主站
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {activeEvent && (
              <>
                <Link
                  href={`/ceremonies/${activeEvent.id}/results`}
                  className="hidden border border-[#2A2A32] bg-[#18181D] px-3 py-1.5 text-xs font-bold text-white hover:border-[#D4FF00] sm:inline-block"
                >
                  获奖总览
                </Link>
                {isOwner && (
                  <Link
                    href={`/ceremonies/${activeEvent.id}/host`}
                    className="border border-[#FF2A54] bg-[#18181D] px-3 py-1.5 text-xs font-extrabold text-[#FF2A54] hover:bg-[#FF2A54] hover:text-white"
                  >
                    导播台
                  </Link>
                )}
              </>
            )}
            {signedIn ? (
              <span className="font-mono text-xs font-bold text-[#9CA3AF]">@{username}</span>
            ) : (
              <Link href="/login?next=%2Fawards" className="street-btn-acid px-4 py-1.5 text-xs font-black">
                登录参与提名
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero: Pure 2026 Bangumi Anime Tilted Poster Wall */}
      <section className="relative overflow-hidden border-b-2 border-[#2A2A32] bg-[#0E0E11]">
        {posterRows[0].length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-24 -inset-y-16 flex flex-col justify-center gap-3 opacity-70"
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

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: "linear-gradient(90deg, rgba(14,14,17,0.95) 0%, rgba(14,14,17,0.85) 46%, rgba(14,14,17,0.50) 100%)"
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

        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-3">
              <span className="street-skew inline-block bg-[#FF2A54] px-3 py-1 text-xs font-black tracking-wide text-white shadow-[3px_3px_0_#000000]">
                <span className="street-unskew">
                  {activeEvent ? `朋友内部特刊 · ${CEREMONY_STATUS[activeEvent.status] ?? "提名开启"}` : "朋友内部特刊"}
                </span>
              </span>
              <span className="street-num text-xs font-bold tracking-widest text-[#D4FF00]">
                ANIMATCH {year} SPECIAL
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

            <p className="mt-4 max-w-lg text-base font-medium leading-7 text-zinc-200 sm:text-lg">
              这一年追过的 2026 新番、角色、OP/ED 与神回，在这里给它们留一个正式席位。
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              {signedIn && activeEvent ? (
                <button
                  type="button"
                  onClick={scrollToNomination}
                  className="street-btn-acid street-clip inline-flex items-center gap-2 px-7 py-3.5 text-base font-black"
                >
                  立刻开始提名 ↓
                </button>
              ) : (
                <Link
                  href="/login?next=%2Fawards"
                  className="street-btn-acid street-clip inline-flex items-center gap-2 px-7 py-3.5 text-base font-black"
                >
                  登录并开始提名 →
                </Link>
              )}

              {activeEvent && (activeEvent.status === "LIVE" || activeEvent.status === "PUBLISHED") && (
                <Link
                  href={`/ceremonies/${activeEvent.id}/live`}
                  className="street-btn-magenta px-6 py-3.5 text-sm font-black"
                >
                  进入决选现场 →
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Industrial Ticker */}
      <div className="overflow-hidden border-b-2 border-[#000000] bg-[#D4FF00] py-2 text-black">
        <div className="street-ticker street-num flex w-max gap-8 text-sm font-black tracking-widest">
          {Array.from({ length: 8 }).map((_, i) => (
            <span key={i}>
              {"///"} {year} ANIME AWARDS {"///"} NOW VOTING {"///"} 2026 NEW ANIME &amp; OP/ED {"///"} ANIMATCH SPECIAL
            </span>
          ))}
        </div>
      </div>

      {/* Direct Single-Event Body */}
      <div id="nomination-start">
        {signedIn && activeEvent ? (
          <CeremonyWorkspace ceremonyId={activeEvent.id} embedded />
        ) : (
          <main className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-24 pt-10 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#D4FF00] bg-[#18181D] p-5">
              <div>
                <p className="text-base font-black text-white">点击任意奖项卡片，登录后即可直接锁定你的 2026 年度席位</p>
                <p className="mt-1 text-xs text-[#9CA3AF]">支持 2026 新番一键点选、2026 OP/ED 原地试听与生成个人年度海报。</p>
              </div>
              <Link href="/login?next=%2Fawards" className="street-btn-acid px-5 py-2.5 text-sm font-black">
                登录 / 注册 →
              </Link>
            </div>

            <div className="flex flex-wrap gap-2">
              {["全部", ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`border-2 px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                    activeCategory === cat
                      ? "border-[#D4FF00] bg-[#D4FF00] text-black"
                      : "border-[#2A2A32] bg-[#18181D] text-[#9CA3AF] hover:border-white hover:text-white"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleAwards.map((award, idx) => {
                const theme = getCategoryTheme(award.category);
                return (
                  <Link
                    key={award.id}
                    href="/login?next=%2Fawards"
                    className="street-card-invert street-clip relative block overflow-hidden p-5"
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
                  </Link>
                );
              })}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
