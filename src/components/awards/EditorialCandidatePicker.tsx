"use client";

import { useEffect, useState } from "react";
import { AnimeCover } from "@/components/AnimeCover";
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
  bgmId: number | null;
  title: string;
  coverUrl: string | null;
  elo: number;
};

export function EditorialCandidatePicker({
  ceremonyId,
  award,
  initial,
  myAnime,
  selected,
  disabled,
  assisted = true,
  accentColor,
  onChoose
}: {
  ceremonyId: string;
  award: AwardDefinition;
  initial: SuggestedNominee[];
  myAnime: MyRankedAnime[];
  selected: Nominee[];
  disabled: boolean;
  assisted?: boolean;
  accentColor: string;
  onChoose: (candidate: Nominee) => void;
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

  const kind = referenceKindForAward(award);
  const targetKind = kind ?? "subject";
  const selectedKeys = new Set(selected.map(nomineeKey));
  const isSubjectAward = kind === "subject";
  const isSceneOrMusicAward = kind === null;

  useEffect(() => setSuggestions(initial), [initial]);
  useEffect(() => {
    setResults([]);
    setCredits(null);
    setSearchError("");
  }, [mode]);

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
    setResults([]);
    setCredits(null);
    try {
      const searchKind = mode === "work" ? "subject" : targetKind;
      const list = await featureRequest<ReferenceCard[]>(
        `/api/award-references?kind=${searchKind}&q=${encodeURIComponent(query.trim())}&music=${award.category === "音乐" && mode === "name"}`
      );
      setResults(list);
      if (!list.length) setSearchError("未检索到匹配条目，可尝试日文原名或直接手动添加。");
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "检索失败");
    } finally {
      setLoading(false);
    }
  }

  async function findCredits(work: ReferenceCard) {
    setLoading(true);
    setSearchError("");
    setCreditFilter("");
    try {
      setCredits(await featureRequest<ReferenceCard[]>(`/api/award-references?mode=credits&kind=${targetKind}&id=${work.reference.id}`));
      setSourceTitle(work.title);
      setSourceCover(work.coverUrl);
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

  function pickFromMyAnime(anime: MyRankedAnime) {
    if (isSubjectAward) {
      pick({
        title: anime.title,
        workTitle: "",
        coverUrl: anime.coverUrl ?? undefined,
        ...(anime.bgmId ? { reference: { kind: "subject", id: anime.bgmId } } : {})
      });
    } else if (isSceneOrMusicAward) {
      pick({
        title: `${anime.title} · `,
        workTitle: anime.title,
        coverUrl: anime.coverUrl ?? undefined
      });
    }
  }

  const shown = (credits ?? results).filter(
    (c) => !credits || normalizeNomineeText(`${c.title} ${c.subtitle} ${c.role}`).includes(normalizeNomineeText(creditFilter))
  );

  return (
    <div className="space-y-5">
      {/* Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(kind === "person" || kind === "character") && (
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
              按作品找{kind === "person" ? "制作人员" : "角色"}
            </button>
          </div>
        )}
        <input
          className="min-h-11 min-w-[200px] flex-1 rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3.5 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00] focus:shadow-none"
          value={query}
          maxLength={100}
          placeholder={
            mode === "work"
              ? "输入动画名，查找关联角色或制作人员…"
              : isSceneOrMusicAward
                ? "搜索所属动画借用海报，或下方手动添加…"
                : "搜索 Bangumi 动画 / 角色 / 人员…"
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

      {/* Bangumi Search Results */}
      {shown.length > 0 && (
        <div className="space-y-3 border-2 border-[#2A2A32] bg-[#0E0E11] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-extrabold text-white">
              {credits ? `《${sourceTitle}》关联列表` : "BANGUMI 检索结果"} · {shown.length}
            </p>
            <div className="flex items-center gap-2">
              {credits && (
                <input
                  className="h-9 w-44 rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-2.5 text-xs text-white"
                  placeholder="筛选职务或姓名"
                  value={creditFilter}
                  onChange={(e) => setCreditFilter(e.target.value)}
                />
              )}
              <button type="button" onClick={() => { setResults([]); setCredits(null); }} className="text-xs font-bold text-[#9CA3AF] hover:text-white">
                关闭结果 ✕
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.slice(0, 8).map((card) => {
              const candRef = kind ? card.reference : undefined;
              const candTitle = isSceneOrMusicAward ? `${card.title} · ` : card.title;
              const candWork = credits ? sourceTitle : isSceneOrMusicAward ? card.title : "";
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
                    <AnimeCover src={candCover} title={card.title} size="md" className="h-full w-full rounded-none border-0" />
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
                          onClick={() => void findCredits(card)}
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
                          {already ? "已锁定" : isSceneOrMusicAward ? "借用封面" : "锁定席位"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Row 1: My Ranked Anime in AniMatch (Steam-style high-contrast locked state) */}
      {(isSubjectAward || isSceneOrMusicAward) && myAnime.length > 0 && (
        <div>
          <p className="mb-2.5 flex flex-wrap items-center gap-2 text-sm font-bold text-white">
            <span className="street-num text-xs text-[#D4FF00]">YOUR TOP PICKS</span>
            <span>你在 AniMatch 排在前面的作品</span>
          </p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {myAnime.slice(0, 14).map((anime) => {
              const ref = isSubjectAward && anime.bgmId ? { kind: "subject" as const, id: anime.bgmId } : undefined;
              const key = nomineeKey({
                title: isSceneOrMusicAward ? `${anime.title} · ` : anime.title,
                workTitle: isSceneOrMusicAward ? anime.title : "",
                reference: ref
              });
              const already = selectedKeys.has(key);
              return (
                <button
                  key={anime.animeId}
                  type="button"
                  disabled={disabled || already}
                  onClick={() => pickFromMyAnime(anime)}
                  className={`group w-28 shrink-0 overflow-hidden rounded-sm border-2 text-left transition-all sm:w-32 ${
                    already
                      ? "border-[#D4FF00] bg-[#18181D] shadow-[3px_3px_0_#D4FF00]"
                      : "border-[#2A2A32] bg-[#18181D] opacity-85 hover:border-white hover:opacity-100"
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full bg-[#0E0E11]">
                    <AnimeCover src={anime.coverUrl} title={anime.title} size="md" className="h-full w-full rounded-none border-0" />
                    {already && (
                      <span className="absolute inset-x-0 bottom-0 z-20 bg-[#D4FF00] py-1 text-center text-[11px] font-black text-black">
                        已锁定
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

      {/* Row 2: Group Suggestions */}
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
