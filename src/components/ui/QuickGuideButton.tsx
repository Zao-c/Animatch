"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GUIDE_ITEMS = [
  {
    title: "两两对决",
    desc: "每次二选一，快速算出个人与社区排名。",
    href: "/pools?view=public",
    action: "去选番组"
  },
  {
    title: "自由 Tier List",
    desc: "直接拖拽分档 S/A/B/C/D，一键导出长图。",
    href: "/tierlists",
    action: "去排榜"
  },
  {
    title: "年度大赏",
    desc: "独立年度提名、决选投票与荣誉殿堂，发链接即可邀请群友。",
    href: "/awards",
    action: "进入大赏"
  },
  {
    title: "年度组合",
    desc: "汇总冬春夏秋四季记录，查看开播到完结的排名变化。",
    href: "/collections",
    action: "看我的四季"
  }
] as const;

export function QuickGuideButton() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    // Move focus into the dialog so keyboard and screen-reader users land here.
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="玩法地图"
        title="玩法地图"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#14161b] text-xs font-semibold text-zinc-400 transition-colors hover:border-white/25 hover:text-white"
      >
        ?
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-guide-title"
            tabIndex={-1}
            className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#14161b] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="quick-guide-title" className="text-base font-semibold text-white">
                玩法地图
              </h2>
              <button
                type="button"
                onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {GUIDE_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f1115] px-3.5 py-3 transition-colors hover:border-white/20 hover:bg-[#191c23]"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs text-zinc-400">{item.desc}</p>
                  </div>
                  <span className="shrink-0 text-xs text-zinc-300">{item.action} →</span>
                </Link>
              ))}
            </div>

            <p className="mt-4 text-xs text-zinc-500">
              游客可直接试玩与排榜；登录后参与赛季并计入社区统计。
            </p>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
