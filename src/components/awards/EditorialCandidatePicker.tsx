"use client";

import { useEffect, useState } from "react";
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

export function EditorialCandidatePicker({
  ceremonyId,
  award,
  initial,
  selected,
  disabled,
  assisted = true,
  accentColor,
  onChoose
}: {
  ceremonyId: string;
  award: AwardDefinition;
  initial: SuggestedNominee[];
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
  const [creditFilter, setCreditFilter] = useState("");

  const kind = referenceKindForAward(award);
  const targetKind = kind ?? "subject";
  const selectedKeys = new Set(selected.map(nomineeKey));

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
      // ignore silent refresh errors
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
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "关联列表加载失败");
    } finally {
      setLoading(false);
    }
  }

  function pick(candidate: Pick<Nominee, "title" | "workTitle" | "reference">) {
    if (disabled || selectedKeys.has(nomineeKey(candidate))) return;
    onChoose({ ...candidate, reason: "", mediaUrl: "" });
  }

  const shown = (credits ?? results).filter(
    (c) => !credits || normalizeNomineeText(`${c.title} ${c.subtitle} ${c.role}`).includes(normalizeNomineeText(creditFilter))
  );

  return (
    <div className="space-y-4">
      {/* Search Bar (Steam-style inline search) */}
      <div className="flex flex-wrap items-center gap-2">
        {(kind === "person" || kind === "character") && (
          <div className="flex border border-[#171614]/20 bg-[#fffdf9] text-xs">
            <button
              type="button"
              onClick={() => setMode("name")}
              className={`px-3 py-2 ${mode === "name" ? "bg-[#171614] text-[#f6f3ec]" : "text-[#57534e]"}`}
            >
              按名字搜
            </button>
            <button
              type="button"
              onClick={() => setMode("work")}
              className={`px-3 py-2 ${mode === "work" ? "bg-[#171614] text-[#f6f3ec]" : "text-[#57534e]"}`}
            >
              按作品找{kind === "person" ? "制作人员" : "角色"}
            </button>
          </div>
        )}
        <input
          className="min-h-10 min-w-[200px] flex-1 rounded-none border border-[#171614]/20 bg-[#fffdf9] px-3 py-2 text-sm text-[#171614] placeholder:text-[#8a847b] focus:border-[#171614]"
          value={query}
          maxLength={100}
          placeholder={mode === "work" ? "输入动画名称，查找相关人员或角色…" : "搜索 Bangumi 作品 / 角色 / 人员…"}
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
          className="min-h-10 bg-[#171614] px-4 text-xs font-medium text-[#f6f3ec] transition-colors hover:bg-[#b93a32] disabled:opacity-40"
        >
          {loading ? "检索中…" : "检索"}
        </button>
      </div>

      {searchError && <p role="alert" className="text-xs text-[#b93a32]">{searchError}</p>}

      {/* Bangumi Search Results Grid */}
      {shown.length > 0 && (
        <div className="space-y-2 border border-[#171614]/15 bg-[#fffdf9] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#171614]">
              {credits ? `《${sourceTitle}》关联列表` : "检索结果"}（{shown.length}）
            </p>
            <div className="flex items-center gap-2">
              {credits && (
                <input
                  className="h-8 w-40 rounded-none border border-[#171614]/20 bg-[#f6f3ec] px-2 text-xs text-[#171614]"
                  placeholder="筛选职务或姓名"
                  value={creditFilter}
                  onChange={(e) => setCreditFilter(e.target.value)}
                />
              )}
              <button
                type="button"
                onClick={() => { setResults([]); setCredits(null); }}
                className="text-xs text-[#57534e] hover:text-[#171614]"
              >
                收起结果
              </button>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {shown.slice(0, 9).map((card) => {
              const key = nomineeKey({ title: card.title, workTitle: credits ? sourceTitle : "", reference: card.reference });
              const already = selectedKeys.has(key);
              return (
                <div
                  key={`${card.reference.kind}:${card.reference.id}`}
                  className={`flex flex-col justify-between border p-3 text-left transition-colors ${
                    already ? "border-[#b93a32] bg-[#f9e7e5]/60" : "border-[#171614]/12 bg-[#f6f3ec]/50 hover:border-[#171614]/40"
                  }`}
                >
                  <div>
                    <p className="line-clamp-2 text-xs font-bold text-[#171614]">{card.title}</p>
                    {card.subtitle && <p className="mt-0.5 line-clamp-1 text-[11px] text-[#57534e]">{card.subtitle}</p>}
                    {card.role && <p className="mt-1 text-[11px] font-medium" style={{ color: accentColor }}>{card.role}</p>}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <a
                      href={referenceUrl(card.reference)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-[#8a847b] hover:text-[#171614] hover:underline"
                    >
                      Bangumi ↗
                    </a>
                    {mode === "work" && !credits ? (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void findCredits(card)}
                        className="border border-[#171614]/25 bg-[#fffdf9] px-2.5 py-1 text-[11px] font-medium text-[#171614] hover:border-[#171614]"
                      >
                        查看列表
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled || already}
                        onClick={() => pick({ title: card.title, workTitle: credits ? sourceTitle : "", reference: card.reference })}
                        className={`px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          already
                            ? "border border-[#b93a32] text-[#b93a32]"
                            : "bg-[#171614] text-[#f6f3ec] hover:bg-[#b93a32] disabled:opacity-40"
                        }`}
                      >
                        {already ? "已提名" : "提名"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Group Suggestions Cards (Steam-style one-click tiles) */}
      {assisted && suggestions.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#57534e]">群友已提名的候选（点击直接复用）</span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshSuggestions()}
              className="text-[11px] text-[#8a847b] hover:text-[#171614]"
            >
              {refreshing ? "更新中…" : "刷新"}
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.slice(0, 12).map((cand) => {
              const already = selectedKeys.has(cand.key);
              return (
                <button
                  key={cand.key}
                  type="button"
                  disabled={disabled || already}
                  onClick={() => pick(cand)}
                  className={`flex items-center justify-between gap-2 border px-3 py-2.5 text-left transition-colors ${
                    already
                      ? "border-[#b93a32] bg-[#f9e7e5]/70"
                      : "border-[#171614]/15 bg-[#fffdf9] hover:border-[#171614]"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#171614]">{cand.title}</p>
                    {cand.workTitle && <p className="mt-0.5 truncate text-[11px] text-[#57534e]">{cand.workTitle}</p>}
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 text-[11px] font-medium ${
                      already ? "text-[#b93a32]" : "bg-[#ede9df] text-[#171614]"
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
