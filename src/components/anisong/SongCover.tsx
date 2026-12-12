"use client";
/* eslint-disable @next/next/no-img-element -- Saved and blob covers may be user-provided. */
import { useEffect, useState } from "react";
import { songCoverCandidates } from "@/lib/anisong/cover-quality";

type Props = { src?: string | null; title: string; className?: string; eager?: boolean; variant?: "thumbnail" | "hero" };
export function SongCover(props: Props) {
  return <SongCoverImage key={[props.src ?? "", props.variant ?? "thumbnail"].join("|")} {...props} />;
}
function SongCoverImage({ src, title, className = "", eager = false, variant = "thumbnail" }: Props) {
  const candidates = songCoverCandidates(src);
  const [failedIndex, setFailedIndex] = useState(0);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const source = candidates[failedIndex] ?? null;
  const hero = variant === "hero";
  useEffect(() => {
    // Native lazy thumbnails may be offscreen. Only start a clock for hero art.
    if (!hero || !eager || !source || naturalSize) return;
    const timer = window.setTimeout(() => {
      setFailedIndex(index => index === failedIndex ? index + 1 : index);
    }, candidates.length > failedIndex + 1 ? 2800 : 10000);
    return () => window.clearTimeout(timer);
  }, [hero, eager, source, naturalSize, candidates.length, failedIndex]);
  const lowRes = hero && naturalSize !== null && Math.min(naturalSize.width, naturalSize.height) < 320;
  return <div className={"relative shrink-0 overflow-hidden rounded-xl border border-white/10 " + (hero ? "flex h-full w-full items-center justify-center bg-[#0c0d10]" : "aspect-square bg-gradient-to-br from-zinc-800 via-[#14161b] to-[#0c0d10]") + " " + className}>
    {source ? <img key={source} src={source} alt={title + " 封面"} loading={eager ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer"
      onLoad={event => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
      onError={() => { setFailedIndex(index => index === failedIndex ? index + 1 : index); setNaturalSize(null); }}
      style={hero && naturalSize ? {
        maxWidth: `min(100%, ${Math.max(96, Math.round(naturalSize.width * 1.25))}px)`,
        maxHeight: `min(100%, ${Math.max(96, Math.round(naturalSize.height * 1.25))}px)`
      } : undefined}
      className={hero ? "relative h-full w-full max-h-full max-w-full object-contain" : "absolute inset-0 h-full w-full object-cover"} /> :
      <div role="img" aria-label={title + " 暂无封面"} className="flex h-full w-full flex-col items-center justify-center gap-2 p-2 text-zinc-400">
        <span aria-hidden className="text-3xl">♪</span>
        <span className="text-center text-[10px] text-slate-400">{src ? "封面加载失败" : "暂无封面"}</span>
      </div>}
    {lowRes && <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-[#0c0d10]/85 px-1.5 py-0.5 text-[10px] text-slate-400">低清封面</span>}
  </div>;
}
