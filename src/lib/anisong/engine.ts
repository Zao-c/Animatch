import { updateElo } from "@/lib/elo";
import { pickNextPair, type ScoreItem } from "@/lib/ranking-pairing";
import { makePairKey } from "@/lib/pair-key";
import { buildRankingProgress } from "@/lib/ranking-progress";
import { buildTierList } from "@/lib/tier";
import { DEFAULT_TIER_CONFIG } from "@/lib/tier-config";
import type { SongDocument, SongTrack, SongSnapshot } from "./types";
import { preferredSongCover } from "./cover-quality";
import { chooseQuickSongPair } from "./quick-match";

export type SongScore = ScoreItem & { track: SongTrack; manualTier: string | null; manualLocked: boolean };

// Derive scores exclusively from the ledger: undo and reload cannot drift from the votes.
export function rankSongs(document: SongDocument) {
  const selected = new Set(document.candidateIds ?? document.tracks.map(t => t.id));
  const scores = new Map<string, SongScore>(document.tracks.map(track => [track.id, {
    animeId: track.id, track, eloScore: 1500, uncertainty: 350, compareCount: 0,
    isHidden: false, manualTier: document.manualTiers[track.id] ?? null,
    manualLocked: Boolean(document.manualTiers[track.id])
  }]));
  let effectiveComparisons = 0;
  for (const event of document.events) {
    const left = scores.get(event.leftId);
    const right = scores.get(event.rightId);
    if (!left || !right || left === right) continue;
    if (event.result === "LEFT_UNSEEN") { left.isHidden = true; continue; }
    if (event.result === "RIGHT_UNSEEN") { right.isHidden = true; continue; }
    if (event.result === "SKIP") continue;
    if (!selected.has(left.animeId) || !selected.has(right.animeId)) continue;
    const next = updateElo({ leftElo: left.eloScore, rightElo: right.eloScore,
      leftCompareCount: left.compareCount, rightCompareCount: right.compareCount,
      leftUncertainty: left.uncertainty, rightUncertainty: right.uncertainty, result: event.result });
    left.eloScore = next.leftEloAfter;
    right.eloScore = next.rightEloAfter;
    left.uncertainty = next.leftUncertaintyAfter;
    right.uncertainty = next.rightUncertaintyAfter;
    left.compareCount++;
    right.compareCount++;
    effectiveComparisons++;
  }
  const all = [...scores.values()].sort((a, b) => b.eloScore - a.eloScore || a.animeId.localeCompare(b.animeId));
  const active = all.filter(s => !s.isHidden && selected.has(s.animeId));
  // Unheard/uncompared songs must never acquire a fabricated automatic tier.
  const ranked = active.filter(s => s.compareCount > 0 || s.manualLocked);
  const pending = active.filter(s => s.compareCount === 0 && !s.manualLocked);
  const progress = buildRankingProgress({ totalItems: active.length, effectiveComparisons });
  const tiers = buildTierList(ranked, DEFAULT_TIER_CONFIG.rows);
  // Equal automatic ratings share the median tier of their group, not an ID-dependent rank.
  const automatic = ranked.filter(s => !s.manualLocked);
  const groups = new Map<number, SongScore[]>();
  for (const score of automatic) {
    const key = Math.round(score.eloScore * 1e6);
    const group = groups.get(key);
    if (group) group.push(score);
    else groups.set(key, [score]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const middle = group[Math.floor(group.length / 2)];
    const target = DEFAULT_TIER_CONFIG.rows.find(row => tiers[row.id].some(s => s.animeId === middle.animeId))!.id;
    const ids = new Set(group.map(s => s.animeId));
    for (const row of DEFAULT_TIER_CONFIG.rows) tiers[row.id] = tiers[row.id].filter(s => !ids.has(s.animeId));
    tiers[target].push(...group);
  }
  for (const row of DEFAULT_TIER_CONFIG.rows) {
    const saved = document.manualOrder?.[row.id];
    const positions = new Map((Array.isArray(saved) ? saved : []).map((id, index) => [id, index]));
    tiers[row.id].sort((a, b) => {
      const ai = positions.get(a.animeId), bi = positions.get(b.animeId);
      if (ai !== undefined && bi !== undefined) return ai - bi;
      if (ai !== undefined) return -1;
      if (bi !== undefined) return 1;
      return Number(b.manualLocked) - Number(a.manualLocked) || b.eloScore - a.eloScore || a.animeId.localeCompare(b.animeId);
    });
  }
  return { scores: all, active, pending, hidden: all.filter(s => s.isHidden && selected.has(s.animeId)),
    excluded: all.filter(s => !selected.has(s.animeId)),
    tiers, progress };
}

function pairingRandom(document: SongDocument) {
  const seed = JSON.stringify([document.tracks.map(t => t.id), document.candidateIds, document.events.map(e => e.id)]);
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => { state += 0x6d2b79f5; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Bound pair scoring for annual playlists; retain low-exposure and rank-wide candidates. */
export function songPairingCandidates<T extends ScoreItem>(scores: T[], random: () => number): T[] {
  if (scores.length <= 128) return scores;
  const shuffled = scores.map(score => ({ score, jitter: random() })).sort((a, b) => a.jitter - b.jitter);
  const selected = new Map<string, T>();
  const add = (score: T) => selected.set(score.animeId, score);
  [...shuffled].sort((a, b) => a.score.compareCount - b.score.compareCount).slice(0, 64).forEach(({ score }) => add(score));
  shuffled.slice(0, 32).forEach(({ score }) => add(score));
  const offset = random();
  for (let index = 0; index < 32; index++) add(scores[Math.floor((index + offset) * scores.length / 32)]);
  return [...selected.values()];
}

export function nextSongPair(document: SongDocument, random: () => number = pairingRandom(document),
  ranking = rankSongs(document)
) {
  const compared = new Set(document.events.filter(e => ["LEFT_WIN", "RIGHT_WIN", "DRAW"].includes(e.result))
    .map(e => makePairKey(e.leftId, e.rightId)));
  const recent = new Set(document.events.slice(-12).map(e => makePairKey(e.leftId, e.rightId)));
  const quick = document.matchMode === "quick"
    ? chooseQuickSongPair(ranking.active, document.events, random) : null;
  const pair = quick ? { leftAnimeId: quick[0], rightAnimeId: quick[1] }
    : document.matchMode === "quick" ? null
    : pickNextPair(songPairingCandidates(ranking.active, random), compared, recent, { stage: ranking.progress.stage, random });
  if (!pair) return null;
  const left = document.tracks.find(t => t.id === pair.leftAnimeId)!;
  const right = document.tracks.find(t => t.id === pair.rightAnimeId)!;
  return random() < 0.5 ? { left, right } : { left: right, right: left };
}

export function songSnapshot(title: string, document: SongDocument, ranking = rankSongs(document)): SongSnapshot {
  const rows = [...DEFAULT_TIER_CONFIG.rows.map(row => ({ ...row, scores: ranking.tiers[row.id] })),
    { id: "pending", label: "待比较", color: "#64748b", scores: ranking.pending },
    { id: "hidden", label: "未听过", color: "#475569", scores: ranking.hidden }];
  return { version: 1, title, capturedAt: new Date().toISOString(), comparisons: ranking.progress.effectiveComparisons,
    rows: rows.map(row => ({ id: row.id, label: row.label, color: row.color, songs: row.scores.map(s => ({
      id: s.track.id, title: s.track.title, artist: s.track.artist, anime: s.track.anime, kind: s.track.kind, manual: s.manualLocked, coverUrl: preferredSongCover(s.track.coverUrl)
    })) })) };
}
