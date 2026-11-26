"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useMemo } from "react";
import { CEREMONY_STATUS } from "@/lib/award-nominations";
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

  const gridPosters = useMemo(() => {
    if (!heroPosters.length) return [];
    const out = [...heroPosters];
    while (out.length < 24) out.push(...heroPosters);
    return out.slice(0, 24);
  }, [heroPosters]);

  function scrollToNomination() {
    const el = document.getElementById("nomination-start");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="street-bg min-h-screen overflow-x-clip text-white">
      {/* Topbar — Non-sticky so CeremonyWorkspace progress bar owns sticky top-0 without occlusion */}
      <header className="border-b-2 border-[#2A2A32] bg-[#0E0E11]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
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
              <Link href="/login?next=%2Fawards" className="street-btn-acid whitespace-nowrap px-3.5 py-1.5 text-xs font-black">
                登录参与提名
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero: Pure 2026 Bangumi Anime Tilted Poster Wall (Static GPU-safe mosaic) */}
      <section className="relative overflow-hidden border-b-2 border-[#2A2A32] bg-[#0E0E11]">
        {gridPosters.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-65"
          >
            <div
              className="grid w-[125%] min-w-[960px] shrink-0 grid-cols-6 gap-3 sm:grid-cols-8"
              style={{ transform: "rotate(-6deg)" }}
            >
              {gridPosters.map((poster, pIdx) => (
                <div key={`${poster.id}-${pIdx}`} className="aspect-[2/3] w-full overflow-hidden bg-[#18181D]">
                  <img
                    src={poster.coverUrl}
                    alt=""
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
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
              {activeEvent && (
                <button
                  type="button"
                  onClick={scrollToNomination}
                  className="street-btn-acid street-clip inline-flex items-center gap-2 px-7 py-3.5 text-base font-black"
                >
                  {signedIn ? "立刻开始提名 ↓" : "免登录直接开排 ↓"}
                </button>
              )}
              {!signedIn && (
                <Link
                  href="/login?next=%2Fawards"
                  className="border-2 border-white bg-[#18181D] px-5 py-3.5 text-sm font-black text-white hover:border-[#D4FF00] hover:text-[#D4FF00]"
                >
                  登录提交 / 同步进度 →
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

      {/* Full-Width Industrial Ticker (Static) */}
      <div className="overflow-hidden border-b-2 border-[#000000] bg-[#D4FF00] py-2 text-black">
        <div className="street-num flex w-max gap-8 whitespace-nowrap px-4 text-sm font-black tracking-widest">
          {Array.from({ length: 6 }).map((_, i) => (
            <span key={i}>
              {"///"} {year} ANIME AWARDS {"///"} NOW VOTING {"///"} 2026 NEW ANIME &amp; OP/ED {"///"} ANIMATCH SPECIAL
            </span>
          ))}
        </div>
      </div>

      {/* Direct Single-Event Body (Open for both guests and signed-in users!) */}
      <div id="nomination-start">
        {activeEvent ? (
          <CeremonyWorkspace ceremonyId={activeEvent.id} embedded signedIn={signedIn} />
        ) : (
          <main className="mx-auto w-full max-w-6xl px-4 py-16 text-center text-sm text-[#9CA3AF]">
            暂无进行中的年度动画大赏活动。
          </main>
        )}
      </div>
    </div>
  );
}
