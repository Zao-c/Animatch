"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { getCoverDeliveryCandidates, isProxiedUrl } from "@/lib/image-proxy";
import { forgetCoverSource, loadCoverImage, rememberedCover, retryCoverSources } from "@/lib/cover-loader";

const SIZE_CLASS = { sm: "h-20 w-14", md: "h-36 w-24", lg: "aspect-[2/3] w-full sm:max-h-[420px]" } as const;
type CoverProps = {
  src: string | null | undefined;
  secondarySrc?: string | null;
  fallbackSrcs?: readonly string[];
  title: string;
  size?: "sm" | "md" | "lg";
  fit?: "cover" | "contain" | "cover-top";
  className?: string;
  animeId?: string;
  loading?: "eager" | "lazy";
  warm?: boolean;
};

export function AnimeCover(props: CoverProps) {
  const sources = getCoverDeliveryCandidates(props.src, props.secondarySrc, props.fallbackSrcs);
  const sourceKey = JSON.stringify(sources);
  // Reusing a card for another source must never reuse its success/error state.
  return <CoverImage key={`${props.animeId ?? ""}|${sourceKey}`} {...props} sourceKey={sourceKey} />;
}

function CoverImage({ sourceKey, secondarySrc, title, size = "md", fit = "cover", className = "", animeId, loading = "lazy", warm = false }: CoverProps & { sourceKey: string }) {
  const candidates = useMemo<string[]>(() => JSON.parse(sourceKey), [sourceKey]);
  const directPrimary = candidates[0] && !isProxiedUrl(candidates[0]) ? candidates[0] : undefined;
  const [useDirect, setUseDirect] = useState(Boolean(directPrimary));
  const [imageSrc, setImageSrc] = useState<string | undefined>(() => directPrimary ?? rememberedCover(candidates));
  const [state, setState] = useState<"loading" | "loaded" | "error" | "empty">(candidates.length ? "loading" : "empty");
  const [retryAttempt, setRetryAttempt] = useState(0), [retryToken, setRetryToken] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null), imageRef = useRef<HTMLImageElement>(null);
  const priority = useRef(0);
  const [isNearViewport, setIsNearViewport] = useState(loading === "eager" || Boolean(directPrimary));
  const retry = () => {
    retryCoverSources(candidates);
    setRetryAttempt(0);
    setUseDirect(Boolean(directPrimary));
    setImageSrc(directPrimary ?? undefined);
    setState("loading");
    setRetryToken((n) => n + 1);
  };

  useEffect(() => {
    if (useDirect || loading === "eager" || typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }
    const element = containerRef.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        priority.current = entry.boundingClientRect.top < window.innerHeight && entry.boundingClientRect.bottom > 0 ? 0 : 1;
        setIsNearViewport(entry.isIntersecting);
      }
    }, { rootMargin: "300px" });
    observer.observe(element); return () => observer.disconnect();
  }, [loading, useDirect]);

  useEffect(() => {
    if (useDirect || !isNearViewport || !candidates.length) return;
    const fallbackList = directPrimary ? candidates.filter((u) => u !== directPrimary) : candidates;
    const targetCandidates = fallbackList.length ? fallbackList : candidates;
    const cached = rememberedCover(targetCandidates);
    if (cached) { setImageSrc(cached); setState("loaded"); return; }
    const controller = new AbortController();
    setState("loading");
    void loadCoverImage(targetCandidates, { signal: controller.signal, priority: loading === "eager" || warm ? 0 : priority.current })
      .then((source) => { if (!controller.signal.aborted) { setImageSrc(source); setState("loaded"); } })
      .catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [candidates, directPrimary, isNearViewport, retryToken, loading, warm, useDirect]);

  useEffect(() => {
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth > 0) setState("loaded");
  }, [imageSrc]);

  useEffect(() => {
    if (state !== "error" || !isNearViewport || retryAttempt >= 2) return;
    const timer = window.setTimeout(() => { setRetryAttempt((n) => n + 1); setRetryToken((n) => n + 1); }, 10000 * (retryAttempt + 1));
    return () => window.clearTimeout(timer);
  }, [state, isNearViewport, retryAttempt]);

  useEffect(() => {
    if (state !== "error" || !isNearViewport) return;
    const recover = () => { retryCoverSources(candidates); setRetryToken((n) => n + 1); };
    window.addEventListener("online", recover); window.addEventListener("focus", recover);
    return () => { window.removeEventListener("online", recover); window.removeEventListener("focus", recover); };
  }, [state, isNearViewport, candidates]);

  const shouldShowImage = candidates.length > 0;
  const candidateIndex = imageSrc ? candidates.indexOf(imageSrc) : 0;
  const coverState = candidates.length ? state : "empty";
  const isCoverUnavailable = coverState === "error" || coverState === "empty";
  const imageFitClass =
    fit === "contain"
      ? "object-contain bg-[#0c0d10]"
      : fit === "cover-top"
        ? "object-cover object-top"
        : "object-cover";

  return (
    <div
      ref={containerRef}
      onClickCapture={isCoverUnavailable && candidates.length ? () => retry() : undefined}
      className={`${SIZE_CLASS[size]} relative overflow-hidden rounded-lg border border-white/10 bg-[#14161b] ${className}`}
      data-cover-fit={fit}
      data-cover-state={coverState}
      data-cover-url-present={String(candidates.length > 0)}
      data-cover-candidate-count={candidates.length}
      data-anime-id={animeId ?? ""}
      title={coverState === "empty" ? "暂无封面" : isCoverUnavailable ? "封面加载失败，点击重试" : undefined}
      aria-label={isCoverUnavailable ? `${title}（${coverState === "empty" ? "暂无封面" : "封面暂不可用"}）` : undefined}
    >
      <div className="absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-1 bg-[#14161b] p-3">
        <span className="text-lg font-bold text-zinc-500">
          {title.charAt(0).toUpperCase() || "A"}
        </span>
        {size !== "sm" && isCoverUnavailable && (
          <span className="line-clamp-2 text-center text-[10px] font-medium leading-tight text-zinc-500">
            {title}
          </span>
        )}
      </div>

      {shouldShowImage && (
        <img
          ref={imageRef}
          key={imageSrc ?? "pending"}
          src={imageSrc ?? undefined}
          data-cover-primary-src={candidates[0]}
          data-export-src={imageSrc ?? candidates[0]}
          alt={title}
          loading={loading}
          decoding="async"
          fetchPriority={loading === "eager" || warm ? "high" : "auto"}
          referrerPolicy="no-referrer"
          data-export-secondary-src={secondarySrc ?? undefined}
          data-export-fallback-srcs={JSON.stringify(candidates)}
          data-cover-candidate-index={candidateIndex}
          className={`relative z-10 h-full w-full ${imageFitClass} transition-opacity duration-200 ${
            state === "loaded" ? "opacity-100" : "opacity-0"
          }`}
          onLoad={() => setState("loaded")}
          onError={() => {
            if (useDirect) {
              setUseDirect(false);
              setImageSrc(undefined);
              setState("loading");
              setRetryToken((value) => value + 1);
              return;
            }
            if (imageSrc) {
              forgetCoverSource(imageSrc);
              setImageSrc(undefined);
              setRetryToken((value) => value + 1);
            }
            setState("error");
          }}
        />
      )}
    </div>
  );
}
