"use client";

import { useEffect, useMemo, useState } from "react";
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

export type Songs2026Payload = {
  templateId: string | null;
  title: string;
  tracks: SongTrack[];
};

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
  const [suggestions, setSuggestions] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"name" | "work">("name");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [results, setResults] = useState<ReferenceCard[]>([]);
  const [credits, setCredits] = useState<ReferenceCard[] | null>(null);
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceCover, setSourceCover] = useState<string | undefined>();
  const [creditFilter, setCreditFilter] = useState("");
  const [creditPage, setCreditPage] = useState(0);

  // Song picker local filter for OP / ED / 私藏单曲 (exclude 最佳配乐 which picks 2026 anime directly)
  const isMusicAward = award.category === "音乐" && !award.title.includes("配乐");
  const defaultSongKind = award.title.includes("OP")
    ? "OP"
    : award.title.includes("ED")
      ? "ED"
      : award.title.includes("私藏")
        ? "INSERT"
        : "ALL";
  const [songKindFilter, setSongKindFilter] = useState<string>(defaultSongKind);
  const [songQuery, setSongQuery] = useState("");
  const [songPage, setSongPage] = useState(0);

  const kind = referenceKindForAward(award);
  const targetKind = kind ?? "subject";
  const selectedKeys = new Set(selected.map(nomineeKey));
  const isBookAward = award.category === "延伸推荐";
  const isSubjectAward = kind === "subject"; // Includes 最佳动画, 最佳配乐 & 延伸推荐!
  const isCharacterOrPerson = kind === "character" || kind === "person";
  const isSceneAward = kind === null && !isMusicAward;

  useEffect(() => setSuggestions(initial), [initial]);
  useEffect(() => {
    setResults([]);
    setCredits(null);
    setSearchError("");
  }, [mode]);
  useEffect(() => {
    setSongKindFilter(defaultSongKind);
    setSongPage(0);
  }, [defaultSongKind]);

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

  async function searchBangumi() {
    if (query.trim().length < 2) return;
    setLoading(true);
    setSearchError("");
    try {
      const searchKind = mode === "work" ? "subject" : targetKind;
      const list = await featureRequest<ReferenceCard[]>(
        `/api/award-references?kind=${searchKind}&q=${encodeURIComponent(query.trim())}&music=${isMusicAward && mode === "name"}&book=${isBookAward && mode === "name"}`
      );
      if (list.length > 0) {
        setCredits(null);
        setResults(list);
        setCreditPage(0);
      } else {
        setResults([]);
        setSearchError("未检索到匹配条目，可尝试日文原名、用下方列表内筛选，或直接手动添加。");
      }
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "检索失败");
    } finally {
      setLoading(false);
    }
  }

  async function findCreditsByBgmId(bgmId: number, workTitle: string, workCover?: string | null) {
    if (!isCharacterOrPerson) return;
    setLoading(true);
    setSearchError("");
    setCreditFilter("");
    setCreditPage(0);
    setResults([]);
    try {
      const list = await featureRequest<ReferenceCard[]>(
        `/api/award-references?mode=credits&kind=${kind}&id=${bgmId}`
      );
      setCredits(list);
      setSourceTitle(workTitle);
      setSourceCover(workCover ?? undefined);
      if (!list.length) setSearchError(`《${workTitle}》在 Bangumi 暂无${kind === "person" ? "制作人员" : "角色"}条目。`);
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "关联列表加载失败");
    } finally {
      setLoading(false);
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
      // Drill into this 2026 anime's characters / staff instead of nominating the anime itself!
      void findCreditsByBgmId(anime.bgmId, anime.title, anime.coverUrl);
    } else if (isSceneAward || isMusicAward) {
      pick({
        title: `${anime.title} · `,
        workTitle: anime.title,
        coverUrl: anime.coverUrl ?? undefined
      });
    }
  }

  // Filtered 2026 OP/ED tracks
  const filteredSongs = useMemo(() => {
    if (!isMusicAward) return [];
    const q = songQuery.trim().toLowerCase();
    return songs2026.tracks.filter((t) => {
      if (songKindFilter !== "ALL" && t.kind !== songKindFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.anime || "").toLowerCase().includes(q) ||
        (t.artist || "").toLowerCase().includes(q)
      );
    });
  }, [isMusicAward, songKindFilter, songQuery, songs2026.tracks]);

  const SONG_PAGE_SIZE = 6;
  const songTotalPages = Math.max(1, Math.ceil(filteredSongs.length / SONG_PAGE_SIZE));
  const safeSongPage = Math.min(songPage, songTotalPages - 1);
  const pageSongs = filteredSongs.slice(safeSongPage * SONG_PAGE_SIZE, (safeSongPage + 1) * SONG_PAGE_SIZE);

  const shown = (credits ?? results).filter(
    (c) => !credits || normalizeNomineeText(`${c.title} ${c.subtitle} ${c.role}`).includes(normalizeNomineeText(creditFilter))
  );
  const CREDIT_PAGE_SIZE = 12;
  const creditTotalPages = Math.max(1, Math.ceil(shown.length / CREDIT_PAGE_SIZE));
  const safeCreditPage = Math.min(creditPage, creditTotalPages - 1);
  const pageShown = shown.slice(safeCreditPage * CREDIT_PAGE_SIZE, (safeCreditPage + 1) * CREDIT_PAGE_SIZE);
  const cardFit = kind === "character" ? "contain" : kind === "person" ? "cover-top" : "cover";

  return (
    <div className="space-y-5">
      {/* ===== MUSIC AWARDS: Direct 2026动画OPED SongTemplate Shelf with 30s Audio Preview ===== */}
      {isMusicAward && songs2026.templateId && songs2026.tracks.length > 0 && (
        <div className="space-y-3 border-2 border-[#FFB800]/50 bg-[#0E0E11] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="street-num text-xs font-black text-[#FFB800]">
                ANISONG 2026 · {songs2026.title}
              </p>
              <p className="text-xs text-[#9CA3AF]">支持原地 30 秒试听，点选即可直接锁定提名</p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {(["ALL", "OP", "ED", "INSERT", "OTHER"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setSongKindFilter(k); setSongPage(0); }}
                  className={`border px-2.5 py-1 transition-colors ${
                    songKindFilter === k
                      ? "border-[#D4FF00] bg-[#D4FF00] text-black"
                      : "border-[#2A2A32] bg-[#18181D] text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {k === "ALL" ? "全部" : KIND_LABELS[k]}
                </button>
              ))}
            </div>
          </div>

          <input
            className="min-h-10 w-full rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-3 py-1.5 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00]"
            placeholder="筛选 2026 曲名、动画名或歌手…"
            value={songQuery}
            onChange={(e) => { setSongQuery(e.target.value); setSongPage(0); }}
          />

          {pageSongs.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pageSongs.map((track) => {
                const cand = {
                  title: track.title,
                  workTitle: track.anime || track.artist || "",
                  coverUrl: track.coverUrl ?? undefined
                };
                const key = nomineeKey(cand);
                const already = selectedKeys.has(key);
                const playable = track.source.kind === "pool" || track.source.kind === "itunes" || Boolean(track.itunes);
                return (
                  <div
                    key={track.id}
                    className={`flex flex-col justify-between border-2 p-3 transition-all ${
                      already
                        ? "border-[#D4FF00] bg-[#161722] shadow-[3px_3px_0_#D4FF00]"
                        : "border-[#2A2A32] bg-[#18181D] hover:border-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <SongCover src={track.coverUrl} title={track.title} className="h-14 w-14 shrink-0 rounded-none border-[#2A2A32]" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-extrabold text-white" title={track.title}>{track.title}</p>
                        {track.anime && <p className="mt-0.5 truncate text-[11px] font-medium text-[#D4FF00]">{track.anime}</p>}
                        <p className="truncate text-[11px] text-[#9CA3AF]">
                          {track.artist || KIND_LABELS[track.kind]}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2">
                      {playable && (
                        <SongPlayer track={track} boardId="" templateId={songs2026.templateId!} minimal />
                      )}
                      <button
                        type="button"
                        disabled={disabled || already}
                        onClick={() => pick(cand)}
                        className={`w-full py-1.5 text-xs font-black transition-colors ${
                          already
                            ? "bg-[#D4FF00] text-black"
                            : "bg-white text-black hover:bg-[#D4FF00] disabled:opacity-40"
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
              <p className="text-xs text-[#9CA3AF]">2026 曲库里暂时没有这首歌（可能是近期新番曲目）。</p>
              {onManualAdd && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onManualAdd}
                  className="street-btn-acid px-4 py-1.5 text-xs font-black disabled:opacity-40"
                >
                  + 手动添加这首歌（可上传封面或点下方新番借封面）
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2A32] pt-2.5 text-xs">
            <span className="font-mono text-[#9CA3AF]">
              共 {filteredSongs.length} 首{songTotalPages > 1 ? ` · ${safeSongPage + 1}/${songTotalPages} 页` : ""}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {onManualAdd && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onManualAdd}
                  className="border border-[#D4FF00]/60 bg-[#18181D] px-3 py-1 font-bold text-[#D4FF00] hover:bg-[#D4FF00] hover:text-black disabled:opacity-40"
                >
                  + 曲库没有？手动添曲
                </button>
              )}
              {songTotalPages > 1 && (
                <>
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
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== BANGUMI SEARCH BAR (Allows searching any year for catch-up / cross-year shows) ===== */}
      <div className="flex flex-wrap items-center gap-2">
        {isCharacterOrPerson && (
          <div className="flex border-2 border-[#2A2A32] bg-[#0E0E11] text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode("name")}
              className={`px-3 py-2.5 transition-colors ${mode === "name" ? "bg-[#D4FF00] text-black" : "text-[#9CA3AF] hover:text-white"}`}
            >
              按名字搜
            </button>
            <button
              type="button"
              onClick={() => setMode("work")}
              className={`px-3 py-2.5 transition-colors ${mode === "work" ? "bg-[#D4FF00] text-black" : "text-[#9CA3AF] hover:text-white"}`}
            >
              按作品反查
            </button>
          </div>
        )}
        <input
          className="min-h-11 min-w-[200px] flex-1 rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3.5 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00] focus:shadow-none"
          value={query}
          maxLength={100}
          placeholder={
            mode === "work"
              ? "搜索任意年份动画，查看它的角色或制作人员…"
              : isCharacterOrPerson
                ? `直接搜 Bangumi ${kind === "person" ? "制作公司 / 监督 / 编剧 / 声优" : "角色"}姓名…`
                : isMusicAward
                  ? "或者搜 Bangumi 音乐条目（不限年份）…"
                  : isBookAward
                    ? "搜索 Bangumi 漫画 / 轻小说 / 书籍条目（也可手动填写并上传封面）…"
                    : "搜索 Bangumi 动画（不限年份，可搜跨年番或补番）…"
          }
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void searchBangumi();
            }
          }}
        />
        <button
          type="button"
          disabled={loading || query.trim().length < 2}
          onClick={() => void searchBangumi()}
          className="street-btn-acid street-clip-sm min-h-11 px-5 text-sm font-extrabold disabled:opacity-40"
        >
          {loading ? "检索中…" : "检索"}
        </button>
      </div>

      {searchError && <p role="alert" className="text-sm font-medium text-[#FF2A54]">{searchError}</p>}

      {/* ===== BANGUMI SEARCH / CREDITS RESULTS WALL ===== */}
      {(shown.length > 0 || (credits && credits.length > 0)) && (
        <div className="space-y-3 border-2 border-[#D4FF00]/60 bg-[#0E0E11] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-extrabold text-white">
              {credits ? `《${sourceTitle}》${kind === "person" ? "制作人员与声优" : "角色"}表` : "BANGUMI 检索结果"} · {shown.length}
              {credits && creditFilter.trim() ? ` / ${credits.length}` : ""}
            </p>
            <button type="button" onClick={() => { setResults([]); setCredits(null); setCreditFilter(""); setCreditPage(0); }} className="text-xs font-bold text-[#9CA3AF] hover:text-white">
              收起 ✕
            </button>
          </div>
          {credits && (
            <input
              className="min-h-10 w-full rounded-sm border-2 border-[#D4FF00]/50 bg-[#18181D] px-3 py-1.5 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00]"
              placeholder={`在《${sourceTitle}》当前 ${credits.length} 位${kind === "person" ? "制作人员/声优" : "角色"}中直接筛选姓名或职务（不会跳出列表）…`}
              value={creditFilter}
              onChange={(e) => { setCreditFilter(e.target.value); setCreditPage(0); }}
            />
          )}
          {pageShown.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {pageShown.map((card) => {
              const candRef = kind ? card.reference : undefined;
              const candTitle = isSceneAward ? `${card.title} · ` : card.title;
              const candWork = credits ? sourceTitle : isSceneAward ? card.title : "";
              const candCover = card.coverUrl || sourceCover;
              const key = nomineeKey({ title: candTitle, workTitle: candWork, reference: candRef });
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
                    {already && (
                      <div className="absolute inset-x-0 top-0 z-20 bg-[#D4FF00] py-1 text-center text-xs font-black text-black">
                        已锁定 · LOCKED
                      </div>
                    )}
                    <a
                      href={referenceUrl(card.reference)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="absolute bottom-1.5 right-1.5 z-20 bg-black/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-[#D4FF00] hover:text-black"
                    >
                      BGM ↗
                    </a>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2.5">
                    <div>
                      <p className="line-clamp-2 text-xs font-bold text-white" title={card.title}>{card.title}</p>
                      {card.role && <p className="mt-0.5 truncate text-[11px] font-semibold" style={{ color: accentColor }}>{card.role}</p>}
                    </div>
                    <div className="mt-2.5">
                      {mode === "work" && !credits ? (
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
                              coverUrl: candCover,
                              ...(candRef ? { reference: candRef } : {})
                            })
                          }
                          className={`w-full py-1.5 text-xs font-extrabold transition-colors ${
                            already
                              ? "bg-[#D4FF00] text-black"
                              : "bg-white text-black hover:bg-[#D4FF00] disabled:opacity-40"
                          }`}
                        >
                          {already ? "已锁定" : isSceneAward ? "借用封面" : "锁定席位"}
                        </button>
                      )}
                    </div>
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
                共 {shown.length} 位 · 第 {safeCreditPage + 1}/{creditTotalPages} 页
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safeCreditPage === 0}
                  onClick={() => setCreditPage((p) => Math.max(0, p - 1))}
                  className="border border-[#2A2A32] bg-[#18181D] px-3 py-1 font-bold text-white hover:border-[#D4FF00] disabled:opacity-40"
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={safeCreditPage >= creditTotalPages - 1}
                  onClick={() => setCreditPage((p) => Math.min(creditTotalPages - 1, p + 1))}
                  className="border border-[#2A2A32] bg-[#18181D] px-3 py-1 font-bold text-white hover:border-[#D4FF00] disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== PURE 2026 ANIME SHELF (Behavior tailored strictly by award type!) ===== */}
      {!isBookAward && myAnime.length > 0 && (
        <div>
          <p className="mb-2.5 flex flex-wrap items-center gap-2 text-sm font-bold text-white">
            <span className="street-num text-xs text-[#D4FF00]">2026 ANIME</span>
            <span>
              {isSubjectAward
                ? "2026 新番推荐（点击海报直接锁定）"
                : isCharacterOrPerson
                  ? `从 2026 新番中点选${kind === "person" ? "制作人员 / 声优" : "角色"}（点海报展开列表）`
                  : isMusicAward
                    ? "曲库没有新歌？点选 2026 新番借用封面并手填曲名"
                    : "从 2026 新番借用封面（点海报后补充单集 / 场面）"}
            </span>
          </p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {myAnime.slice(0, 20).map((anime) => {
              const ref = isSubjectAward ? { kind: "subject" as const, id: anime.bgmId } : undefined;
              const key = isSubjectAward
                ? nomineeKey({ title: anime.title, workTitle: "", reference: ref })
                : "";
              const already = Boolean(key && selectedKeys.has(key));
              return (
                <button
                  key={anime.animeId}
                  type="button"
                  disabled={disabled || already || loading}
                  onClick={() => handleClick2026Anime(anime)}
                  className={`group w-28 shrink-0 overflow-hidden rounded-sm border-2 text-left transition-all sm:w-32 ${
                    already
                      ? "border-[#D4FF00] bg-[#18181D] shadow-[3px_3px_0_#D4FF00]"
                      : "border-[#2A2A32] bg-[#18181D] opacity-90 hover:border-white hover:opacity-100"
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full bg-[#0E0E11]">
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
                    {isCharacterOrPerson && (
                      <span className="absolute inset-x-0 bottom-0 z-20 bg-black/80 py-1 text-center text-[10px] font-bold text-[#D4FF00] opacity-0 transition-opacity group-hover:opacity-100">
                        展开{kind === "person" ? "制作/声优" : "角色"} →
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 p-2 text-xs font-bold leading-4 text-white">
                    {anime.title}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===== GROUP SUGGESTIONS ===== */}
      {assisted && suggestions.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-sm font-bold text-white">群友已提名候选</span>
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
            {suggestions.slice(0, 12).map((cand) => {
              const already = selectedKeys.has(cand.key);
              return (
                <button
                  key={cand.key}
                  type="button"
                  disabled={disabled || already}
                  onClick={() => pick(cand)}
                  className={`flex items-center gap-3 rounded-sm border-2 p-2.5 text-left transition-all ${
                    already
                      ? "border-[#D4FF00] bg-[#18181D]"
                      : "border-[#2A2A32] bg-[#18181D] hover:border-white"
                  }`}
                >
                  <AnimeCover src={cand.coverUrl} title={cand.title} size="sm" className="h-14 w-10 shrink-0 rounded-none" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white">{cand.title}</p>
                    {cand.workTitle && <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">{cand.workTitle}</p>}
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 text-xs font-extrabold ${
                      already ? "bg-[#D4FF00] text-black" : "bg-[#2A2A32] text-white"
                    }`}
                  >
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
