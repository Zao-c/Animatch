"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { AnimeCover } from "./AnimeCover";
import { MatchCardFrame } from "./MatchCardFrame";
import { AppButton } from "./ui/AppButton";

type MatchMode = "personal" | "season" | "music";

export function MatchWorkspace({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[90rem]">{children}</div>;
}

export function MatchHeading({ mode, title, context, backHref, description, tools, children }: {
  mode: MatchMode; title: string; context?: ReactNode; backHref: string;
  description: string; tools?: ReactNode; children?: ReactNode;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const menus = toolbar.current;
    if (!menus) return;
    const openMenus = () => menus.querySelectorAll<HTMLDetailsElement>(":scope > details[open]");
    const closeOutside = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      openMenus().forEach(menu => {
        if (!menu.contains(target)) menu.open = false;
      });
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      openMenus().forEach(menu => {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      });
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return <header className="mb-2 border-b border-white/[0.08] pb-2">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full border px-2.5 py-1 font-semibold ${mode === "season" ? "border-amber-400/25 bg-amber-400/10 text-amber-200" : "border-white/15 bg-white/[0.06] text-zinc-200"}`}>{mode === "season" ? "赛季投票" : mode === "music" ? "音乐对决" : "个人自由对决"}</span>
        <h1 className="max-w-full truncate text-base font-bold text-white sm:max-w-md sm:text-lg" title={title}>{title}</h1>
        {context}
      </div>
      <div ref={toolbar} className="relative flex min-w-0 max-w-full flex-wrap items-center gap-2">
      {tools}
      <Link className="inline-flex min-h-11 items-center px-2 text-sm text-zinc-300 hover:text-white" href={backHref}>{mode === "season" ? "返回赛季" : mode === "music" ? "返回曲单" : "返回番组"} →</Link>
      <details><summary className="flex min-h-11 cursor-pointer items-center text-xs text-zinc-400 hover:text-zinc-200">玩法说明</summary><p className="absolute right-0 top-full z-30 mt-1 w-64 max-w-full rounded-xl border border-white/10 bg-[#181b21] p-3 text-sm leading-6 text-zinc-200 shadow-xl">{description}</p></details>
      </div>
    </div>
    {children}
  </header>;
}

export function MatchArena({ left, right, mode = "personal" }: { left: ReactNode; right: ReactNode; mode?: MatchMode }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)] items-stretch gap-1 sm:grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] sm:gap-3">
    {left}
    <div aria-hidden="true" className="flex items-center justify-center"><span className={`text-xs font-black sm:text-lg ${mode === "season" ? "text-amber-200" : "text-zinc-500"}`}>VS</span></div>
    {right}
  </div>;
}

export function MatchChoiceCard({ title, src, secondarySrc, fallbackSrcs, animeId, fit, side, actionLabel, mode = "personal", disabled, highlighted, onPick, details, className = "" }: {
  title: string; src?: string | null; secondarySrc?: string | null; fallbackSrcs?: readonly string[]; animeId: string;
  fit?: "cover" | "contain"; side: "left" | "right"; mode?: MatchMode;
  disabled: boolean; highlighted?: boolean; onPick: () => void; details?: ReactNode; className?: string; actionLabel?: string;
}) {
  return <MatchCardFrame title={title} side={side} disabled={disabled} onPick={onPick} actionLabel={actionLabel} mode={mode} highlighted={highlighted} className={className}
    artwork={<AnimeCover src={src} secondarySrc={secondarySrc} fallbackSrcs={fallbackSrcs} animeId={animeId} title={title} size="lg" fit={fit} loading="eager" warm className="!h-full !max-h-none !aspect-auto rounded-none border-0" />}
    afterAction={<details className="relative text-xs text-zinc-400"><summary className="flex min-h-11 cursor-pointer items-center justify-center hover:text-zinc-200">作品详情</summary><div className="mt-1 break-words rounded-xl border border-white/15 bg-[#181b21] p-3 text-sm leading-6 text-zinc-200"><p className="mb-2 font-semibold text-white">{title}</p>{details}</div></details>}
  />;
}

export function MatchActionBar({ children, columnsClassName = "grid-cols-2", hint }: { children: ReactNode; columnsClassName?: string; hint?: string }) {
  return <section aria-label="其他对决操作" className="mt-3 rounded-xl border border-white/[0.08] bg-[#14161b] p-2 sm:p-3">
    <div className={"grid gap-2 " + columnsClassName}>{children}</div>
    {hint && <details className="px-1 text-xs leading-5 text-zinc-400"><summary className="min-h-9 cursor-pointer py-2 hover:text-zinc-200">跳过和没看过的区别</summary><p className="pb-2">{hint}</p></details>}
  </section>;
}

export function MatchActions({ disabled, onSkip, onUnseen, onDraw, hint }: {
  disabled: boolean; onSkip: () => void; onUnseen: (side: "LEFT_UNSEEN" | "RIGHT_UNSEEN" | "BOTH_UNSEEN") => void;
  onDraw?: () => void; hint: string;
}) {
  return <section aria-label="其他对决操作" className="mt-2 rounded-xl border border-white/[0.08] bg-[#14161b] p-2 sm:mt-3 sm:p-3">
    <div className="grid grid-cols-2 gap-1.5 sm:gap-2 lg:grid-cols-5">
      {onDraw && <AppButton disabled={disabled} onClick={onDraw} variant="ghost" size="sm" className="!min-h-9 text-xs sm:!min-h-11 sm:text-sm"><kbd className="hidden sm:inline">↑</kbd><span className="sm:ml-2">差不多</span></AppButton>}
      <AppButton disabled={disabled} onClick={onSkip} variant="ghost" size="sm" className={`!min-h-9 text-xs sm:!min-h-11 sm:text-sm ${onDraw ? "" : "col-span-2 lg:col-span-2"}`}><kbd className="hidden sm:inline">↓</kbd><span className="sm:ml-2">跳过 / 换一组</span></AppButton>
      <div className="col-span-2 grid grid-cols-3 gap-1.5 sm:gap-2 lg:col-span-3">
        <AppButton disabled={disabled} onClick={() => onUnseen("LEFT_UNSEEN")} variant="quiet" size="sm" className="!min-h-9 !px-1.5 text-[11px] sm:!min-h-11 sm:!px-3 sm:text-sm"><kbd className="hidden sm:inline">1</kbd><span className="sm:ml-2">左没看过</span></AppButton>
        <AppButton disabled={disabled} onClick={() => onUnseen("BOTH_UNSEEN")} variant="quiet" size="sm" className="!min-h-9 !px-1.5 text-[11px] sm:!min-h-11 sm:!px-3 sm:text-sm"><kbd className="hidden sm:inline">0</kbd><span className="sm:ml-2">都没看过</span></AppButton>
        <AppButton disabled={disabled} onClick={() => onUnseen("RIGHT_UNSEEN")} variant="quiet" size="sm" className="!min-h-9 !px-1.5 text-[11px] sm:!min-h-11 sm:!px-3 sm:text-sm"><kbd className="hidden sm:inline">2</kbd><span className="sm:ml-2">右没看过</span></AppButton>
      </div>
    </div>
    {hint && <details className="hidden px-1 text-xs leading-5 text-zinc-400 sm:block"><summary className="min-h-9 cursor-pointer py-2 hover:text-zinc-200">跳过和没看过的区别</summary><p className="pb-2">{hint}</p></details>}
  </section>;
}
