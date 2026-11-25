"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimeCover } from "@/components/AnimeCover";
import { SongCover } from "@/components/anisong/SongCover";
import { SongPlayer } from "@/components/anisong/SongPlayer";
import { KIND_LABELS, type SongTrack } from "@/lib/anisong/types";
import {
  nomineeKey,
  normalizeNomineeText,
  referenceKindForAward,
  referenceUrl,
  type AwardDefinition,
  type Nominee,
  type SuggestedNominee
} from "@/lib/award-nominations";
import { featureRequest } from "@/lib/feature-api";
import type { ReferenceCard } from "@/lib/award-reference-types";

export type MyRankedAnime = {
  animeId: string;
  bgmId: number;
  title: string;
  coverUrl: string | null;
  ranked: boolean;
};

export type AggregatedSongTrack = SongTrack & {
  templateId?: string;
};

export type Songs2026Payload = {
  templateId: string | null;
  title: string;
  tracks: AggregatedSongTrack[];
};

type ItunesSearchResult = {
  reference: {
    id: string;
    country: string;
    title: string;
    artist: string;
    storeUrl: string;
  };
  album: string;
  coverUrl: string | null;
  hasPreview: boolean;
  previewUrl: string | null;
};

type PickerTab = "library" | "itunes" | "anime2026" | "bangumi" | "suggestions";

