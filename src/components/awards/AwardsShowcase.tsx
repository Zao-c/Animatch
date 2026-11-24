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
    <div className="min-h-screen bg-[#f6f3ec] text-[#171614] selection:bg-[#b93a32] selection:text-white">
      {/* Editorial Topbar */}
      <header className="sticky top-0 z-40 border-b border-[#171614]/15 bg-[#f6f3ec]/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/awards" className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 items-center justify-center border border-[#b93a32] text-xs font-bold text-[#b93a32]">
                賞
              </span>
              <span className="text-sm font-bold tracking-tight text-[#171614] sm:text-base">
                AniMatch 年度动画大赏
              </span>
            </Link>
            <span className="hidden h-4 w-px bg-[#171614]/15 sm:inline-block" />
            <Link href="/" className="hidden text-xs text-[#57534e] transition-colors hover:text-[#171614] sm:inline">
              返回对决主站
            </Link>
          </div>
          <div className="flex items-center gap-3">
            {signedIn ? (
              <span className="hidden font-mono text-xs text-[#57534e] sm:inline">@{username}</span>
            ) : (
              <Link href="/login?next=%2Fawards" className="text-xs font-medium text-[#57534e] hover:text-[#171614]">
                登录 / 注册
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                if (!signedIn) window.location.assign("/login?next=%2Fawards");
                else setCreating(true);
              }}
              className="rounded-sm bg-[#171614] px-4 py-2 text-xs font-medium text-[#f6f3ec] transition-colors hover:bg-[#b93a32]"
            >
              发起大赏
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-12 px-4 pb-24 pt-8 sm:px-6">
        {/* Magazine Cover Masthead */}
        <section className="border-y-2 border-[#171614] py-8 sm:py-10">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-end">
            <div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-xs tracking-widest text-[#57534e]">
                <span className="font-bold text-[#b93a32]">SPECIAL ISSUE · {year}</span>
                <span>/</span>
                <span>ANNUAL ANIME AWARDS</span>
              </div>
              <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#171614] sm:text-6xl">
                {year} 年度动画大赏
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-7 text-[#57534e] sm:text-base">
                面向同好与社群的年度评选特刊。发一个链接给朋友，依次完成征集提名、整理入围与决选投票，留存属于你们这一年的动画记录。
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!signedIn) window.location.assign("/login?next=%2Fawards");
                    else setCreating(true);
                  }}
                  className="rounded-sm bg-[#171614] px-6 py-3 text-sm font-medium text-[#f6f3ec] transition-colors hover:bg-[#b93a32]"
                >
                  发起 {year} 年度大赏
                </button>
                <Link
                  href="/ceremonies"
                  className="rounded-sm border border-[#171614]/25 bg-[#fffdf9] px-5 py-3 text-sm font-medium text-[#171614] transition-colors hover:border-[#171614]"
                >
                  活动管理列表
                </Link>
              </div>
            </div>

            <ol className="space-y-2.5 border-t border-[#171614]/15 pt-5 text-xs lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              {[
                { no: "01", title: "征集提名", desc: "按奖项自由提名，支持 Bangumi 检索" },
                { no: "02", title: "确认入围", desc: "整理并合并重复候选，公布入围名单" },
                { no: "03", title: "决选与归档", desc: "现场或链接投票，生成年度获奖总览" }
              ].map((step) => (
                <li key={step.no} className="flex items-start gap-3">
                  <span className="font-mono text-sm font-bold text-[#b93a32]">{step.no}</span>
                  <div>
                    <p className="font-semibold text-[#171614]">{step.title}</p>
                    <p className="mt-0.5 text-[#57534e]">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Active / Past Ceremonies */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-[#171614]/15 pb-3">
            <h2 className="text-lg font-bold tracking-tight text-[#171614]">
              {signedIn ? "进行中与往期大赏" : "公开大赏"}
            </h2>
            <span className="font-mono text-xs text-[#57534e]">{ceremonies.length} ISSUES</span>
          </div>

          {ceremonies.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ceremonies.map((event) => {
                const isDone = event.status === "COMPLETED";
                const isLive = event.status === "LIVE" || event.status === "PUBLISHED";
                const targetHref = isDone ? `/ceremonies/${event.id}/results` : isLive ? `/ceremonies/${event.id}/live` : `/ceremonies/${event.id}`;
                const ctaLabel = isDone ? "查看获奖总览 →" : isLive ? "进入决选投票 →" : "进入提名册 →";
                return (
                  <Link
                    key={event.id}
                    href={targetHref}
                    className="group flex flex-col justify-between border border-[#171614]/15 bg-[#fffdf9] p-5 transition-colors hover:border-[#171614]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="border border-[#b93a32]/40 bg-[#f9e7e5] px-2 py-0.5 font-medium text-[#8f2822]">
                          {CEREMONY_STATUS[event.status] ?? event.status}
                        </span>
                        <span className="font-mono text-[#8a847b]">{event.year}</span>
                      </div>
                      <h3 className="mt-3 text-lg font-bold text-[#171614] group-hover:text-[#b93a32]">
                        {event.title}
                      </h3>
                      <p className="mt-2 font-mono text-xs text-[#57534e]">
                        截止 {new Date(event.deadline).toLocaleDateString("zh-CN")}
                      </p>
                    </div>
                    <p className="mt-6 border-t border-[#171614]/10 pt-3 text-xs font-semibold text-[#171614]">
                      {ctaLabel}
                    </p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="border border-dashed border-[#171614]/25 bg-[#fffdf9]/60 p-8 text-center">
              <p className="text-sm text-[#57534e]">
                {signedIn ? "还没有大赏记录。点击右上角「发起大赏」即可生成邀请链接。" : "登录后可发起年度动画大赏，或直接打开群友分享的活动链接参与。"}
              </p>
            </div>
          )}
        </section>

        {/* Award Index Preview */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#171614]/15 pb-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#171614]">奖项目录预览</h2>
              <p className="mt-1 text-xs text-[#57534e]">发起活动时可按需勾选奖项，支持精简版或完整版。</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["全部", ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`border px-3 py-1.5 text-xs transition-colors ${
                    activeCategory === cat
                      ? "border-[#171614] bg-[#171614] text-[#f6f3ec]"
                      : "border-[#171614]/15 bg-[#fffdf9] text-[#57534e] hover:border-[#171614] hover:text-[#171614]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleAwards.map((award, idx) => {
              const theme = getCategoryTheme(award.category);
              return (
                <article
                  key={award.id}
                  className="border border-[#171614]/12 bg-[#fffdf9] p-4"
                  style={{ borderLeftWidth: 4, borderLeftColor: theme.accent }}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium" style={{ color: theme.accent }}>
                      {award.category} · {theme.en}
                    </span>
                    <span className="font-mono text-[#8a847b]">{String(idx + 1).padStart(2, "0")}</span>
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-[#171614]">{award.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-[#57534e]">{getAwardNote(award.title)}</p>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {/* Create Drawer */}
      {creating && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]" onClick={() => setCreating(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-[#171614]/20 bg-[#f6f3ec] p-5 text-[#171614] sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-[#171614]/15 pb-3">
              <h2 className="text-base font-bold">发起年度动画大赏</h2>
              <button type="button" onClick={() => setCreating(false)} className="px-2 py-1 text-sm text-[#57534e] hover:text-[#171614]">
                ✕
              </button>
            </div>

            {error && (
              <p role="alert" className="mt-3 border border-[#b93a32]/40 bg-[#f9e7e5] p-3 text-xs text-[#8f2822]">
                {error}
              </p>
            )}

            <div className="mt-4 space-y-4">
              <label className="block text-xs font-medium text-[#57534e]">
                活动名称
                <input
                  required
                  maxLength={100}
                  className="mt-1.5 min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#fffdf9] px-3 py-2 text-sm text-[#171614] focus:border-[#171614]"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-[#57534e]">
                  年份
                  <input
                    required
                    type="number"
                    min={1960}
                    max={2200}
                    className="mt-1.5 min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#fffdf9] px-3 py-2 text-sm text-[#171614] focus:border-[#171614]"
                    value={awardYear}
                    onChange={(e) => setAwardYear(Number(e.target.value))}
                  />
                </label>
                <label className="block text-xs font-medium text-[#57534e]">
                  提名截止时间
                  <input
                    required
                    type="datetime-local"
                    className="mt-1.5 min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#fffdf9] px-3 py-2 text-sm text-[#171614] focus:border-[#171614]"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-[#57534e]">
                  参与范围
                  <select
                    className="mt-1.5 min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#fffdf9] px-3 py-2 text-sm text-[#171614]"
                    value={accessMode}
                    onChange={(e) => setAccessMode(e.target.value)}
                  >
                    <option value="LINK">持链接登录即可参与</option>
                    <option value="APPROVAL">组织者审核加入</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#57534e]">
                  提名方式
                  <select
                    className="mt-1.5 min-h-10 w-full rounded-none border border-[#171614]/20 bg-[#fffdf9] px-3 py-2 text-sm text-[#171614]"
                    value={nominationMode}
                    onChange={(e) => setNominationMode(e.target.value)}
                  >
                    <option value="ASSISTED">群友互助（可复用候选）</option>
                    <option value="INDEPENDENT">独立匿名提名</option>
                  </select>
                </label>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#57534e]">选择奖项（已选 {selected.length} 项）</span>
                  <div className="flex gap-1.5">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelected(preset.ids)}
                        className="border border-[#171614]/20 bg-[#fffdf9] px-2 py-1 text-[11px] text-[#171614] hover:border-[#171614]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-2 max-h-60 space-y-1 overflow-y-auto border border-[#171614]/15 bg-[#fffdf9] p-2">
                  {AWARD_TEMPLATE.map((a) => (
                    <label key={a.id} className="flex cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-xs hover:bg-[#f6f3ec]">
                      <span className="flex items-center gap-2 text-[#171614]">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 accent-[#b93a32]"
                          checked={selected.includes(a.id)}
                          onChange={(e) =>
                            setSelected((old) => (e.target.checked ? [...old, a.id] : old.filter((id) => id !== a.id)))
                          }
                        />
                        {a.title}
                      </span>
                      <span className="text-[11px] text-[#8a847b]">{a.category}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-2 border-t border-[#171614]/15 pt-4">
              <button
                type="submit"
                disabled={busy || !selected.length}
                className="flex-1 bg-[#171614] px-4 py-2.5 text-sm font-medium text-[#f6f3ec] transition-colors hover:bg-[#b93a32] disabled:opacity-40"
              >
                {busy ? "创建中…" : "创建并进入提名册"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setCreating(false)}
                className="border border-[#171614]/25 bg-[#fffdf9] px-4 py-2.5 text-sm text-[#171614]"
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
