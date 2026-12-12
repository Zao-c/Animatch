"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { useRecoverableDraft } from "@/lib/use-recoverable-draft";
import { DraftRecoveryNotice } from "@/components/DraftRecoveryNotice";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TierAnimeCard } from "@/components/TierAnimeCard";
import { TierSharePanel } from "@/components/TierSharePanel";
import { TierShareCard } from "@/components/TierShareView";
import { CommunityDivergenceCard } from "@/components/CommunityDivergenceCard";
import { TasteRivalryCard } from "@/components/TasteRivalryCard";
import { PageShell } from "@/components/PageShell";
import { PoolTierConfigEditor } from "@/components/PoolTierConfigEditor";
import { RankingProgressCard } from "@/components/RankingProgressCard";
import { StatusHint } from "@/components/StatusHint";
import { AppBadge } from "@/components/ui/AppBadge";
import { AppButton, appButtonClasses } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { getAnimeDisplayTitle } from "@/lib/anime-display";
import { copyToClipboard } from "@/lib/clipboard";
import {
  clearManualTier,
  ApiClientError,
  createRecalibrationSession,
  createTierShare,
  getCommunityRanking,
  getPool,
  getTierList,
  saveManualTierList,
  updatePoolTierConfig,
  type CommunityRankingResponse,
  type PoolTierConfig,
  type PublicTierShare,
  type RecalibrationType,
  type TierListItem,
  type TierListResponse
} from "@/lib/client-api";
import { isCommunityBattleVisiblePool } from "@/lib/community-battle-visibility";
import { computeCommunityDivergence, buildPersonalItemList, type DivergenceResult } from "@/lib/community-divergence";
import { exportShareCardAsPng } from "@/lib/share-export";
import { DEFAULT_TIER_CONFIG, type TierRowConfig } from "@/lib/tier-config";
import { isSlowNetwork, prewarmCoverUrls } from "@/lib/cover-prewarm";
import { getAnimeCoverUrl } from "@/lib/anime-cover-url";
import { getCardCoverUrl } from "@/lib/smart-cover-url";
import {
  DEFAULT_TIER_LABELS,
  readTierLabels,
  resetTierLabels,
  saveTierLabels,
  type TierLabels
} from "@/lib/tier-labels";

function deriveTierStyles(rows: TierRowConfig[]) {
  const labelStyle: Record<string, string> = {};
  const borderStyle: Record<string, string> = {};

  for (const row of rows) {
    const colorVar = `--tier-color-${row.order}`;
    labelStyle[row.id] = `tier-row-bg text-slate-950`;
    borderStyle[row.id] = `border-white/10`;
  }

  return { labelStyle, borderStyle };
}

function cloneTiers(tiers: Record<string, TierListItem[]>): Record<string, TierListItem[]> {
  const result: Record<string, TierListItem[]> = {};
  for (const key of Object.keys(tiers)) {
    result[key] = [...tiers[key]];
  }
  return result;
}

function buildLocalTierExportShare(input: {
  poolId: string;
  runId: string;
  poolName: string;
  tierList: TierListResponse;
  tiers: Record<string, TierListItem[]>;
  tierRows: TierRowConfig[];
  tierLabels: TierLabels;
  generatedAt: Date;
}): PublicTierShare {
  const generatedAt = input.generatedAt.toISOString();

  return {
    token: `local-export-${input.runId}`,
    title: input.poolName,
    description: "本地导出图片，不会创建公开分享链接。",
    tierLabels: input.tierLabels,
    createdAt: generatedAt,
    snapshot: {
      version: 1,
      generatedAt,
      pool: {
        id: input.poolId,
        name: input.poolName
      },
      run: {
        id: input.runId
      },
      tiers: input.tierRows.map((row) => ({
        key: row.id,
        label: input.tierLabels[row.id] ?? row.label,
        color: row.color,
        items: (input.tiers[row.id] ?? []).map((item) => ({
          animeId: item.animeId,
          title: getAnimeDisplayTitle(item),
          subtitle: item.display?.subtitle ?? (item.titleCn ? item.title : undefined),
          coverUrl: getAnimeCoverUrl(item, { intent: "export" }),
          imageUrl: item.imageUrl,
          imageSmallUrl: item.imageSmallUrl,
          imageMediumUrl: item.imageMediumUrl,
          imageLargeUrl: item.imageLargeUrl,
          thumbnailUrl: item.thumbnailUrl,
          source: item.source,
          animeType: item.display?.animeType ?? item.animeType ?? undefined,
          tags: item.display?.tags ?? item.tags,
          elo: item.eloScore,
          isLocked: item.manualLocked,
          isEdited: item.manualTier !== null
        }))
      })),
      tierRows: input.tierRows,
      animeCount: input.tierRows.reduce((count, row) => count + (input.tiers[row.id]?.length ?? 0), 0),
      comparisonCount: input.tierList.effectiveComparisons,
      isInitialEstimate: input.tierList.totalComparisons === 0 || input.tierList.effectiveComparisons === 0
    }
  };
}

const RECALIBRATION_MODES: { type: RecalibrationType; title: string; body: string }[] = [
  { type: "SMART", title: "智能校准", body: "自动挑选最值得复核的组合。" },
  { type: "RANGE", title: "区间校准", body: "围绕某个 Tier 边界做微调。" },
  { type: "FOCUS", title: "焦点校准", body: "指定 1-3 部动画进行重点复核。" }
];

const fallbackScoreDistribution = {
  count: 0,
  mean: 1500,
  median: 1500,
  std: 120
};

const STALE_THRESHOLD_MS = 60 * 5000;
const TIER_PAGE_LOAD_RETRY_DELAYS_MS = [700, 1600];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function TierPage({
  params
}: {
  params: { poolId: string; runId: string };
}) {
  return <TierPageContent key={`${params.poolId}:${params.runId}`} params={params} />;
}