export function EditorialCandidatePicker({
  ceremonyId,
  award,
  initial,
  myAnime,
  songs2026,
  selected,
  disabled,
  assisted = true,
  accentColor,
  onChoose,
  onManualAdd
}: {
  ceremonyId: string;
  award: AwardDefinition;
  initial: SuggestedNominee[];
  myAnime: MyRankedAnime[];
  songs2026: Songs2026Payload;
  selected: Nominee[];
  disabled: boolean;
  assisted?: boolean;
  accentColor: string;
  onChoose: (candidate: Nominee) => void;
  onManualAdd?: () => void;
}) {
  const kind = referenceKindForAward(award);
  const targetKind = kind ?? "subject";
  const selectedKeys = new Set(selected.map(nomineeKey));
  const isMusicAward = award.category === "音乐" && !award.title.includes("配乐");
  const isBookAward = award.category === "延伸推荐";
  const isSubjectAward = kind === "subject";
  const isCharacterOrPerson = kind === "character" || kind === "person";
  const isSceneAward = kind === null && !isMusicAward;

  const defaultTab: PickerTab = isMusicAward
    ? "library"
    : isBookAward
      ? "bangumi"
      : myAnime.length > 0
        ? "anime2026"
        : "bangumi";

  const [activeTab, setActiveTab] = useState<PickerTab>(defaultTab);
  const [suggestions, setSuggestions] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);

  // Unified single search box + debounce + race guard
  const [query, setQuery] = useState("");
  const [bangumiMode, setBangumiMode] = useState<"name" | "work">("name");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [bgmResults, setBgmResults] = useState<ReferenceCard[]>([]);
  const [itunesResults, setItunesResults] = useState<ItunesSearchResult[]>([]);
  const searchSeqRef = useRef(0);

  // Inline lightweight audio preview for iTunes search results
  const itunesAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingItunesId, setPlayingItunesId] = useState<string | null>(null);

  // Character / Staff drill-down subview
  const [credits, setCredits] = useState<ReferenceCard[] | null>(null);
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceCover, setSourceCover] = useState<string | undefined>();
  const [creditFilter, setCreditFilter] = useState("");
  const [creditPage, setCreditPage] = useState(0);

  // Song library filters
  const defaultSongKind = award.title.includes("OP")
    ? "OP"
    : award.title.includes("ED")
      ? "ED"
      : award.title.includes("私藏")
        ? "INSERT"
        : "ALL";
  const [songKindFilter, setSongKindFilter] = useState<string>(defaultSongKind);
  const [songPage, setSongPage] = useState(0);

  useEffect(() => setSuggestions(initial), [initial]);
  useEffect(() => {
    setSongKindFilter(defaultSongKind);
    setSongPage(0);
  }, [defaultSongKind]);

  useEffect(() => {
    return () => {
      itunesAudioRef.current?.pause();
    };
  }, []);

  // Debounced auto-search when typing >= 2 chars on Bangumi or iTunes tab
  useEffect(() => {
    const q = query.trim();
    if (activeTab !== "bangumi" && activeTab !== "itunes") return;
    if (q.length < 2) {
      setSearchError("");
      if (activeTab === "bangumi") setBgmResults([]);
      if (activeTab === "itunes") setItunesResults([]);
      return;
    }

    const timer = window.setTimeout(() => {
      if (activeTab === "itunes") {
        void runItunesSearch(q);
      } else {
        void runBangumiSearch(q);
      }
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, activeTab, bangumiMode]);

  async function refreshSuggestions() {
    setRefreshing(true);
    try {
      const next = await featureRequest<{ awardId: string; candidates: SuggestedNominee[] }[]>(
        `/api/ceremonies/${ceremonyId}/suggestions`
      );
      setSuggestions(next.find((s) => s.awardId === award.id)?.candidates ?? []);
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  }

  async function runItunesSearch(q: string) {
    const seq = ++searchSeqRef.current;
    setLoading(true);
    setSearchError("");
    try {
      const data = await featureRequest<{ songs: ItunesSearchResult[] }>(
        `/api/ceremonies/${ceremonyId}/itunes?q=${encodeURIComponent(q)}&country=JP`
      );
      if (seq !== searchSeqRef.current) return;
      setItunesResults(data.songs ?? []);
      if (!data.songs?.length) {
        setSearchError("iTunes 未搜到匹配曲目，可尝试日文/英文原名，或点右侧手动填曲。");
      }
    } catch (e) {
      if (seq !== searchSeqRef.current) return;
      setSearchError(e instanceof Error ? e.message : "iTunes 检索失败");
    } finally {
      if (seq === searchSeqRef.current) setLoading(false);
    }
  }

  async function runBangumiSearch(q: string) {
    const seq = ++searchSeqRef.current;
    setLoading(true);
    setSearchError("");
    try {
      const searchKind = bangumiMode === "work" ? "subject" : targetKind;
      const list = await featureRequest<ReferenceCard[]>(
        `/api/award-references?kind=${searchKind}&q=${encodeURIComponent(q)}&music=${isMusicAward && bangumiMode === "name"}&book=${isBookAward && bangumiMode === "name"}`
      );
      if (seq !== searchSeqRef.current) return;
      setBgmResults(list);
      if (!list.length) {
        setSearchError("Bangumi 未检索到匹配条目，可尝试日文原名或直接手动填写。");
      }
    } catch (e) {
      if (seq !== searchSeqRef.current) return;
      setSearchError(e instanceof Error ? e.message : "Bangumi 检索失败");
    } finally {
      if (seq === searchSeqRef.current) setLoading(false);
    }
  }

  async function findCreditsByBgmId(bgmId: number, workTitle: string, workCover?: string | null) {
    if (!isCharacterOrPerson) return;
    const seq = ++searchSeqRef.current;
    setLoading(true);
    setSearchError("");
    setCreditFilter("");
    setCreditPage(0);
    try {
      const list = await featureRequest<ReferenceCard[]>(
        `/api/award-references?mode=credits&kind=${kind}&id=${bgmId}`
      );
      if (seq !== searchSeqRef.current) return;
      setCredits(list);
      setSourceTitle(workTitle);
      setSourceCover(workCover ?? undefined);
      if (!list.length) {
        setSearchError(`《${workTitle}》在 Bangumi 暂无${kind === "person" ? "制作人员" : "角色"}条目。`);
      }
    } catch (e) {
      if (seq !== searchSeqRef.current) return;
      setSearchError(e instanceof Error ? e.message : "关联列表加载失败");
    } finally {
      if (seq === searchSeqRef.current) setLoading(false);
    }
  }

  function pick(candidate: Pick<Nominee, "title" | "workTitle" | "coverUrl" | "reference">) {
    if (disabled || selectedKeys.has(nomineeKey(candidate))) return;
    onChoose({ ...candidate, reason: "", mediaUrl: "" });
  }

  function handleClick2026Anime(anime: MyRankedAnime) {
    if (isSubjectAward) {
      pick({
        title: anime.title,
        workTitle: "",
        coverUrl: anime.coverUrl ?? undefined,
        reference: { kind: "subject", id: anime.bgmId }
      });
    } else if (isCharacterOrPerson) {
      void findCreditsByBgmId(anime.bgmId, anime.title, anime.coverUrl);
    } else if (isSceneAward || isMusicAward) {
      pick({
        title: `${anime.title} · `,
        workTitle: anime.title,
        coverUrl: anime.coverUrl ?? undefined
      });
    }
  }

  function toggleItunesPreview(song: ItunesSearchResult) {
    if (!song.previewUrl) return;
    if (!itunesAudioRef.current) {
      itunesAudioRef.current = new Audio();
      itunesAudioRef.current.onended = () => setPlayingItunesId(null);
    }
    const audio = itunesAudioRef.current;
    if (playingItunesId === song.reference.id) {
      audio.pause();
      setPlayingItunesId(null);
      return;
    }
    audio.src = song.previewUrl;
    audio.currentTime = 0;
    void audio.play().then(
      () => setPlayingItunesId(song.reference.id),
      () => setPlayingItunesId(null)
    );
  }

  // Filtered library tracks (instant local filter using unified query!)
  const filteredSongs = useMemo(() => {
    if (!isMusicAward) return [];
    const q = query.trim().toLowerCase();
    return songs2026.tracks.filter((t) => {
      if (songKindFilter !== "ALL" && t.kind !== songKindFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.anime || "").toLowerCase().includes(q) ||
        (t.artist || "").toLowerCase().includes(q)
      );
    });
  }, [isMusicAward, songKindFilter, query, songs2026.tracks]);

  const SONG_PAGE_SIZE = 6;
  const songTotalPages = Math.max(1, Math.ceil(filteredSongs.length / SONG_PAGE_SIZE));
  const safeSongPage = Math.min(songPage, songTotalPages - 1);
  const pageSongs = filteredSongs.slice(safeSongPage * SONG_PAGE_SIZE, (safeSongPage + 1) * SONG_PAGE_SIZE);

  // Filtered 2026 anime shelf (instant local filter using unified query when on anime2026 tab!)
  const filtered2026Anime = useMemo(() => {
    const q = activeTab === "anime2026" ? query.trim().toLowerCase() : "";
    if (!q) return myAnime.slice(0, 24);
    return myAnime.filter((a) => a.title.toLowerCase().includes(q)).slice(0, 24);
  }, [activeTab, myAnime, query]);

  const shownCredits = useMemo(() => {
    if (!credits) return [];
    const f = normalizeNomineeText(creditFilter);
    return f ? credits.filter((c) => normalizeNomineeText(`${c.title} ${c.subtitle} ${c.role}`).includes(f)) : credits;
  }, [credits, creditFilter]);

  const CREDIT_PAGE_SIZE = 12;
  const creditTotalPages = Math.max(1, Math.ceil(shownCredits.length / CREDIT_PAGE_SIZE));
  const safeCreditPage = Math.min(creditPage, creditTotalPages - 1);
  const pageCredits = shownCredits.slice(safeCreditPage * CREDIT_PAGE_SIZE, (safeCreditPage + 1) * CREDIT_PAGE_SIZE);
  const cardFit = kind === "character" ? "contain" : kind === "person" ? "cover-top" : "cover";

  const tabs: Array<{ id: PickerTab; label: string }> = [
    ...(isMusicAward ? [{ id: "library" as const, label: `全站曲库 (${songs2026.tracks.length})` }] : []),
    ...(isMusicAward ? [{ id: "itunes" as const, label: "iTunes 搜歌" }] : []),
    ...(!isBookAward && myAnime.length > 0
      ? [{ id: "anime2026" as const, label: isMusicAward ? "2026 新番借封面" : "2026 新番推荐" }]
      : []),
    { id: "bangumi" as const, label: isBookAward ? "Bangumi 搜漫画/小说" : "Bangumi 全站搜" },
    ...(assisted && suggestions.length > 0 ? [{ id: "suggestions" as const, label: `群友已提名 (${suggestions.length})` }] : [])
  ];

  // If currently inside a character/staff drill-down list, show clean dedicated subview
  if (credits) {
    return (
      <div className="space-y-3 border-2 border-[#D4FF00]/60 bg-[#0E0E11] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setCredits(null);
              setCreditFilter("");
              setCreditPage(0);
            }}
            className="border border-[#2A2A32] bg-[#18181D] px-3 py-1.5 text-xs font-extrabold text-[#D4FF00] hover:border-[#D4FF00]"
          >
            ← 返回作品列表
          </button>
          <p className="min-w-0 flex-1 truncate text-sm font-extrabold text-white">
            《{sourceTitle}》{kind === "person" ? "制作人员/声优" : "角色"} · {shownCredits.length}
          </p>
          {onManualAdd && (
            <button
              type="button"
              disabled={disabled}
              onClick={onManualAdd}
              className="border border-[#2A2A32] bg-[#18181D] px-3 py-1.5 text-xs font-bold text-white hover:border-[#D4FF00]"
            >
              + 手动填写
            </button>
          )}
        </div>

        <input
          className="min-h-10 w-full rounded-sm border-2 border-[#D4FF00]/50 bg-[#18181D] px-3 py-1.5 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00]"
          placeholder={`在《${sourceTitle}》${credits.length} 位成员中筛选姓名或职务…`}
          value={creditFilter}
          onChange={(e) => {
            setCreditFilter(e.target.value);
            setCreditPage(0);
          }}
        />

        {pageCredits.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {pageCredits.map((card) => {
              const candRef = kind ? card.reference : undefined;
              const candCover = card.coverUrl || sourceCover;
              const key = nomineeKey({ title: card.title, workTitle: sourceTitle, reference: candRef });
              const already = selectedKeys.has(key);
              return (
                <div
                  key={`${card.reference.kind}:${card.reference.id}`}
                  className={`flex flex-col overflow-hidden rounded-sm border-2 transition-all ${
                    already
                      ? "border-[#D4FF00] bg-[#18181D] shadow-[3px_3px_0_#D4FF00]"
                      : "border-[#2A2A32] bg-[#18181D] hover:border-white"
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full bg-[#0E0E11]">
                    <AnimeCover src={candCover} title={card.title} size="md" fit={cardFit} className="h-full w-full rounded-none border-0" />
                    <span className="absolute left-1.5 top-1.5 z-20 bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-[#9CA3AF]">
                      Bangumi
                    </span>
                    <a
                      href={referenceUrl(card.reference)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="absolute bottom-1.5 right-1.5 z-20 bg-black/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-[#D4FF00] hover:text-black"
                    >
                      BGM ↗
                    </a>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2">
                    <div>
                      <p className="line-clamp-2 text-xs font-bold text-white" title={card.title}>{card.title}</p>
                      {card.role && <p className="mt-0.5 truncate text-[11px] font-semibold" style={{ color: accentColor }}>{card.role}</p>}
                    </div>
                    <button
                      type="button"
                      disabled={disabled || already}
                      onClick={() =>
                        pick({
                          title: card.title,
                          workTitle: sourceTitle,
                          coverUrl: candCover,
                          ...(candRef ? { reference: candRef } : {})
                        })
                      }
                      className={`mt-2 w-full py-1.5 text-xs font-extrabold transition-colors ${
                        already ? "bg-[#D4FF00] text-black" : "bg-white text-black hover:bg-[#D4FF00] disabled:opacity-40"
                      }`}
                    >
                      {already ? "已锁定" : "锁定席位"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-5 text-center text-xs text-[#9CA3AF]">
            没有匹配「{creditFilter}」的条目。
            <button type="button" onClick={() => setCreditFilter("")} className="ml-2 font-bold text-[#D4FF00] underline">
              清空筛选
            </button>
          </div>
        )}

        {creditTotalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#2A2A32] pt-2.5 text-xs">
            <span className="font-mono text-[#9CA3AF]">
              共 {shownCredits.length} 位 · 第 {safeCreditPage + 1}/{creditTotalPages} 页
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safeCreditPage === 0}
                onClick={() => setCreditPage((p) => Math.max(0, p - 1))}
                className="border border-[#2A2A32] bg-[#18181D] px-3 py-1 font-bold text-white disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={safeCreditPage >= creditTotalPages - 1}
                onClick={() => setCreditPage((p) => Math.min(creditTotalPages - 1, p + 1))}
                className="border border-[#2A2A32] bg-[#18181D] px-3 py-1 font-bold text-white disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ===== 1. SINGLE UNIFIED SEARCH BAR + ALWAYS-VISIBLE MANUAL ADD ===== */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <input
            className="min-h-11 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3.5 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00]"
            value={query}
            maxLength={100}
            placeholder={
              activeTab === "library"
                ? "在全站曲库中筛选歌名、动画或歌手…"
                : activeTab === "itunes"
                  ? "输入歌名、歌手或番名搜 iTunes 全库（支持 30 秒试听）…"
                  : activeTab === "anime2026"
                    ? "筛选 2026 新番，或切到 Bangumi 搜任意年份…"
                    : isBookAward
                      ? "搜 Bangumi 漫画 / 轻小说 / 书籍…"
                      : isCharacterOrPerson && bangumiMode === "name"
                        ? `搜 Bangumi ${kind === "person" ? "制作公司 / 监督 / 声优" : "角色"}姓名…`
                        : "搜 Bangumi 动画（不限年份）…"
            }
            onChange={(e) => {
              setQuery(e.target.value);
              setSongPage(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (activeTab === "itunes" && query.trim().length >= 2) void runItunesSearch(query.trim());
                else if (activeTab === "bangumi" && query.trim().length >= 2) void runBangumiSearch(query.trim());
              }
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                setQuery("");
                setBgmResults([]);
                setItunesResults([]);
                setSearchError("");
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#6B7280] hover:text-white"
            >
              ✕
            </button>
          )}
        </div>

        {(activeTab === "bangumi" || activeTab === "itunes") && (
          <button
            type="button"
            disabled={loading || query.trim().length < 2}
            onClick={() =>
              activeTab === "itunes" ? void runItunesSearch(query.trim()) : void runBangumiSearch(query.trim())
            }
            className="street-btn-acid street-clip-sm min-h-11 px-4 text-sm font-extrabold disabled:opacity-40"
          >
            {loading ? "检索中…" : "搜索"}
          </button>
        )}

        {onManualAdd && (
          <button
            type="button"
            disabled={disabled}
            onClick={onManualAdd}
            className="min-h-11 border-2 border-[#D4FF00]/70 bg-[#0E0E11] px-3.5 text-xs font-extrabold text-[#D4FF00] hover:bg-[#D4FF00] hover:text-black disabled:opacity-40"
          >
            + 手动填写
          </button>
        )}
      </div>

      {/* ===== 2. CLEAN SOURCE TABS ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2A32] pb-2.5">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setSearchError("");
              }}
              className={`border px-3 py-1.5 text-xs font-extrabold transition-colors ${
                activeTab === t.id
                  ? "border-[#D4FF00] bg-[#D4FF00] text-black"
                  : "border-[#2A2A32] bg-[#0E0E11] text-[#9CA3AF] hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === "bangumi" && isCharacterOrPerson && (
          <div className="flex border border-[#2A2A32] bg-[#0E0E11] text-xs font-bold">
            <button
              type="button"
              onClick={() => setBangumiMode("name")}
              className={`px-2.5 py-1 ${bangumiMode === "name" ? "bg-white text-black" : "text-[#9CA3AF]"}`}
            >
              按名字搜
            </button>
            <button
              type="button"
              onClick={() => setBangumiMode("work")}
              className={`px-2.5 py-1 ${bangumiMode === "work" ? "bg-white text-black" : "text-[#9CA3AF]"}`}
            >
              按作品反查
            </button>
          </div>
        )}
      </div>

      {searchError && <p role="alert" className="text-xs font-medium text-[#FF2A54]">{searchError}</p>}

      {/* ===== TAB A: SONG LIBRARY (Aggregated active templates) ===== */}
      {activeTab === "library" && isMusicAward && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {(["ALL", "OP", "ED", "INSERT", "OTHER"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setSongKindFilter(k);
                    setSongPage(0);
                  }}
                  className={`border px-2.5 py-1 transition-colors ${
                    songKindFilter === k
                      ? "border-[#FFB800] bg-[#FFB800] text-black"
                      : "border-[#2A2A32] bg-[#0E0E11] text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {k === "ALL" ? "全部" : KIND_LABELS[k]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("itunes")}
              className="text-xs font-bold text-[#D4FF00] underline"
            >
              曲库没找到？去 iTunes 全库搜歌 →
            </button>
          </div>

          {pageSongs.length > 0 ? (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {pageSongs.map((track) => {
                const cand = {
                  title: track.title,
                  workTitle: track.anime || track.artist || "",
                  coverUrl: track.coverUrl ?? undefined
                };
                const key = nomineeKey(cand);
                const already = selectedKeys.has(key);
                const tplId = track.templateId ?? songs2026.templateId;
                const playable = Boolean(tplId) && (track.source.kind === "pool" || track.source.kind === "itunes" || Boolean(track.itunes));
                return (
                  <div
                    key={`${tplId ?? ""}:${track.id}`}
                    className={`flex flex-col justify-between border-2 bg-[#0E0E11] p-3 transition-all ${
                      already ? "border-[#D4FF00] shadow-[3px_3px_0_#D4FF00]" : "border-[#2A2A32] hover:border-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <SongCover src={track.coverUrl} title={track.title} className="h-14 w-14 shrink-0 rounded-none border-[#2A2A32]" />
                      <div className="min-w-0 flex-1">
                        <span className="inline-block bg-[#FFB800]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FFB800]">
                          曲库 · {KIND_LABELS[track.kind]}
                        </span>
                        <p className="mt-1 line-clamp-2 text-xs font-extrabold text-white" title={track.title}>{track.title}</p>
                        {track.anime && <p className="mt-0.5 truncate text-[11px] font-medium text-[#D4FF00]">{track.anime}</p>}
                        {track.artist && <p className="truncate text-[11px] text-[#9CA3AF]">{track.artist}</p>}
                      </div>
                    </div>
                    <div className="mt-2.5 space-y-2">
                      {playable && tplId && <SongPlayer track={track} boardId="" templateId={tplId} minimal />}
                      <button
                        type="button"
                        disabled={disabled || already}
                        onClick={() => pick(cand)}
                        className={`w-full py-1.5 text-xs font-black transition-colors ${
                          already ? "bg-[#D4FF00] text-black" : "bg-white text-black hover:bg-[#D4FF00] disabled:opacity-40"
                        }`}
                      >
                        {already ? "已锁定 · LOCKED" : "锁定此曲"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2 py-5 text-center">
              <p className="text-xs text-[#9CA3AF]">曲库暂无匹配曲目，可以直接切换「iTunes 搜歌」或点右上角手动填写。</p>
              <button
                type="button"
                onClick={() => setActiveTab("itunes")}
                className="street-btn-acid px-4 py-1.5 text-xs font-black"
              >
                用 iTunes 搜这首歌 →
              </button>
            </div>
          )}

          {songTotalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#2A2A32] pt-2.5 text-xs">
              <span className="font-mono text-[#9CA3AF]">
                共 {filteredSongs.length} 首 · {safeSongPage + 1}/{songTotalPages} 页
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safeSongPage === 0}
                  onClick={() => setSongPage((p) => Math.max(0, p - 1))}
                  className="border border-[#2A2A32] bg-[#18181D] px-3 py-1 font-bold text-white disabled:opacity-40"
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={safeSongPage >= songTotalPages - 1}
                  onClick={() => setSongPage((p) => Math.min(songTotalPages - 1, p + 1))}
                  className="border border-[#2A2A32] bg-[#18181D] px-3 py-1 font-bold text-white disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== TAB B: iTUNES LIVE SEARCH + 30s PREVIEW ===== */}
      {activeTab === "itunes" && isMusicAward && (
        <div className="space-y-3">
          {query.trim().length < 2 ? (
            <p className="py-6 text-center text-xs text-[#9CA3AF]">
              在上方输入歌曲名、歌手或番剧原名（至少 2 个字），即可实时检索 Apple iTunes 日区曲库并试听 30 秒。
            </p>
          ) : loading && !itunesResults.length ? (
            <p className="py-6 text-center text-xs text-[#D4FF00]">正在搜索 iTunes 曲库…</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {itunesResults.map((song) => {
                const cand = {
                  title: song.reference.title,
                  workTitle: song.reference.artist || song.album || "",
                  coverUrl: song.coverUrl ?? undefined
                };
                const key = nomineeKey(cand);
                const already = selectedKeys.has(key);
                const isPlaying = playingItunesId === song.reference.id;
                return (
                  <div
                    key={song.reference.id}
                    className={`flex flex-col justify-between border-2 bg-[#0E0E11] p-3 transition-all ${
                      already ? "border-[#D4FF00] shadow-[3px_3px_0_#D4FF00]" : "border-[#2A2A32] hover:border-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <SongCover src={song.coverUrl} title={song.reference.title} className="h-14 w-14 shrink-0 rounded-none border-[#2A2A32]" />
                      <div className="min-w-0 flex-1">
                        <span className="inline-block bg-[#38BDF8]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#38BDF8]">
                          iTunes
                        </span>
                        <p className="mt-1 line-clamp-2 text-xs font-extrabold text-white" title={song.reference.title}>
                          {song.reference.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-[#D4FF00]">{song.reference.artist}</p>
                        {song.album && <p className="truncate text-[11px] text-[#9CA3AF]">{song.album}</p>}
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      {song.previewUrl && (
                        <button
                          type="button"
                          onClick={() => toggleItunesPreview(song)}
                          className="shrink-0 border border-[#2A2A32] bg-[#18181D] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#D4FF00]"
                        >
                          {isPlaying ? "⏸ 暂停" : "▶ 试听"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={disabled || already}
                        onClick={() => {
                          itunesAudioRef.current?.pause();
                          setPlayingItunesId(null);
                          pick(cand);
                        }}
                        className={`flex-1 py-1.5 text-xs font-black transition-colors ${
                          already ? "bg-[#D4FF00] text-black" : "bg-white text-black hover:bg-[#D4FF00] disabled:opacity-40"
                        }`}
                      >
                        {already ? "已锁定" : "锁定此曲"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===== TAB C: 2026 ANIME SHELF ===== */}
      {activeTab === "anime2026" && !isBookAward && myAnime.length > 0 && (
        <div>
          <p className="mb-2.5 text-xs text-[#9CA3AF]">
            {isSubjectAward
              ? "点击任意 2026 新番海报直接锁定"
              : isCharacterOrPerson
                ? `点击海报展开该作品的${kind === "person" ? "制作人员 / 声优" : "角色"}名单`
                : isMusicAward
                  ? "点选 2026 新番借用海报封面并填写曲名"
                  : "点选 2026 新番借用封面并补充单集 / 名场面"}
          </p>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
            {filtered2026Anime.map((anime) => {
              const ref = isSubjectAward ? { kind: "subject" as const, id: anime.bgmId } : undefined;
              const key = isSubjectAward ? nomineeKey({ title: anime.title, workTitle: "", reference: ref }) : "";
              const already = Boolean(key && selectedKeys.has(key));
              return (
                <button
                  key={anime.animeId}
                  type="button"
                  disabled={disabled || already || loading}
                  onClick={() => handleClick2026Anime(anime)}
                  className={`group overflow-hidden rounded-sm border-2 bg-[#0E0E11] text-left transition-all ${
                    already ? "border-[#D4FF00] shadow-[3px_3px_0_#D4FF00]" : "border-[#2A2A32] hover:border-white"
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full">
                    <AnimeCover src={anime.coverUrl} title={anime.title} size="md" className="h-full w-full rounded-none border-0" />
                    {anime.ranked && !already && (
                      <span className="street-num absolute left-1 top-1 z-20 bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-[#D4FF00]">
                        MY TOP
                      </span>
                    )}
                    {already && (
                      <span className="absolute inset-x-0 bottom-0 z-20 bg-[#D4FF00] py-1 text-center text-[11px] font-black text-black">
                        已锁定
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 p-1.5 text-[11px] font-bold leading-4 text-white">
                    {anime.title}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===== TAB D: BANGUMI SEARCH ===== */}
      {activeTab === "bangumi" && (
        <div>
          {query.trim().length < 2 ? (
            <p className="py-6 text-center text-xs text-[#9CA3AF]">
              在上方输入名称（至少 2 个字），自动检索 Bangumi 全站{isBookAward ? "漫画 / 小说" : isCharacterOrPerson ? "动画 / 角色 / 人员" : "动画"}条目。
            </p>
          ) : loading && !bgmResults.length ? (
            <p className="py-6 text-center text-xs text-[#D4FF00]">正在检索 Bangumi…</p>
          ) : bgmResults.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {bgmResults.map((card) => {
                const candRef = kind ? card.reference : undefined;
                const candTitle = isSceneAward || isMusicAward ? `${card.title} · ` : card.title;
                const candWork = isSceneAward || isMusicAward ? card.title : "";
                const key = nomineeKey({ title: candTitle, workTitle: candWork, reference: candRef });
                const already = selectedKeys.has(key);
                return (
                  <div
                    key={`${card.reference.kind}:${card.reference.id}`}
                    className={`flex flex-col overflow-hidden rounded-sm border-2 bg-[#0E0E11] transition-all ${
                      already ? "border-[#D4FF00] shadow-[3px_3px_0_#D4FF00]" : "border-[#2A2A32] hover:border-white"
                    }`}
                  >
                    <div className="relative aspect-[2/3] w-full">
                      <AnimeCover src={card.coverUrl} title={card.title} size="md" fit={cardFit} className="h-full w-full rounded-none border-0" />
                      <span className="absolute left-1.5 top-1.5 z-20 bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-[#9CA3AF]">
                        Bangumi
                      </span>
                      <a
                        href={referenceUrl(card.reference)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="absolute bottom-1.5 right-1.5 z-20 bg-black/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-[#D4FF00] hover:text-black"
                      >
                        BGM ↗
                      </a>
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-2">
                      <div>
                        <p className="line-clamp-2 text-xs font-bold text-white" title={card.title}>{card.title}</p>
                        {card.role && <p className="mt-0.5 truncate text-[11px] font-semibold" style={{ color: accentColor }}>{card.role}</p>}
                      </div>
                      <div className="mt-2">
                        {bangumiMode === "work" && isCharacterOrPerson ? (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void findCreditsByBgmId(card.reference.id, card.title, card.coverUrl)}
                            className="w-full border border-white/30 bg-[#161722] py-1.5 text-xs font-bold text-white hover:bg-white hover:text-black"
                          >
                            查看列表
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={disabled || already}
                            onClick={() =>
                              pick({
                                title: candTitle,
                                workTitle: candWork,
                                coverUrl: card.coverUrl,
                                ...(candRef ? { reference: candRef } : {})
                              })
                            }
                            className={`w-full py-1.5 text-xs font-extrabold transition-colors ${
                              already ? "bg-[#D4FF00] text-black" : "bg-white text-black hover:bg-[#D4FF00] disabled:opacity-40"
                            }`}
                          >
                            {already ? "已锁定" : isSceneAward || isMusicAward ? "借用封面" : "锁定席位"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {/* ===== TAB E: GROUP SUGGESTIONS ===== */}
      {activeTab === "suggestions" && assisted && suggestions.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">点击直接复用群友已提名的候选与封面</span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshSuggestions()}
              className="text-xs font-bold text-[#9CA3AF] hover:text-[#D4FF00]"
            >
              {refreshing ? "更新中…" : "刷新"}
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.slice(0, 18).map((cand) => {
              const already = selectedKeys.has(cand.key);
              return (
                <button
                  key={cand.key}
                  type="button"
                  disabled={disabled || already}
                  onClick={() => pick(cand)}
                  className={`flex items-center gap-3 rounded-sm border-2 bg-[#0E0E11] p-2.5 text-left transition-all ${
                    already ? "border-[#D4FF00]" : "border-[#2A2A32] hover:border-white"
                  }`}
                >
                  <AnimeCover src={cand.coverUrl} title={cand.title} size="sm" className="h-14 w-10 shrink-0 rounded-none" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white">{cand.title}</p>
                    {cand.workTitle && <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">{cand.workTitle}</p>}
                  </div>
                  <span className={`shrink-0 px-2.5 py-1 text-xs font-extrabold ${already ? "bg-[#D4FF00] text-black" : "bg-[#2A2A32] text-white"}`}>
                    {already ? "已锁定" : "+ 选"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
