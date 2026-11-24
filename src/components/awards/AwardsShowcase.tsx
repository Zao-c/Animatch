"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppButton, appButtonClasses } from "@/components/ui/AppButton";
import { AWARD_TEMPLATE, CEREMONY_STATUS } from "@/lib/award-nominations";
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
          description: "评选本年度喜爱的动画。每项最多提名 3 位候选，不了解的奖项可跳过。",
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
      {/* Standalone Awards Topbar (detached from Match nav) */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0c0d10]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/awards" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/30 bg-amber-200/10 text-xs font-semibold text-amber-200">
                賞
              </span>
              <span className="text-base font-semibold tracking-tight text-white">
                AniMatch 年度动画大赏
              </span>
            </Link>
            <Link href="/" className="hidden text-xs text-zinc-500 hover:text-zinc-200 sm:inline">
              返回对决主站
            </Link>
          </div>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <span className="hidden text-xs text-zinc-400 sm:inline">@{username}</span>
            ) : (
              <Link href="/login?next=%2Fawards" className={appButtonClasses({ variant: "ghost", size: "sm" })}>
                登录 / 注册
              </Link>
            )}
            <AppButton
              variant="primary"
              size="sm"
              onClick={() => {
                if (!signedIn) window.location.assign("/login?next=%2Fawards");
                else setCreating(true);
              }}
            >
              发起大赏
            </AppButton>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-10 px-4 pb-24 pt-8 sm:px-6">
        {/* Hero */}
        <section className="rounded-3xl border border-amber-200/20 bg-gradient-to-b from-[#171920] to-[#111318] p-6 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-[0.2em] text-amber-200/90">
                ANNUAL ANIME AWARDS · {year}
              </p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                属于你们的年度动画大赏
              </h1>
              <p className="mt-3 text-sm leading-6 text-zinc-400 sm:text-base">
                发一个链接给同好，先征集提名，再公开决选投票，留下一份年度荣誉殿堂。
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <AppButton
                variant="primary"
                size="lg"
                onClick={() => {
                  if (!signedIn) window.location.assign("/login?next=%2Fawards");
                  else setCreating(true);
                }}
              >
                发起 {year} 年度大赏
              </AppButton>
              <Link href="/ceremonies" className={appButtonClasses({ variant: "secondary", size: "lg" })}>
                完整活动管理
              </Link>
            </div>
          </div>

          <ol className="mt-8 grid gap-3 border-t border-white/[0.08] pt-6 sm:grid-cols-3">
            {[
              { no: "01", title: "征集提名", desc: "按奖项填写心头好，支持关联 Bangumi 资料与群友互助。" },
              { no: "02", title: "公布入围 · 决选", desc: "整理最终入围名单，发链接邀请群友投票选出获奖者。" },
              { no: "03", title: "年度荣誉殿堂", desc: "揭晓每项桂冠与票数记录，生成可分享的年度奖单。" }
            ].map((step) => (
              <li key={step.no} className="rounded-2xl border border-white/[0.06] bg-[#0c0d10]/60 p-4">
                <span className="font-mono text-xs text-amber-200">{step.no}</span>
                <h2 className="mt-1.5 text-sm font-semibold text-white">{step.title}</h2>
                <p className="mt-1 text-xs leading-5 text-zinc-400">{step.desc}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Active / Past Ceremonies */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-white">
              {signedIn ? "我的与公开大赏" : "近期大赏"}
            </h2>
            <span className="text-xs text-zinc-500">{ceremonies.length} 场活动</span>
          </div>

          {ceremonies.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ceremonies.map((event) => {
                const isDone = event.status === "COMPLETED";
                const isLive = event.status === "LIVE" || event.status === "PUBLISHED";
                const targetHref = isDone ? `/ceremonies/${event.id}/results` : isLive ? `/ceremonies/${event.id}/live` : `/ceremonies/${event.id}`;
                const ctaLabel = isDone ? "查看荣誉殿堂 →" : isLive ? "进入决选现场 →" : "进入提名册 →";
                return (
                  <Link
                    key={event.id}
                    href={targetHref}
                    className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#14161b] p-5 transition-colors hover:border-amber-200/35 hover:bg-[#181b22]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="rounded-md border border-amber-200/25 bg-amber-200/10 px-2 py-0.5 text-amber-200">
                          {CEREMONY_STATUS[event.status] ?? event.status}
                        </span>
                        <span className="font-mono text-zinc-500">{event.year}</span>
                      </div>
                      <h3 className="mt-3 text-lg font-semibold text-white group-hover:text-amber-100">
                        {event.title}
                      </h3>
                      <p className="mt-2 text-xs text-zinc-400">
                        提名截止 {new Date(event.deadline).toLocaleDateString("zh-CN")}
                      </p>
                    </div>
                    <p className="mt-5 text-xs font-medium text-amber-200/90">{ctaLabel}</p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#14161b]/50 p-8 text-center">
              <p className="text-sm text-zinc-300">
                {signedIn ? "还没有参与的年度大赏，现在发起一届，把链接发给朋友一起提名。" : "登录后可发起你自己的年度动画大赏，或通过群友分享的链接直接参与。"}
              </p>
            </div>
          )}
        </section>

        {/* Steam-Awards-style Category Wall */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">本届可选奖项</h2>
              <p className="mt-1 text-xs text-zinc-400">发起时可自由增删，涵盖作品、角色、声优、作画与二次元趣味奖项。</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["全部", ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                    activeCategory === cat
                      ? "border-amber-200/35 bg-amber-200/10 text-amber-100"
                      : "border-white/[0.08] bg-[#14161b] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {visibleAwards.map((award, idx) => (
              <article
                key={award.id}
                className="rounded-xl border border-white/[0.08] bg-[#14161b] p-4"
              >
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>{award.category}</span>
                  <span className="font-mono">{String(idx + 1).padStart(2, "0")}</span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-zinc-100">{award.title}</h3>
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* Quick Create Drawer */}
      {creating && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm" onClick={() => setCreating(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-white/10 bg-[#14161b] p-5 sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">发起年度动画大赏</h2>
              <button type="button" onClick={() => setCreating(false)} className="rounded-lg px-2 py-1 text-zinc-400 hover:text-white">
                ✕
              </button>
            </div>

            {error && <p role="alert" className="mt-3 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-200">{error}</p>}

            <div className="mt-4 space-y-4">
              <label className="block text-xs text-zinc-400">
                活动名称
                <input required maxLength={100} className="anime-field mt-1.5" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-zinc-400">
                  年份
                  <input required type="number" min={1960} max={2200} className="anime-field mt-1.5" value={awardYear} onChange={(e) => setAwardYear(Number(e.target.value))} />
                </label>
                <label className="block text-xs text-zinc-400">
                  提名截止时间
                  <input required type="datetime-local" className="anime-field mt-1.5" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-zinc-400">
                  参与范围
                  <select className="anime-field mt-1.5" value={accessMode} onChange={(e) => setAccessMode(e.target.value)}>
                    <option value="LINK">持链接登录即可参与</option>
                    <option value="APPROVAL">组织者审核加入</option>
                  </select>
                </label>
                <label className="block text-xs text-zinc-400">
                  提名方式
                  <select className="anime-field mt-1.5" value={nominationMode} onChange={(e) => setNominationMode(e.target.value)}>
                    <option value="ASSISTED">群友互助（可复用候选）</option>
                    <option value="INDEPENDENT">独立匿名提名</option>
                  </select>
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">选择奖项（已选 {selected.length} 项）</span>
                  <div className="flex gap-1.5">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelected(preset.ids)}
                        className="rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-white/25 hover:text-white"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0f1115] p-2">
                  {AWARD_TEMPLATE.map((a) => (
                    <label key={a.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/[0.04]">
                      <span className="flex items-center gap-2 text-zinc-200">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 accent-amber-300"
                          checked={selected.includes(a.id)}
                          onChange={(e) =>
                            setSelected((old) => (e.target.checked ? [...old, a.id] : old.filter((id) => id !== a.id)))
                          }
                        />
                        {a.title}
                      </span>
                      <span className="text-[11px] text-zinc-500">{a.category}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-2 border-t border-white/10 pt-4">
              <AppButton type="submit" variant="primary" className="flex-1" disabled={busy || !selected.length}>
                {busy ? "创建中…" : "创建并获取邀请链接"}
              </AppButton>
              <AppButton type="button" variant="secondary" disabled={busy} onClick={() => setCreating(false)}>
                取消
              </AppButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