function TierPageContent({ params }: { params: { poolId: string; runId: string } }) {
  const router = useRouter();
  const [draftOwnerId, setDraftOwnerId] = useState<string | null>(null);
  const [poolName, setPoolName] = useState("当前番组");
  const [poolTierConfig, setPoolTierConfig] = useState<PoolTierConfig | null>(null);
  const [poolUpdatedAt, setPoolUpdatedAt] = useState<string | null>(null);
  const [tierList, setTierList] = useState<TierListResponse | null>(null);
  const [editableTiers, setEditableTiers] = useState<Record<string, TierListItem[]> | null>(null);
  const [dragSource, setDragSource] = useState<{ tier: string; animeId: string } | null>(null);
  const [sortStatus, setSortStatus] = useState("");
  const pendingTierFocus = useRef<{ animeId: string; controlId: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const isEditingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [tierConfigSaving, setTierConfigSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tierSaveConflict, setTierSaveConflict] = useState(false);
  const [showRecalibration, setShowRecalibration] = useState(false);
  const [recalibrationType, setRecalibrationType] = useState<RecalibrationType>("SMART");
  const [targetTier, setTargetTier] = useState<string>("a");
  const [focusIds, setFocusIds] = useState<string[]>([]);
  const [plannedCount, setPlannedCount] = useState(20);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [exportShowTitles, setExportShowTitles] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareStage, setShareStage] = useState<"saving" | "creating" | null>(null);
  const shareInFlight = useRef(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareCopyFallback, setShareCopyFallback] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareCreatedAt, setShareCreatedAt] = useState<string | null>(null);
  const [sharedVersion, setSharedVersion] = useState<string | null>(null);
  const [sharedLabels, setSharedLabels] = useState<string | null>(null);
  const [shareConflict, setShareConflict] = useState(false);
  const [showShareConfirm, setShowShareConfirm] = useState(false);
  const shareConfirmRef = useRef<HTMLDivElement>(null);
  const isTierBusy = isSaving || isSharing || tierConfigSaving;
  const [shareSnapshot, setShareSnapshot] = useState<PublicTierShare | null>(null);
  const exportCardRef = useRef<HTMLDivElement | null>(null);
  const [tierLabels, setTierLabels] = useState<TierLabels>(DEFAULT_TIER_LABELS);
  const [draftTierLabels, setDraftTierLabels] = useState<TierLabels>(DEFAULT_TIER_LABELS);
  const [showTierLabelEditor, setShowTierLabelEditor] = useState(false);
  const [showAdvancedActions, setShowAdvancedActions] = useState(false);
  const [compactBoard, setCompactBoard] = useState(true);
  const [showTierInfo, setShowTierInfo] = useState(false);
  const [canShowCommunityRanking, setCanShowCommunityRanking] = useState(false);
  const [communityRanking, setCommunityRanking] = useState<CommunityRankingResponse | null>(null);
  const [divergenceResult, setDivergenceResult] = useState<DivergenceResult | null>(null);
  const hasUnsavedChanges = isEditing && JSON.stringify(editableTiers) !== JSON.stringify(tierList?.tiers);
  const shareIsOutdated = shareUrl !== null && (hasUnsavedChanges || sharedVersion !== tierList?.shareVersion || sharedLabels !== JSON.stringify(tierLabels));
  const exportScopeDescription = hasUnsavedChanges
    ? "图片包含当前未保存的排序，导出不会保存到账号或创建公开链接。"
    : "图片按点击导出时的排序生成，不会创建公开链接。";
  useUnsavedChanges(hasUnsavedChanges);
  const draftOrder = Object.fromEntries(Object.entries(editableTiers ?? {}).map(([id, items]) => [id, items.map((item) => item.animeId)]));
  const savedOrder = Object.fromEntries(Object.entries(tierList?.tiers ?? {}).map(([id, items]) => [id, items.map((item) => item.animeId)]));
  const draftVersion = JSON.stringify({ tiers: savedOrder, rows: tierList?.tierRows, comparisons: tierList?.totalComparisons });
  const recovery = useRecoverableDraft(draftOwnerId ? `animatch:draft:tier:${draftOwnerId}:${params.poolId}:${params.runId}` : null, draftOrder, hasUnsavedChanges, draftVersion);

  useEffect(() => {
    if (!showShareConfirm) return;
    shareConfirmRef.current?.focus({ preventScroll: true });
    shareConfirmRef.current?.scrollIntoView({ block: "nearest" });
  }, [showShareConfirm]);

  useEffect(() => {
    const request = pendingTierFocus.current;
    if (!request || !isEditing) return;
    pendingTierFocus.current = null;
    const target = [request.controlId, `tier-adjust-${request.animeId}`, `tier-move-${request.animeId}`]
      .map((id) => document.getElementById(id))
      .find((element) => element && element.getClientRects().length > 0 && !element.matches(":disabled"));
    if (!target) return;
    target.focus({ preventScroll: true });
    target.closest("[data-tier-controls]")?.scrollIntoView({ block: "nearest" });
  }, [editableTiers, isEditing]);

  function restoreDraft() {
    if (!recovery.pending || !tierList) return;
    if (recovery.pending.baseVersion !== draftVersion && !window.confirm("服务器榜单已变化。仍要恢复上次的排序到编辑区？请检查后再保存。")) return;
    try {
      const order = recovery.pending.data;
      if (!order || typeof order !== "object" || Array.isArray(order)) throw new Error("暂存排序无效。");
      const rows = tierList.tierRows ?? DEFAULT_TIER_CONFIG.rows;
      const items = new Map(Object.values(tierList.tiers).flat().map((item) => [item.animeId, item]));
      const seen = new Set<string>();
      if (Object.keys(order).length !== rows.length || Object.keys(order).some((id) => !rows.some((row) => row.id === id))) throw new Error("档位已变化，无法直接恢复这份暂存排序。可放弃暂存后重新编辑。");
      const next: Record<string, TierListItem[]> = {};
      for (const row of rows) {
        if (!Array.isArray(order[row.id])) throw new Error("暂存档位无效。");
        next[row.id] = order[row.id].map((id) => {
          if (typeof id !== "string" || !items.has(id) || seen.has(id)) throw new Error("作品集合已变化，无法直接恢复这份暂存排序。可放弃暂存后重新编辑。");
          seen.add(id);
          return items.get(id)!;
        });
      }
      if (seen.size !== items.size) throw new Error("榜单有新增作品，无法直接恢复旧排序。可放弃暂存后重新编辑。");
      setEditableTiers(next);
      isEditingRef.current = true;
      setIsEditing(true);
      setError(null);
      recovery.dismiss();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "暂存排序无法恢复。"); }
  }

  const loadTierList = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    let lastError: unknown = null;

    for (let attempt = 0; attempt <= TIER_PAGE_LOAD_RETRY_DELAYS_MS.length; attempt += 1) {
      try {
        const [poolResult, tierResult] = await Promise.allSettled([
          getPool(params.poolId),
          getTierList(params.poolId, params.runId)
        ]);

        if (tierResult.status === "rejected") {
          throw tierResult.reason;
        }

        if (poolResult.status === "fulfilled") {
          const pool = poolResult.value;
          setPoolName(pool.name);
          setPoolTierConfig(pool.tierConfig ?? null);
          setPoolUpdatedAt(pool.updatedAt);
          setCanShowCommunityRanking(isCommunityBattleVisiblePool(pool));
        } else {
          setCanShowCommunityRanking(false);
        }

        const data = tierResult.value;
        setDraftOwnerId(data.draftOwnerId ?? null);
        setTierList(data);
        if (!isEditingRef.current) {
          setEditableTiers(cloneTiers(data.tiers));
        }
        setError(null);
        setIsLoading(false);
        return;
      } catch (reason: unknown) {
        lastError = reason;
        const retryDelay = TIER_PAGE_LOAD_RETRY_DELAYS_MS[attempt];
        if (retryDelay === undefined) {
          break;
        }
        await wait(retryDelay);
      }
    }

    setError(lastError instanceof Error ? lastError.message : "Tier List 暂时加载失败，请重试。");
    setIsLoading(false);
  }, [params.poolId, params.runId]);

  useEffect(() => {
    void loadTierList();
  }, [loadTierList]);

  useEffect(() => {
    if (canShowCommunityRanking && tierList !== null) {
      getCommunityRanking(params.poolId)
        .then((data) => {
          setCommunityRanking(data);
          setDivergenceResult(
            computeCommunityDivergence(
              buildPersonalItemList(tierList.tiers),
              tierList.tiers,
              tierList.tierRows ?? DEFAULT_TIER_CONFIG.rows,
              data.items
            )
          );
        })
        .catch(() => {
          setCommunityRanking(null);
          setDivergenceResult(null);
        });
    }
  }, [canShowCommunityRanking, tierList, params.poolId]);

  useEffect(() => {
    const labels = readTierLabels(params.poolId, params.runId);
    setTierLabels(labels);
    setDraftTierLabels(labels);
  }, [params.poolId, params.runId]);

  useEffect(() => {
    if (tierList === null) return;

    const allItems = Object.values(tierList.tiers).flat();
    if (allItems.length === 0) return;

    const coverUrls = allItems.map((item) =>
      getCardCoverUrl(item)
    );

    const limit = isSlowNetwork() ? 6 : 12;
    const controller = new AbortController();
    prewarmCoverUrls(coverUrls, { limit, signal: controller.signal });

    return () => controller.abort();
  }, [tierList]);

  function startEditing() {
    if (tierList === null || isTierBusy) {
      return;
    }

    setEditableTiers(cloneTiers(tierList.tiers));
    setSortStatus("");
    isEditingRef.current = true;
    setIsEditing(true);
    setError(null);
  }

  function cancelEditing() {
    if (isTierBusy || (hasUnsavedChanges && !window.confirm("放弃本次未保存的排序修改？"))) return;
    if (tierList !== null) {
      setEditableTiers(cloneTiers(tierList.tiers));
    }
    setIsEditing(false);
    isEditingRef.current = false;
    setError(null);
    recovery.dismiss();
  }

  async function persistCurrentTierOrder() {
    if (editableTiers === null || tierList === null) throw new Error("榜单尚未加载完成。");
    const data = await saveManualTierList(
      params.poolId,
      params.runId,
      tierRows.map((row) => ({
        tier: row.id,
        animeIds: (editableTiers[row.id] ?? []).map((item) => item.animeId)
      })),
      tierList.manualTierVersion
    );
    setTierList(data);
    setEditableTiers(cloneTiers(data.tiers));
    setIsEditing(false);
    isEditingRef.current = false;
    recovery.dismiss();
    return data;
  }

  async function handleSave() {
    if (editableTiers === null || tierList === null || isTierBusy) return;
    setIsSaving(true);
    setError(null);
    setTierSaveConflict(false);

    try {
      await persistCurrentTierOrder();
    } catch (reason) {
      const conflict = reason instanceof ApiClientError && reason.status === 409;
      setTierSaveConflict(conflict);
      setError(conflict
        ? "服务器上的个人 Tier 已更新。你的排序仍保留在本页，重新载入前不会覆盖服务器版本。"
        : reason instanceof Error ? reason.message : "保存最终设定失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleClearManual() {
    if (isTierBusy || tierList === null || !window.confirm("恢复系统排序会清除手动调整，确定继续？")) return;
    setIsSaving(true);
    setError(null);
    setTierSaveConflict(false);

    try {
      const data = await clearManualTier(params.poolId, params.runId, tierList.manualTierVersion);
      setTierList(data);
      setEditableTiers(cloneTiers(data.tiers));
      setIsEditing(false);
      isEditingRef.current = false;
    } catch (reason) {
      const conflict = reason instanceof ApiClientError && reason.status === 409;
      setTierSaveConflict(conflict);
      setError(conflict
        ? "服务器上的个人 Tier 已更新，恢复系统排序没有执行。请重新载入后重试。"
        : reason instanceof Error ? reason.message : "恢复系统排序失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCreateRecalibration() {
    if (isTierBusy || (hasUnsavedChanges && !window.confirm("排序尚未保存，确定离开并开始校准？"))) return;
    setIsSaving(true);
    setError(null);

    try {
      const result = await createRecalibrationSession(params.poolId, params.runId, {
        type: recalibrationType,
        targetTier: recalibrationType === "RANGE" ? targetTier : undefined,
        targetAnimeIds: recalibrationType === "FOCUS" ? focusIds.slice(0, 3) : undefined,
        plannedCount
      });
      router.push(
        `/pools/${params.poolId}/runs/${params.runId}/recalibrate/${result.session.id}`
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "创建校准会话失败");
      setIsSaving(false);
    }
  }

  async function handleSaveTierConfig(config: PoolTierConfig) {
    if (isTierBusy) return;
    if (poolUpdatedAt === null) {
      setError("番组信息尚未加载完成，请稍后重试。");
      return;
    }
    setTierConfigSaving(true);
    setError(null);

    try {
      const result = await updatePoolTierConfig(params.poolId, config, poolUpdatedAt);
      const data = await getTierList(params.poolId, params.runId);
      setPoolTierConfig(result.tierConfig);
      setPoolUpdatedAt(result.updatedAt);
      setTierList(data);
      setEditableTiers(cloneTiers(data.tiers));
      setIsEditing(false);
      isEditingRef.current = false;
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "保存 Tier 行配置失败");
    } finally {
      setTierConfigSaving(false);
    }
  }

  function openTierLabelEditor() {
    if (isTierBusy) return;
    setShowRecalibration(false);
    setDraftTierLabels(tierLabels);
    setShowTierLabelEditor(true);
  }

  function handleSaveTierLabels() {
    if (isTierBusy) return;
    const labels = saveTierLabels(params.poolId, params.runId, draftTierLabels);
    setTierLabels(labels);
    setDraftTierLabels(labels);
    setShowTierLabelEditor(false);
  }

  function handleResetTierLabels() {
    if (isTierBusy) return;
    const labels = resetTierLabels(params.poolId, params.runId);
    setTierLabels(labels);
    setDraftTierLabels(labels);
  }

  async function handleExportImage() {
    if (tierList === null || isExporting) {
      return;
    }

    setIsExporting(true);
    setExportError(null);
    setExportProgress("正在准备榜单…");
    const generatedAt = new Date();

    try {
      const share = buildLocalTierExportShare({
        poolId: params.poolId,
        runId: params.runId,
        poolName,
        tierList,
        tiers: visibleTiers ?? tierList.tiers,
        tierRows,
        tierLabels,
        generatedAt
      });
      setShareSnapshot(share);

      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });

      if (exportCardRef.current === null) {
        throw new Error("Export card not mounted");
      }

      await exportShareCardAsPng(exportCardRef.current, {
        onProgress: setExportProgress,
        filename: `animatch-tier-${poolName.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, "-").slice(0, 40)}`
      });
      setExportProgress(hasUnsavedChanges ? "图片已导出，包含点击导出时尚未保存的排序；导出未执行保存。" : "图片已导出，未创建公开链接。");
    } catch (reason) {
      setExportProgress(null);
      setExportError(
        reason instanceof Error
          ? `导出图片失败，当前排序仍保留，请重试。(${reason.message})`
          : "导出图片失败，当前排序仍保留，请重试。"
      );
    } finally {
      setIsExporting(false);
    }
  }

  async function handleCreateShare() {
    if (tierList === null || isTierBusy || shareInFlight.current || isInitialEstimate) {
      return;
    }

    shareInFlight.current = true;
    setIsSharing(true);
    setShareError(null);
    setShareConflict(false);
    setError(null);
    setTierSaveConflict(false);
    setShareCopied(false);
    setShareCopyFallback(false);
    let stage: "saving" | "creating" = hasUnsavedChanges ? "saving" : "creating";
    let savedBeforeSharing = false;
    setShareStage(stage);

    try {
      const source = hasUnsavedChanges ? await persistCurrentTierOrder() : tierList;
      savedBeforeSharing = hasUnsavedChanges;
      stage = "creating";
      setShareStage(stage);
      const result = await createTierShare({
        poolId: params.poolId,
        runId: params.runId,
        tierLabels,
        expectedVersion: source.shareVersion
      });
      const absoluteUrl = `${window.location.origin}${result.url}`;
      setShareToken(result.token);
      setShareUrl(absoluteUrl);
      setShareCreatedAt(result.createdAt);
      setSharedVersion(source.shareVersion);
      setSharedLabels(JSON.stringify(tierLabels));
      setShowShareConfirm(false);
      const copyResult = await copyToClipboard(absoluteUrl);
      if (copyResult.ok) {
        setShareCopied(true);
        setShareCopyFallback(false);
      } else {
        setShareCopied(false);
        setShareCopyFallback(true);
      }
      requestAnimationFrame(() => document.getElementById("tier-share-copy")?.focus());
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "请稍后重试。";
      const conflict = reason instanceof ApiClientError && reason.status === 409;
      if (stage === "saving") {
        setTierSaveConflict(conflict);
        setError(conflict ? "服务器上的个人 Tier 已更新。你的排序仍保留在本页，请重新载入后再编辑。" : message);
        setShareError(`排序保存结果未确认，尚未请求创建公开链接。${message}`);
      } else {
        setShareConflict(conflict);
        setShareError(`${savedBeforeSharing ? "排序已保存；" : ""}${conflict ? message : `分享链接暂未获取，请重试。${message}`}`);
      }
      requestAnimationFrame(() => {
        shareConfirmRef.current?.focus({ preventScroll: true });
        shareConfirmRef.current?.scrollIntoView({ block: "nearest" });
      });
    } finally {
      shareInFlight.current = false;
      setIsSharing(false);
      setShareStage(null);
    }
  }

  function openShareConfirmation() {
    if (isTierBusy) return;
    setShareError(null);
    setShowShareConfirm(true);
    if (showShareConfirm) {
      shareConfirmRef.current?.focus({ preventScroll: true });
      shareConfirmRef.current?.scrollIntoView({ block: "nearest" });
    }
  }

  function reloadServerTierList() {
    if (isTierBusy || (hasUnsavedChanges && !window.confirm("重新载入会丢弃本页未保存的排序，继续吗？"))) return;
    isEditingRef.current = false;
    setIsEditing(false);
    setTierSaveConflict(false);
    setShareConflict(false);
    setShareError(null);
    setShowShareConfirm(false);
    recovery.dismiss();
    void loadTierList();
  }

  function closeShareConfirmation() {
    if (isTierBusy) return;
    setShowShareConfirm(false);
    document.getElementById("tier-share-button")?.focus();
  }

  async function handleCopyShareUrl() {
    if (shareUrl === null) {
      return;
    }

    const result = await copyToClipboard(shareUrl);
    if (result.ok) {
      setShareCopied(true);
      setShareCopyFallback(false);
    } else {
      setShareCopied(false);
      setShareCopyFallback(true);
    }
  }

  function handleDrop(targetTierName: string, beforeAnimeId?: string) {
    if (!isEditing || isTierBusy || dragSource === null || editableTiers === null) {
      return;
    }

    if (beforeAnimeId === dragSource.animeId) {
      setDragSource(null);
      return;
    }

    const sourceItem = editableTiers[dragSource.tier].find(
      (item) => item.animeId === dragSource.animeId
    );

    if (sourceItem === undefined) {
      return;
    }

    setEditableTiers((current) => {
      if (current === null) {
        return current;
      }

      const next = cloneTiers(current);

      for (const row of tierRows) {
        next[row.id] = next[row.id].filter((item) => item.animeId !== sourceItem.animeId);
      }

      const insertIndex =
        beforeAnimeId === undefined
          ? next[targetTierName].length
          : Math.max(
              0,
              next[targetTierName].findIndex((item) => item.animeId === beforeAnimeId)
            );
      next[targetTierName].splice(insertIndex, 0, sourceItem);
      return next;
    });
    const targetLabel = tierLabels[targetTierName] ?? tierRows.find((row) => row.id === targetTierName)?.label ?? targetTierName;
    setSortStatus(`已移至 ${targetLabel} · ${getAnimeDisplayTitle(sourceItem)}`);
    setDragSource(null);
  }

  function moveAnimeToTier(animeId: string, targetTierId: string) {
    if (!isEditing || isTierBusy || editableTiers === null) {
      return;
    }

    const sourceTier = tierRows.find((row) =>
      (editableTiers[row.id] ?? []).some((item) => item.animeId === animeId)
    );
    const sourceItem = sourceTier
      ? editableTiers[sourceTier.id].find((item) => item.animeId === animeId)
      : undefined;
    const targetTier = tierRows.find((row) => row.id === targetTierId);

    if (!sourceTier || !sourceItem || !targetTier || sourceTier.id === targetTierId || !editableTiers[targetTierId]) return;

    const next = cloneTiers(editableTiers);
    next[sourceTier.id] = next[sourceTier.id].filter((item) => item.animeId !== animeId);
    next[targetTierId] = [...next[targetTierId], sourceItem];
    queueTierControlFocus(animeId);
    setEditableTiers(next);
    setSortStatus(`已移至 ${tierLabels[targetTierId] ?? targetTier.label}，第 ${next[targetTierId].length} 位 · ${getAnimeDisplayTitle(sourceItem)}`);
  }

  function moveAnimeWithinTier(tierId: string, animeId: string, direction: -1 | 1) {
    if (!isEditing || isTierBusy || editableTiers === null) {
      return;
    }

    const items = editableTiers[tierId] ?? [];
    const sourceIndex = items.findIndex((item) => item.animeId === animeId);
    const targetIndex = sourceIndex + direction;
    if (sourceIndex < 0 || targetIndex < 0 || targetIndex >= items.length) return;

    const next = cloneTiers(editableTiers);
    const [sourceItem] = next[tierId].splice(sourceIndex, 1);
    next[tierId].splice(targetIndex, 0, sourceItem);
    queueTierControlFocus(animeId);
    setEditableTiers(next);
    setSortStatus(`本档第 ${targetIndex + 1} / ${items.length} 位 · ${getAnimeDisplayTitle(sourceItem)}`);
  }

  function queueTierControlFocus(animeId: string) {
    const active = document.activeElement;
    pendingTierFocus.current = {
      animeId,
      controlId: active instanceof HTMLElement && active.closest("[data-tier-controls]")?.getAttribute("data-tier-controls") === animeId
        ? active.id
        : `tier-adjust-${animeId}`
    };
  }

  const visibleTiers = editableTiers ?? tierList?.tiers ?? null;
  const tierRows = useMemo(
    () => tierList?.tierRows ?? DEFAULT_TIER_CONFIG.rows,
    [tierList]
  );

  const tierStyles = useMemo(() => deriveTierStyles(tierRows), [tierRows]);

  const allAnime = useMemo(
    () => (tierList === null ? [] : tierRows.flatMap((row) => tierList.tiers[row.id] ?? [])),
    [tierList, tierRows]
  );
  const hasManualTierOverride = useMemo(
    () => allAnime.some((item) => item.manualTier !== null),
    [allAnime]
  );
  const scoreDistribution = tierList?.scoreDistribution ?? fallbackScoreDistribution;
  const isInitialEstimate =
    tierList !== null &&
    (tierList.totalComparisons === 0 || tierList.progress.stage === "EMPTY" || tierList.progress.stage === "DRAFTING");

  return (
    <PageShell>
      {recovery.pending && <DraftRecoveryNotice changed={recovery.pending.baseVersion !== draftVersion} onRestore={restoreDraft} onDiscard={recovery.dismiss} />}
      {recovery.storageError && <p role="alert" className="mb-4 text-sm text-amber-200">{recovery.storageError}</p>}
      <fieldset disabled={!!recovery.pending} className="min-w-0">
      <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap gap-2">
            <AppBadge tone="tier">我的 Tier List</AppBadge>
          </div>
          <h1 className="mt-3 break-words text-3xl font-black tracking-tight text-white sm:text-4xl">
            {poolName}
          </h1>
        </div>
      </div>


      {canShowCommunityRanking && showTierInfo ? (
        <AppCard className="mb-5 p-4" variant="soft">
          <div className="min-w-0">
            <AppBadge tone="source">社区大乱斗</AppBadge>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              这是你的个人榜单；它会匿名汇入社区榜，口味对照则会展示玩家昵称和共同作品的明显分歧。
            </p>
          </div>
        </AppCard>
      ) : null}

      {error ? (
        <div className="mb-5 space-y-3">
          <ErrorAlert message={error} />
          {tierSaveConflict ? (
            <AppButton
              type="button"
              variant="secondary"
              disabled={isLoading}
              onClick={reloadServerTierList}
            >
              丢弃本地修改并重新载入
            </AppButton>
          ) : null}
          {!tierSaveConflict ? (
            <AppButton type="button" onClick={reloadServerTierList} variant="secondary" disabled={isLoading || isTierBusy}>
              {isLoading ? "正在重新加载..." : "重新加载 Tier List"}
            </AppButton>
          ) : null}
        </div>
      ) : null}
      {exportError ? <ErrorAlert message={exportError} className="mb-5" /> : exportProgress ? (
        <p role="status" aria-live="polite" className="mb-4 text-sm text-slate-300">{exportProgress}</p>
      ) : null}

      {isLoading ? <ErrorAlert message="正在加载榜单..." tone="notice" className="mb-5" /> : null}
      {!isLoading && !isEditing && hasManualTierOverride ? (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-100">当前显示的是你此前手动调整并锁定的分档</p>
            <p className="mt-0.5 text-xs text-amber-200/80">
              手动分档会覆盖后续新对决算出的 Elo 排名。如果刚做完新对决、希望按最新对决分数自动排档，请恢复系统自动排序。
            </p>
          </div>
          <AppButton onClick={handleClearManual} disabled={isTierBusy} variant="secondary" size="sm" className="shrink-0">
            恢复自动算法排名
          </AppButton>
        </div>
      ) : null}
      {isEditing ? (
        <div className="sticky top-32 z-30 mb-5 flex flex-col items-stretch gap-2 rounded-xl border border-amber-400/30 bg-[#181b21] p-3 shadow-xl sm:flex-row sm:flex-wrap sm:items-center sm:justify-between xl:top-24">
          <p role="status" aria-atomic="true" className="min-w-0 flex-1 text-sm text-amber-100">
            {isSaving || shareStage === "saving" ? "正在保存排序…" : shareStage === "creating" ? "正在创建公开链接…" : hasUnsavedChanges ? recovery.ready && !recovery.storageError ? "未保存到账号 · 此标签页暂存" : "有未保存修改" : "编辑中 · 可拖动或用卡片菜单调整"}
            {sortStatus ? <span title={sortStatus} className="mt-1 line-clamp-2 text-xs text-zinc-300 [overflow-wrap:anywhere]">{sortStatus}</span> : null}
          </p>
          <div className="flex shrink-0 gap-2 [&>button]:flex-1 sm:[&>button]:flex-none"><AppButton onClick={handleSave} disabled={isTierBusy || !hasUnsavedChanges} variant="primary">{isSaving ? "保存中…" : "保存排序"}</AppButton><AppButton onClick={cancelEditing} disabled={isTierBusy} variant="ghost">取消编辑</AppButton></div>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2 xl:hidden">
        <AppButton onClick={handleExportImage} disabled={isExporting || tierList === null} aria-describedby="tier-export-scope-mobile" variant="primary">{isExporting ? "生成中..." : "导出图片"}</AppButton>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-zinc-200"
            checked={exportShowTitles}
            disabled={isExporting}
            onChange={(event) => setExportShowTitles(event.target.checked)}
          />
          显示作品名称
        </label>
        <a href="#tier-tools" className={appButtonClasses({ variant: "secondary" })}>设置与分享 ↓</a>
      </div>
      <p id="tier-export-scope-mobile" className="mb-4 text-xs leading-5 text-slate-400 xl:hidden">{exportScopeDescription}</p>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
      {tierList && visibleTiers ? (
        <div className="tier-export-surface">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white">作品分层</h2>
            <span className="text-sm text-zinc-400">{tierList.totalAnime} 部作品 · {tierList.effectiveComparisons} 场有效对决</span>
          </div>
          {showTierInfo ? <>
          <div className="mb-4 flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-white/[0.025] p-3">
            <Stat label="我的稳定度" value={tierList.confidenceScore.toFixed(1)} />
            <Stat label="当前阶段" value={tierList.progress.stageLabel} />
            <Stat
              label="有效对决"
              value={`${tierList.effectiveComparisons}/${tierList.progress.highConfidenceTarget}`}
            />
            <Stat label="总作品" value={String(tierList.totalAnime)} />
            {communityRanking !== null && communityRanking.totalParticipants > 0 ? (
              <Stat label="社区参与" value={`${communityRanking.totalParticipants} 人`} />
            ) : null}
          </div>
          <div className="mb-5">
            <RankingProgressCard progress={tierList.progress} compact />
          </div>
          </> : null}
          {isInitialEstimate && showTierInfo ? (
            <StatusHint
              label="初始估计"
              title={tierList.totalComparisons === 0 ? "还没有对决记录，榜单不是正式结果" : "对决样本还少，分档可能会明显变化"}
              description={
                tierList.totalComparisons === 0
                  ? "当前 Tier List 只是按初始分数生成的占位预览。先完成几轮对决后，再导出或分享会更可信。"
                  : "当前结果已经能作为临时参考，但稳定度还低。继续对决可以让相近作品重新排序，减少误分档。"
              }
              tone="warning"
              className="mb-5"
              actions={
                <Link
                  href={`/pools/${params.poolId}/runs/${params.runId}/match`}
                  className={appButtonClasses({ variant: "primary", size: "sm" })}
                >
                  继续对决
                </Link>
              }
            />
          ) : null}
        <div className="mb-3 flex flex-wrap gap-2">
          {!isEditing ? <AppButton onClick={startEditing} disabled={isTierBusy} variant="secondary" size="sm">调整排序</AppButton> : null}
          <AppButton variant="secondary" size="sm" aria-pressed={compactBoard} onClick={() => setCompactBoard((value) => !value)}>{compactBoard ? "切换大图详情" : "切换紧凑总览"}</AppButton>
          <AppButton
            onClick={() => setShowTierInfo((value) => !value)}
            variant="quiet"
            size="sm"
            aria-expanded={showTierInfo}
          >
            {showTierInfo ? "收起说明" : "榜单说明与初始估计"}
          </AppButton>
          {showTierInfo ? (
            <div className="mt-2 w-full space-y-3">
                <StatusHint
                  label="榜单说明"
                  title="系统排序来自两两对决"
                  description="每次选择都会更新作品的相对位置；手动最终设定不会删除对决历史，锁标记代表用户手动确认过最终排序。"
                  tone="guide"
                />
                {tierList.totalComparisons === 0 ? (
                  <StatusHint
                    label="初始估计"
                    title="还没有对决记录"
                    description="当前 Tier List 只是初始估计。完成几轮对决后，分数、分层和稳定度会更准确。"
                    tone="warning"
                  />
                ) : null}
              </div>
            ) : null}
          </div>

          <div role="region" aria-label="作品分层榜单" tabIndex={0} className={compactBoard && !isEditing ? "max-h-[70dvh] overflow-hidden overflow-y-auto overscroll-contain rounded-xl border border-white/[0.08] bg-[#14161b]" : "overflow-hidden rounded-xl border border-white/[0.08] bg-[#14161b]"}>
            {tierRows.map((row) => {
              const rowItems = visibleTiers?.[row.id] ?? [];
              return (
              <section
                key={row.id}
                onDragOver={(event) => {
                  if (isEditing && !isTierBusy) event.preventDefault();
                }}
                onDrop={(event) => {
                  if (!isEditing || isTierBusy) return;
                  event.preventDefault();
                  handleDrop(row.id);
                }}
                className="grid min-w-0 border-b border-white/[0.08] last:border-b-0 sm:grid-cols-[84px_minmax(0,1fr)]"
              >
                <div
                  className="flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-center sm:flex-col sm:justify-center"
                  style={{ backgroundColor: row.color }}
                >
                  <span className="max-w-full text-2xl font-black leading-tight text-slate-950 [overflow-wrap:anywhere]">
                    {tierLabels[row.id] ?? row.label}
                  </span>
                  <span className="text-xs font-semibold text-slate-950">{rowItems.length} 部</span>
                </div>
                {rowItems.length === 0 ? (
                  <div className="flex min-h-24 items-center bg-[#0f1115] px-4">
                    <p className="text-sm text-zinc-500">
                      {row.label} Tier 暂无作品。继续对决后作品会自动进入对应区间。
                    </p>
                  </div>
                ) : (
                  <div className={compactBoard && !isEditing ? "grid min-w-0 grid-cols-4 items-start gap-1.5 bg-[#0f1115] p-2 sm:grid-cols-[repeat(auto-fill,minmax(84px,1fr))]" : "grid min-w-0 grid-cols-2 items-start gap-2.5 bg-[#0f1115] p-2.5 min-[380px]:grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(124px,1fr))]"}>
                    {rowItems.map((item) => (
                      <TierAnimeCard
                        key={item.animeId}
                        item={item}
                        editable={isEditing}
                        disabled={isTierBusy}
                        compact={compactBoard && !isEditing}
                        scoreDistribution={scoreDistribution}
                        onDragStart={() => setDragSource({ tier: row.id, animeId: item.animeId })}
                        onDragEnd={() => setDragSource(null)}
                        onDropBefore={() => handleDrop(row.id, item.animeId)}
                        moveOptions={tierRows
                          .filter((candidate) => candidate.id !== row.id)
                          .map((candidate) => ({
                            id: candidate.id,
                            label: tierLabels[candidate.id] ?? candidate.label
                          }))}
                        onMoveToTier={(targetTierId) => moveAnimeToTier(item.animeId, targetTierId)}
                        onMoveEarlier={() => moveAnimeWithinTier(row.id, item.animeId, -1)}
                        onMoveLater={() => moveAnimeWithinTier(row.id, item.animeId, 1)}
                        canMoveEarlier={rowItems.findIndex((current) => current.animeId === item.animeId) > 0}
                        canMoveLater={rowItems.findIndex((current) => current.animeId === item.animeId) < rowItems.length - 1}
                      />
                    ))}
                  </div>
                )}
              </section>
              );
            })}
          </div>
        </div>
      ) : null}

      </div>
      <aside id="tier-tools" aria-label="榜单工具" className="min-w-0 scroll-mt-32 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto xl:pr-1">
        <h2 className="mb-3 text-base font-bold text-white">设置与分享</h2>
      <AppCard className="mb-4 p-3 sm:p-4" variant="soft">
        <div className="grid gap-3">
          <h2 className="sr-only">保存这份榜单</h2>
          {showTierInfo ? <p className="max-w-2xl text-xs leading-5 text-slate-400 ">
            Tier List 根据你的对决结果生成。手动调整只影响榜单展示和当前手动排序，不会改写对决历史。
          </p> : null}
          {isInitialEstimate ? (
            <p className="rounded-xl border border-amber-200/20 bg-amber-200/[0.06] px-3 py-2 text-xs font-medium leading-5 text-amber-100 lg:col-span-2">
              当前榜单仍是初始估计。可以导出留存，但完成至少一轮对决前不能创建公开分享链接。
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
          <AppButton
            onClick={handleExportImage}
            disabled={isExporting || tierList === null}
            aria-describedby="tier-export-scope"
            variant="primary"
          >
            {isExporting ? "生成中..." : "导出图片"}
          </AppButton>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 shrink-0 accent-zinc-200"
              checked={exportShowTitles}
              disabled={isExporting}
              onChange={(event) => setExportShowTitles(event.target.checked)}
            />
            显示作品名称
          </label>
          <AppButton
            id="tier-share-button"
            onClick={openShareConfirmation}
            aria-controls="tier-share-confirmation"
            aria-expanded={showShareConfirm}
            disabled={isTierBusy || tierList === null || isInitialEstimate}
            variant="secondary"
            title={isInitialEstimate ? "完成至少一轮对决后才能创建公开分享链接" : undefined}
          >
            {isSharing ? "生成分享链接中..." : "分享榜单"}
          </AppButton>
          </div>
          <p id="tier-export-scope" className="text-xs leading-5 text-slate-400">{exportScopeDescription}</p>
        </div>
        <div className="mt-4 flex flex-wrap gap-3 border-t border-anime-border pt-4">
          <Link href={`/pools/${params.poolId}/runs/${params.runId}/match`} className={appButtonClasses({ variant: "ghost" })}>
            继续对决
          </Link>
          <Link href={`/pools/${params.poolId}`} className={appButtonClasses({ variant: "ghost" })}>
            返回番组
          </Link>
          {canShowCommunityRanking ? (
            <Link
              href={`/pools/${params.poolId}#community-ranking`}
              className={appButtonClasses({ variant: "quiet" })}
            >
              查看社区榜单
            </Link>
          ) : null}
          <AppButton
            onClick={() => setShowAdvancedActions((value) => !value)}
            variant="quiet"
            aria-expanded={showAdvancedActions}
          >
            高级控制
          </AppButton>
        </div>
      </AppCard>
      <TierSharePanel
        shareError={showShareConfirm ? null : shareError}
        shareUrl={shareUrl}
        shareCopied={shareCopied}
        shareCopyFallback={shareCopyFallback}
        onCopyShareUrl={handleCopyShareUrl}
        createdAt={shareCreatedAt}
        isOutdated={shareIsOutdated}
        onCreateNewShare={openShareConfirmation}
        disabled={isTierBusy || isInitialEstimate}
      />      {showAdvancedActions ? (
      <AppCard className="mb-8 p-4" variant="soft">
        <div className="mb-4 flex flex-col gap-2 sm:flex-col sm:items-stretch">
          <div>
            <h2 className="text-lg font-semibold text-white">高级控制</h2>
            <p className="mt-1 text-sm text-slate-400">
              调整作品位置、修改分层名称，或通过更多对决校准排名。
            </p>
          </div>
          <AppButton onClick={() => { setShowTierLabelEditor(false); setShowRecalibration((value) => !value); }} variant="secondary">
            {showRecalibration ? "收起校准" : "校准榜单"}
          </AppButton>
        </div>
        <div className="flex flex-wrap gap-3">
          {isEditing ? (
            <>
              <AppButton onClick={handleSave} disabled={isTierBusy} variant="primary">
                保存最终设定
              </AppButton>
              <AppButton onClick={cancelEditing} disabled={isTierBusy} variant="ghost">
                取消编辑
              </AppButton>
            </>
          ) : (
            <AppButton onClick={startEditing} disabled={isTierBusy} variant="primary">
              编辑最终设定
            </AppButton>
          )}
          <AppButton onClick={handleClearManual} disabled={isTierBusy} variant="ghost">
            恢复系统排序
          </AppButton>
          <AppButton onClick={openTierLabelEditor} disabled={isTierBusy} variant="ghost">
            编辑分层标签
          </AppButton>
        </div>
        <details className="mt-4 border-t border-anime-border pt-3">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-slate-300">设置层级数量与颜色</summary>
          <PoolTierConfigEditor
            tierConfig={poolTierConfig}
            onSave={handleSaveTierConfig}
            isSaving={isTierBusy}
            compact
          />
        </details>
      </AppCard>

      ) : null}

      {showShareConfirm ? (
        <AppCard
          ref={shareConfirmRef}
          id="tier-share-confirmation"
          role="region"
          aria-labelledby="tier-share-confirm-title"
          tabIndex={-1}
          aria-busy={isSharing}
          className="mb-5 scroll-mt-40 border-white/15 p-4 focus:outline-none"
          variant="focus"
          onKeyDown={(event) => {
            if (event.key === "Escape" && !isTierBusy) { event.stopPropagation(); closeShareConfirmation(); }
          }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <AppBadge tone="source">公开快照</AppBadge>
              <h2 id="tier-share-confirm-title" className="mt-2 text-lg font-semibold text-white">创建可访问的榜单链接</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
                这会生成一份固定的公开快照。拿到链接的任何人都能查看当前榜单；之后的对决不会修改这份快照。
              </p>
              <p className="mt-2 text-sm leading-6 text-zinc-200">
                {hasUnsavedChanges ? "当前有未保存排序。确认后先保存到账号，再按保存成功的版本创建公开链接。" : "将按当前已保存排序和当前分层名称创建公开链接。之后的编辑不会更新这个链接。"}
              </p>
              {isSharing ? <p role="status" className="mt-2 text-sm text-slate-300">{shareStage === "saving" ? "正在保存当前排序…" : "正在创建公开链接…"}</p> : null}
              {shareError ? <ErrorAlert message={shareError} className="mt-3" /> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <AppButton type="button" onClick={closeShareConfirmation} disabled={isTierBusy} variant="quiet">
                取消
              </AppButton>
              {shareConflict || tierSaveConflict ? (
                <AppButton type="button" onClick={reloadServerTierList} disabled={isTierBusy || isLoading} variant="secondary">重新载入后确认</AppButton>
              ) : (
                <AppButton type="button" onClick={handleCreateShare} disabled={isTierBusy} variant="primary">
                  {isSharing ? shareStage === "saving" ? "保存中…" : "创建中…" : hasUnsavedChanges ? "保存并创建公开链接" : "确认创建公开链接"}
                </AppButton>
              )}
            </div>
          </div>
        </AppCard>
      ) : null}

      {showTierLabelEditor ? (
        <AppCard className="mb-8 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <AppBadge tone="source">显示设置</AppBadge>
              <h2 className="mt-3 text-2xl font-black text-white">编辑分层标签</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                仅修改显示名称，不影响 Elo、对决历史和分层排序。
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <AppButton onClick={handleSaveTierLabels} disabled={isTierBusy} variant="primary">
                保存
              </AppButton>
              <AppButton onClick={handleResetTierLabels} disabled={isTierBusy} variant="ghost">
                重置默认
              </AppButton>
              <AppButton onClick={() => setShowTierLabelEditor(false)} variant="ghost">
                取消
              </AppButton>
            </div>
          </div>
          <div className="mt-5 grid gap-3 grid-cols-2">
            {tierRows.map((row) => (
              <label key={row.id} className="block">
                <span className="text-sm text-slate-300">{row.id}</span>
                <input
                  value={draftTierLabels[row.id] ?? row.label}
                  onChange={(event) =>
                    setDraftTierLabels((current) => ({
                      ...current,
                      [row.id]: event.target.value
                    }))
                  }
                  maxLength={24}
                  disabled={isTierBusy}
                  className="anime-field mt-2"
                />
              </label>
            ))}
          </div>
        </AppCard>
      ) : null}

      {showAdvancedActions && showRecalibration ? (
        <AppCard className="mb-8 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <AppBadge tone="source">排名校准</AppBadge>
              <h2 className="mt-3 text-2xl font-black text-white">微调你的榜单边界</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                选择校准方式和计划场数，系统会优先选择分数接近、信息不足或未直接比较过的作品。
              </p>
            </div>
            <AppButton onClick={handleCreateRecalibration} disabled={isTierBusy} variant="primary">
              开始校准
            </AppButton>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {RECALIBRATION_MODES.map((mode) => {
              const selected = recalibrationType === mode.type;
              return (
                <button
                  key={mode.type}
                  type="button"
                  onClick={() => setRecalibrationType(mode.type)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    selected
                      ? "border-white/35 bg-white/[0.08]"
                      : "border-white/10 bg-[#14161b] hover:border-white/20"
                  }`}
                >
                  <h3 className="font-semibold text-white">{mode.title}</h3>
                  <p className="mt-2 text-sm leading-5 text-slate-400">{mode.body}</p>
                </button>
              );
            })}
          </div>

          <div className="mt-5 grid gap-4 grid-cols-1">
            <label className="block">
              <span className="text-sm text-slate-300">目标 Tier</span>
              <select
                value={targetTier}
                onChange={(event) => setTargetTier(event.target.value)}
                disabled={recalibrationType !== "RANGE"}
                className="anime-field mt-2 disabled:opacity-50"
              >
                {tierRows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm text-slate-300">计划场数</span>
              <input
                type="number"
                min={1}
                max={50}
                value={plannedCount}
                onChange={(event) => setPlannedCount(Number(event.target.value))}
                className="anime-field mt-2"
              />
            </label>
          </div>

          {recalibrationType === "FOCUS" ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {allAnime.map((item) => {
                const selected = focusIds.includes(item.animeId);
                return (
                  <button
                    key={item.animeId}
                    onClick={() =>
                      setFocusIds((current) =>
                        selected
                          ? current.filter((id) => id !== item.animeId)
                          : current.length >= 3
                            ? current
                            : [...current, item.animeId]
                      )
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                      selected
                        ? "border-zinc-100 bg-zinc-100 text-zinc-950"
                        : "border-white/15 text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {getAnimeDisplayTitle(item)}
                  </button>
                );
              })}
            </div>
          ) : null}
        </AppCard>
      ) : null}

      {divergenceResult !== null && canShowCommunityRanking ? (
        <CommunityDivergenceCard
          result={divergenceResult}
          className="mt-8"
        />
      ) : null}

      </aside>
      </div>

      <TasteRivalryCard scope={`pool:${params.poolId}`} />

      {visibleTiers ? (
        <div className="tiermaker-export-host" aria-hidden="true">
          <div ref={exportCardRef}>
            {shareSnapshot !== null ? (
              <TierShareCard share={shareSnapshot} exportMode showItemTitles={exportShowTitles} />
            ) : null}
          </div>
        </div>
      ) : null}
      </fieldset>
    </PageShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="inline-flex min-h-9 items-center gap-2 rounded-full border border-white/10 bg-[#14161b] px-3 text-xs text-slate-400">
      <span>{label}</span>
      <span className="font-black text-white">{value}</span>
    </div>
  );
}
