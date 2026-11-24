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
      if (!list.length) setSearchError("没有找到匹配资料，可尝试日文原名或直接手动添加。");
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
      // Borrow the anime's poster & fill workTitle; user can refine the episode/OP/scene title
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
      <div className="flex flex-wrap items-center gap-2.5">
        {(kind === "person" || kind === "character") && (
          <div className="flex overflow-hidden rounded-xl border border-white/15 bg-[#0c0d10] text-sm">
            <button
              type="button"
              onClick={() => setMode("name")}
              className={`px-3.5 py-2 transition-colors ${mode === "name" ? "bg-white font-semibold text-zinc-950" : "text-zinc-400 hover:text-white"}`}
            >
              按名字搜
            </button>
            <button
              type="button"
              onClick={() => setMode("work")}
              className={`px-3.5 py-2 transition-colors ${mode === "work" ? "bg-white font-semibold text-zinc-950" : "text-zinc-400 hover:text-white"}`}
            >
              按作品找{kind === "person" ? "制作人员" : "角色"}
            </button>
          </div>
        )}
        <input
          className="anime-field min-w-[220px] flex-1"
          value={query}
          maxLength={100}
          placeholder={
            mode === "work"
              ? "输入动画名，查看关联角色或制作人员…"
              : isSceneOrMusicAward
                ? "搜索所属动画借用封面，或直接下方手动添加…"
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
          className="min-h-11 rounded-xl bg-white px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40"
        >
          {loading ? "检索中…" : "检索"}
        </button>
      </div>

      {searchError && <p role="alert" className="text-sm text-rose-300">{searchError}</p>}

      {/* Bangumi Search Results Poster Wall */}
      {shown.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0c0d10]/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white">
              {credits ? `《${sourceTitle}》关联列表` : "Bangumi 检索结果"}（{shown.length}）
            </p>
            <div className="flex items-center gap-2">
              {credits && (
                <input
                  className="h-9 w-44 rounded-lg border border-white/15 bg-[#14161b] px-3 text-xs text-white"
                  placeholder="筛选职务或姓名"
                  value={creditFilter}
                  onChange={(e) => setCreditFilter(e.target.value)}
                />
              )}
              <button type="button" onClick={() => { setResults([]); setCredits(null); }} className="text-xs text-zinc-400 hover:text-white">
                收起结果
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
                  className={`flex flex-col overflow-hidden rounded-xl border transition-colors ${
                    already ? "border-rose-400 bg-rose-500/15" : "border-white/10 bg-[#14161b] hover:border-white/30"
                  }`}
                >
                  <div className="relative aspect-[3/4] w-full bg-[#0f1115]">
                    <AnimeCover src={candCover} title={card.title} size="md" className="h-full w-full rounded-none border-0" />
                    <a
                      href={referenceUrl(card.reference)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="absolute right-1.5 top-1.5 z-20 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] text-zinc-200 hover:bg-black"
                    >
                      BGM ↗
                    </a>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <p className="line-clamp-2 text-sm font-semibold text-white" title={card.title}>{card.title}</p>
                      {card.role && <p className="mt-0.5 truncate text-xs" style={{ color: accentColor }}>{card.role}</p>}
                    </div>
                    <div className="mt-3">
                      {mode === "work" && !credits ? (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void findCredits(card)}
                          className="w-full rounded-lg border border-white/20 bg-white/[0.06] py-1.5 text-xs font-medium text-white hover:bg-white/[0.12]"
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
                          className={`w-full rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                            already
                              ? "border border-rose-400/50 bg-rose-500/20 text-rose-200"
                              : "bg-white text-zinc-950 hover:bg-rose-100 disabled:opacity-40"
                          }`}
                        >
                          {already ? "已提名" : isSceneOrMusicAward ? "以此动画为封面" : "提名"}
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

      {/* Row 1 (Steam-style): My Ranked / Watched Anime in AniMatch */}
      {(isSubjectAward || isSceneOrMusicAward) && myAnime.length > 0 && (
        <div>
          <p className="mb-2.5 text-sm font-medium text-zinc-300">
            你在 AniMatch 排在前面的作品
            <span className="ml-2 text-xs font-normal text-zinc-500">
              {isSceneOrMusicAward ? "点击借用封面并补充具体单集 / 曲目 / 场面" : "点击海报直接提名"}
            </span>
          </p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {myAnime.slice(0, 14).map((anime) => {
              const ref = isSubjectAward && anime.bgmId ? { kind: "subject" as const, id: anime.bgmId } : undefined;
              const key = nomineeKey({ title: isSceneOrMusicAward ? `${anime.title} · ` : anime.title, workTitle: isSceneOrMusicAward ? anime.title : "", reference: ref });
              const already = selectedKeys.has(key);
              return (
                <button
                  key={anime.animeId}
                  type="button"
                  disabled={disabled || already}
                  onClick={() => pickFromMyAnime(anime)}
                  className={`group w-28 shrink-0 overflow-hidden rounded-xl border text-left transition-all sm:w-32 ${
                    already
                      ? "border-rose-400 ring-2 ring-rose-400/40"
                      : "border-white/10 bg-[#14161b] hover:border-white/35"
                  }`}
                >
                  <div className="relative aspect-[3/4] w-full">
                    <AnimeCover src={anime.coverUrl} title={anime.title} size="md" className="h-full w-full rounded-none border-0" />
                    {already && (
                      <span className="absolute inset-x-0 bottom-0 z-20 bg-rose-500/90 py-1 text-center text-[11px] font-bold text-white">
                        已提名
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 p-2 text-xs font-medium leading-4 text-zinc-200 group-hover:text-white">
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
            <span className="text-sm font-medium text-zinc-300">群友已提名的候选</span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshSuggestions()}
              className="text-xs text-zinc-400 hover:text-white"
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
                  className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                    already
                      ? "border-rose-400/60 bg-rose-500/15"
                      : "border-white/10 bg-[#14161b] hover:border-white/30"
                  }`}
                >
                  <AnimeCover src={cand.coverUrl} title={cand.title} size="sm" className="h-14 w-10 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{cand.title}</p>
                    {cand.workTitle && <p className="mt-0.5 truncate text-xs text-zinc-400">{cand.workTitle}</p>}
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      already ? "text-rose-300" : "bg-white/10 text-zinc-100"
                    }`}
                  >
                    {already ? "已选" : "+ 提名"}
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
