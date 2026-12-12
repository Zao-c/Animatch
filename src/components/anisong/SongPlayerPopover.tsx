"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
/** The native top layer escapes both card overflow and modal clipping. */
export function SongPlayerPopover({ label, children }: { label: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    if (!fallback) return;
    const p = panel.current, button = trigger.current;
    if (!p || !button) return;
    const close = () => {
      if (p.hidden) return;
      p.hidden = true;
      button.setAttribute("aria-expanded", "false");
      if (p.contains(document.activeElement)) button.focus();
    };
    const outside = (event: Event) => {
      if (event.target instanceof Node && !p.contains(event.target) && !button.contains(event.target)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !p.hidden) { close(); button.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", close);
    };
  }, [fallback]);
  useEffect(() => {
    const p = panel.current, button = trigger.current;
    if (!p) return;
    if (typeof p.showPopover !== "function") { setFallback(true); return; }
    p.setAttribute("popover", "auto");
    p.removeAttribute("hidden");
    const closeOnResize = () => { if (p.matches(":popover-open")) p.hidePopover(); };
    const syncExpanded = () => {
      const open = p.matches(":popover-open");
      button?.setAttribute("aria-expanded", String(open));
      if (!open && p.contains(document.activeElement)) button?.focus();
    };
    p.addEventListener("toggle", syncExpanded);
    window.addEventListener("resize", closeOnResize);
    return () => {
      window.removeEventListener("resize", closeOnResize);
      p.removeEventListener("toggle", syncExpanded);
      closeOnResize();
    };
  }, []);
  function toggle() {
    const p = panel.current, button = trigger.current;
    if (!p || !button) return;
    if (fallback && !p.hidden) {
      p.hidden = true;
      button.setAttribute("aria-expanded", "false");
      return;
    }
    if (!fallback && p.matches(":popover-open")) { p.hidePopover(); return; }
    const rect = button.getBoundingClientRect();
    const viewportWidth = window.innerWidth, viewportHeight = window.innerHeight;
    const width = Math.max(140, Math.min(320, viewportWidth - 24));
    p.style.width = `${width}px`;
    p.style.maxHeight = `${Math.max(64, Math.min(240, viewportHeight - 24))}px`;
    p.style.left = `${Math.max(12, Math.min(rect.left, viewportWidth - width - 12))}px`;
    p.style.top = "12px";
    if (fallback) {
      p.hidden = false;
      button.setAttribute("aria-expanded", "true");
      p.focus({ preventScroll: true });
    } else p.showPopover();
    // Measure the *actual* content, not a hard-coded 250px assumed dialog height.
    const height = p.getBoundingClientRect().height;
    const above = rect.top - height - 8, below = rect.bottom + 8;
    const top = above >= 12 ? above : below + height <= viewportHeight - 12
      ? below : Math.max(12, Math.min(rect.top, viewportHeight - height - 12));
    p.style.top = `${top}px`;
  }
  const content = <div tabIndex={-1} id={panelId} ref={panel} hidden role="dialog" aria-label={label} className="fixed z-[100] m-0 max-h-60 overflow-y-auto overscroll-contain break-words rounded-xl border border-white/20 bg-[#0c0d10] p-3 text-xs leading-6 text-slate-100 shadow-2xl">{children}</div>;
  return <><button ref={trigger} type="button" onClick={toggle} aria-label={label} aria-haspopup="dialog" aria-controls={panelId} aria-expanded="false" className="min-h-11 min-w-0 max-w-full truncate text-[10px] text-slate-300 hover:text-white">{label.startsWith("音量") ? "音量" : label}</button>
    {fallback ? createPortal(content, document.body) : content}
  </>;
}
