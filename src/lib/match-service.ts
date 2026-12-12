import {
  PoolComparisonMode,
  PoolComparisonResult,
  Prisma,
  RecalibrationSessionStatus,
  WatchStatus,
  type Anime,
  type PoolComparison,
  type UserPoolScore
} from "@prisma/client";
import { AppError } from "./app-error";
import { toPublicAnime } from "./anime-service";
import { getEffectiveAnimeDisplay, type EffectiveAnimeDisplay } from "./anime-display";
import { prisma } from "./db";
import { expectedScore, getKFactor, updateElo, type EloResult } from "./elo";
import { makePairKey } from "./pair-key";
import { pickNextPair, type ScoreItem } from "./pairing";
import {
  buildScoreDistribution,
  getAniScore,
  type RankingScoreDistribution
} from "./ranking-display";
import { buildRankingProgress, type RankingProgress } from "./ranking-progress";
import { calculateRankingConfidence } from "./tier";
import { assertRunAccess, initializeScoresForRun } from "./run-service";
import {
  getSeenState,
  getWinnerLoser,
  isEffectiveResult,
  makeQueuePairId,
  shouldHideAfterUnseen
} from "./match-rules";

export interface PublicAnimeWithScore extends ReturnType<typeof toPublicAnime> {
  display?: EffectiveAnimeDisplay;
  eloScore: number;
  uncertainty: number;
  compareCount: number;
}

export interface MatchQueuePair {
  pairId: string;
  left: PublicAnimeWithScore;
  right: PublicAnimeWithScore;
  reason: string;
}

export interface MatchQueueResult {
  candidateCount: number;
  pausedCount: number;
  pairs: MatchQueuePair[];
  confidenceScore: number;
  scoreDistribution: RankingScoreDistribution;
  progress: RankingProgress;
}

export interface SubmitComparisonParams {
  userId: string;
  poolId: string;
  runId: string;
  leftAnimeId: string;
  rightAnimeId: string;
  result: PoolComparisonResult;
  mode?: PoolComparisonMode;
  clientMutationId: string;
  recalibrationSessionId?: string;
}

export interface SubmitComparisonResult {
  comparison: PoolComparison;
  leftScore: PublicScore;
  rightScore: PublicScore;
}

export interface PublicScore {
  id: string;
  userId: string;
  poolId: string;
  runId: string;
  animeId: string;
  eloScore: number;
  uncertainty: number;
  compareCount: number;
  winCount: number;
  lossCount: number;
  drawCount: number;
  unseenCount: number;
  skipCount: number;
  isHidden: boolean;
  manualTier: string | null;
  manualRank: number | null;
  manualLocked: boolean;
  lastComparedAt: Date | null;
}

type ScoreWithAnime = UserPoolScore & { anime: Anime };
type LedgerScoreSnapshot = {
  scores: Array<{ animeId: string; eloScore: number }>;
  positionsByAnimeId: Map<string, number>;
  distribution: RankingScoreDistribution;
};

export async function getMatchQueue(params: {
  userId: string;
  poolId: string;
  runId: string;
  limit?: number;
}): Promise<MatchQueueResult> {
  const limit = Math.min(10, Math.max(1, Math.trunc(params.limit ?? 8)));

  const run = await assertRunAccess(params);
  await initializeScoresForRun(params);

  const [scores, poolAnimeEntries] = await Promise.all([
    prisma.userPoolScore.findMany({
      where: {
        userId: params.userId,
        poolId: params.poolId,
        runId: params.runId
      },
      include: {
        anime: true
      }
    }),
    prisma.poolAnime.findMany({
      where: {
        poolId: params.poolId
      },
      include: {
        anime: true
      }
    })
  ]);
  const displayByAnimeId = new Map(
    poolAnimeEntries.map((entry) => [entry.animeId, getEffectiveAnimeDisplay(entry)])
  );
  const activeAnimeIds = new Set(poolAnimeEntries.map((entry) => entry.animeId));
  const activeScores = scores.filter((score) => activeAnimeIds.has(score.animeId));
  const visibleScores = activeScores.filter((score) => !score.isHidden);
  const excluded = new Set(run.matchExcludedAnimeIds);
  const candidateScores = visibleScores.filter((score) => !excluded.has(score.animeId));

  if (visibleScores.length < 2) {
    const effectiveComparisons = Math.floor(
      visibleScores.reduce((sum, score) => sum + score.compareCount, 0) / 2
    );

    return {
      candidateCount: candidateScores.length,
      pausedCount: visibleScores.length - candidateScores.length,
      pairs: [],
      confidenceScore: calculateQueueConfidence(visibleScores),
      scoreDistribution: buildScoreDistribution(visibleScores.map((score) => score.eloScore)),
      progress: buildRankingProgress({
        totalItems: visibleScores.length,
        effectiveComparisons,
        comparedItems: visibleScores.filter((score) => score.compareCount > 0).length,
        totalComparisons: effectiveComparisons
      })
    };
  }

  const activeComparisonWhere = {
    userId: params.userId,
    poolId: params.poolId,
    runId: params.runId,
    undoneAt: null,
    leftAnimeId: {
      in: [...activeAnimeIds]
    },
    rightAnimeId: {
      in: [...activeAnimeIds]
    }
  };

  const recentComparisons = await prisma.poolComparison.findMany({
    where: activeComparisonWhere,
    orderBy: {
      createdAt: "desc"
    },
    select: { pairKey: true },
    take: 50
  });
  const allComparisons = await prisma.poolComparison.findMany({
    where: activeComparisonWhere,
    select: {
      pairKey: true,
      isEffective: true
    }
  });
  const recentPairKeys = new Set(recentComparisons.map((comparison) => comparison.pairKey));
  const comparedPairKeys = new Set(allComparisons.map((comparison) => comparison.pairKey));
  const effectiveComparisons = allComparisons.filter(
    (comparison) => comparison.isEffective
  ).length;
  const progress = buildRankingProgress({
    totalItems: visibleScores.length,
    effectiveComparisons,
    comparedItems: visibleScores.filter((score) => score.compareCount > 0).length,
    totalComparisons: allComparisons.length
  });
  const queuedPairKeys = new Set<string>();
  const pairs: MatchQueuePair[] = [];

  const scoreItems = candidateScores.map(toScoreItem);
  const byId = new Map(candidateScores.map(score => [score.animeId, score]));
  while (pairs.length < limit) {
    const pickedPair = pickNextPair(
      scoreItems,
      comparedPairKeys,
      new Set([...recentPairKeys, ...queuedPairKeys]),
      {
        stage: progress.stage
      }
    );

    if (pickedPair === null) {
      break;
    }

    const pairKey = makePairKey(pickedPair.leftAnimeId, pickedPair.rightAnimeId);
    const left = byId.get(pickedPair.leftAnimeId);
    const right = byId.get(pickedPair.rightAnimeId);

    if (left === undefined || right === undefined || queuedPairKeys.has(pairKey)) {
      break;
    }

    queuedPairKeys.add(pairKey);
    if (process.env.NODE_ENV === "development" && pickedPair.selectedPairDebug !== undefined) {
      console.debug("next-pair-v2", pickedPair.selectedPairDebug);
    }
    pairs.push({
      pairId: makeQueuePairId(left.animeId, right.animeId),
      left: toPublicAnimeWithScore(left, displayByAnimeId.get(left.animeId)),
      right: toPublicAnimeWithScore(right, displayByAnimeId.get(right.animeId)),
      reason: pickedPair.reason
    });
  }

  return {
    candidateCount: candidateScores.length,
    pausedCount: visibleScores.length - candidateScores.length,
    pairs,
    confidenceScore: calculateQueueConfidence(visibleScores),
    scoreDistribution: buildScoreDistribution(visibleScores.map((score) => score.eloScore)),
    progress
  };
}

export async function submitComparison(
  params: SubmitComparisonParams
): Promise<SubmitComparisonResult> {
  validateSubmitComparisonParams(params);
  await assertRunAccess(params);

  return withComparisonTransaction(async (tx) => {
    const existingComparison = await tx.poolComparison.findUnique({
      where: {
        userId_clientMutationId: {
          userId: params.userId,
          clientMutationId: params.clientMutationId
        }
      }
    });

    if (existingComparison !== null) {
      if (existingComparison.poolId !== params.poolId || existingComparison.runId !== params.runId ||
        existingComparison.leftAnimeId !== params.leftAnimeId || existingComparison.rightAnimeId !== params.rightAnimeId ||
        existingComparison.result !== params.result || existingComparison.mode !== (params.mode ?? PoolComparisonMode.NORMAL)) {
        throw new AppError("提交编号已用于另一条对决，请检查对决历史后重试。", 409, "COMPARISON_MUTATION_MISMATCH");
      }
      return {
        comparison: existingComparison,
        leftScore: toPublicScore(
          await requireScore(tx, params.userId, params.poolId, params.runId, params.leftAnimeId)
        ),
        rightScore: toPublicScore(
          await requireScore(tx, params.userId, params.poolId, params.runId, params.rightAnimeId)
        )
      };
    }

    if (isRecalibrationMode(params.mode)) {
      await requireActiveRecalibrationSession(tx, params);
    }

    const [leftPoolAnime, rightPoolAnime] = await Promise.all([
      tx.poolAnime.findUnique({
        where: {
          poolId_animeId: {
            poolId: params.poolId,
            animeId: params.leftAnimeId
          }
        }
      }),
      tx.poolAnime.findUnique({
        where: {
          poolId_animeId: {
            poolId: params.poolId,
            animeId: params.rightAnimeId
          }
        }
      })
    ]);

    if (leftPoolAnime === null || rightPoolAnime === null) {
      throw new AppError("Both anime must belong to the pool", 400, "ANIME_NOT_IN_POOL");
    }

    const [leftScoreBefore, rightScoreBefore] = await Promise.all([
      upsertScore(tx, params.userId, params.poolId, params.runId, leftPoolAnime.animeId, leftPoolAnime.initialElo),
      upsertScore(tx, params.userId, params.poolId, params.runId, rightPoolAnime.animeId, rightPoolAnime.initialElo)
    ]);
    if (!isRecalibrationMode(params.mode)) {
      const run = await assertRunAccess(params, tx);
      if (run.matchExcludedAnimeIds.includes(params.leftAnimeId) || run.matchExcludedAnimeIds.includes(params.rightAnimeId) || leftScoreBefore.isHidden || rightScoreBefore.isHidden) {
        throw new AppError("对决范围或没看过状态已变化，请重新获取对局。", 400, "MATCH_CANDIDATE_UNAVAILABLE");
      }
    }
    const ledgerSnapshotBefore = await getLedgerScoreSnapshot(tx, params);
    const pairKey = makePairKey(params.leftAnimeId, params.rightAnimeId);
    const now = new Date();
    const seenState = getSeenState(params.result);
    const winnerLoser = getWinnerLoser(
      params.result,
      params.leftAnimeId,
      params.rightAnimeId
    );
    const effective = isEffectiveResult(params.result);
    const eloUpdate = effective
      ? updateElo({
          leftElo: leftScoreBefore.eloScore,
          rightElo: rightScoreBefore.eloScore,
          leftCompareCount: leftScoreBefore.compareCount,
          rightCompareCount: rightScoreBefore.compareCount,
          leftUncertainty: leftScoreBefore.uncertainty,
          rightUncertainty: rightScoreBefore.uncertainty,
          result: params.result as EloResult
        })
      : null;
    const leftEloAfter = eloUpdate?.leftEloAfter ?? leftScoreBefore.eloScore;
    const rightEloAfter = eloUpdate?.rightEloAfter ?? rightScoreBefore.eloScore;
    const ledgerSnapshotAfter = buildAfterLedgerScoreSnapshot(
      ledgerSnapshotBefore,
      params.leftAnimeId,
      leftEloAfter,
      params.rightAnimeId,
      rightEloAfter
    );
    const ledgerMetrics = buildLedgerMetrics({
      effective,
      leftScoreBefore,
      rightScoreBefore,
      leftEloAfter,
      rightEloAfter,
      beforeDistribution: ledgerSnapshotBefore.distribution,
      afterDistribution: ledgerSnapshotAfter.distribution
    });

    const comparison = await tx.poolComparison.create({
      data: {
        userId: params.userId,
        poolId: params.poolId,
        runId: params.runId,
        leftAnimeId: params.leftAnimeId,
        rightAnimeId: params.rightAnimeId,
        winnerAnimeId: winnerLoser.winnerAnimeId,
        loserAnimeId: winnerLoser.loserAnimeId,
        result: params.result,
        mode: params.mode ?? PoolComparisonMode.NORMAL,
        pairKey,
        isEffective: effective,
        leftSeen: seenState.leftSeen,
        rightSeen: seenState.rightSeen,
        leftEloBefore: leftScoreBefore.eloScore,
        leftEloAfter,
        rightEloBefore: rightScoreBefore.eloScore,
        rightEloAfter,
        leftPosition: ledgerSnapshotBefore.positionsByAnimeId.get(params.leftAnimeId) ?? null,
        rightPosition: ledgerSnapshotBefore.positionsByAnimeId.get(params.rightAnimeId) ?? null,
        leftKFactor: ledgerMetrics.leftKFactor,
        rightKFactor: ledgerMetrics.rightKFactor,
        expectedLeft: ledgerMetrics.expectedLeft,
        expectedRight: ledgerMetrics.expectedRight,
        deltaLeft: ledgerMetrics.deltaLeft,
        deltaRight: ledgerMetrics.deltaRight,
        leftScore10Before: ledgerMetrics.leftScore10Before,
        leftScore10After: ledgerMetrics.leftScore10After,
        rightScore10Before: ledgerMetrics.rightScore10Before,
        rightScore10After: ledgerMetrics.rightScore10After,
        algorithmVersion: "elo-v1",
        pairingVersion: "active-v1",
        tierRuleVersion: "percentile-v1",
        clientMutationId: params.clientMutationId,
        createdAt: now
      }
    });

    const [leftScore, rightScore] = await updateScoresAfterResult(tx, {
      params,
      leftScoreBefore,
      rightScoreBefore,
      eloUpdate,
      now
    });

    if (isRecalibrationMode(params.mode) && params.recalibrationSessionId !== undefined) {
      await incrementRecalibrationProgress(tx, params.recalibrationSessionId);
    }

    return {
      comparison,
      leftScore: toPublicScore(leftScore),
      rightScore: toPublicScore(rightScore)
    };
  });
}

async function withComparisonTransaction(
  operation: (tx: Prisma.TransactionClient) => Promise<SubmitComparisonResult>
): Promise<SubmitComparisonResult> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      });
    } catch (error) {
      // Two tabs or a retried request can read the same Elo before either write
      // commits. Retry the whole transaction, including the idempotency lookup.
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || error.code === "P2002");
      if (!retryable) throw error;
      if (attempt === 2) {
        throw new AppError("对决正在保存，请稍后重试", 409, "COMPARISON_WRITE_CONFLICT");
      }
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  throw new AppError("对决正在保存，请稍后重试", 409, "COMPARISON_WRITE_CONFLICT");
}

async function getLedgerScoreSnapshot(
  tx: Prisma.TransactionClient,
  params: Pick<SubmitComparisonParams, "userId" | "poolId" | "runId">
): Promise<LedgerScoreSnapshot> {
  const scores = await tx.userPoolScore.findMany({
    where: {
      userId: params.userId,
      poolId: params.poolId,
      runId: params.runId
    },
    select: {
      animeId: true,
      eloScore: true
    }
  });
  const sortedScores = [...scores].sort((left, right) => {
    const eloDelta = right.eloScore - left.eloScore;
    return eloDelta !== 0 ? eloDelta : left.animeId.localeCompare(right.animeId);
  });
  const positionsByAnimeId = new Map<string, number>(
    sortedScores.map((score, index) => [score.animeId, index + 1])
  );

  return {
    scores,
    positionsByAnimeId,
    distribution: buildScoreDistribution(scores.map((score) => score.eloScore))
  };
}

function buildAfterLedgerScoreSnapshot(
  snapshot: LedgerScoreSnapshot,
  leftAnimeId: string,
  leftEloAfter: number,
  rightAnimeId: string,
  rightEloAfter: number
): LedgerScoreSnapshot {
  const scores = snapshot.scores.map((score) => {
    if (score.animeId === leftAnimeId) {
      return { ...score, eloScore: leftEloAfter };
    }

    if (score.animeId === rightAnimeId) {
      return { ...score, eloScore: rightEloAfter };
    }

    return score;
  });

  return {
    scores,
    positionsByAnimeId: snapshot.positionsByAnimeId,
    distribution: buildScoreDistribution(scores.map((score) => score.eloScore))
  };
}

function buildLedgerMetrics(input: {
  effective: boolean;
  leftScoreBefore: UserPoolScore;
  rightScoreBefore: UserPoolScore;
  leftEloAfter: number;
  rightEloAfter: number;
  beforeDistribution: RankingScoreDistribution;
  afterDistribution: RankingScoreDistribution;
}) {
  return {
    leftKFactor: input.effective
      ? getKFactor(input.leftScoreBefore.compareCount, input.leftScoreBefore.uncertainty)
      : null,
    rightKFactor: input.effective
      ? getKFactor(input.rightScoreBefore.compareCount, input.rightScoreBefore.uncertainty)
      : null,
    expectedLeft: input.effective
      ? expectedScore(input.leftScoreBefore.eloScore, input.rightScoreBefore.eloScore)
      : null,
    expectedRight: input.effective
      ? expectedScore(input.rightScoreBefore.eloScore, input.leftScoreBefore.eloScore)
      : null,
    deltaLeft: input.leftEloAfter - input.leftScoreBefore.eloScore,
    deltaRight: input.rightEloAfter - input.rightScoreBefore.eloScore,
    leftScore10Before: getAniScore(
      input.leftScoreBefore.eloScore,
      input.beforeDistribution
    ).score10,
    leftScore10After: getAniScore(input.leftEloAfter, input.afterDistribution).score10,
    rightScore10Before: getAniScore(
      input.rightScoreBefore.eloScore,
      input.beforeDistribution
    ).score10,
    rightScore10After: getAniScore(input.rightEloAfter, input.afterDistribution).score10
  };
}

function validateSubmitComparisonParams(params: SubmitComparisonParams): void {
  if (!params.clientMutationId.trim()) {
    throw new AppError("clientMutationId is required", 400, "CLIENT_MUTATION_ID_REQUIRED");
  }

  if (!params.leftAnimeId.trim() || !params.rightAnimeId.trim()) {
    throw new AppError("leftAnimeId and rightAnimeId are required", 400, "ANIME_ID_REQUIRED");
  }

  if (params.leftAnimeId === params.rightAnimeId) {
    throw new AppError("leftAnimeId and rightAnimeId must be different", 400, "SAME_ANIME");
  }

  if (isRecalibrationMode(params.mode) && !params.recalibrationSessionId?.trim()) {
    throw new AppError(
      "recalibrationSessionId is required for recalibration mode",
      400,
      "RECALIBRATION_SESSION_REQUIRED"
    );
  }
}

function isRecalibrationMode(mode: PoolComparisonMode | undefined): boolean {
  return (
    mode === PoolComparisonMode.RECALIBRATE ||
    mode === PoolComparisonMode.FOCUS_RECALIBRATE ||
    mode === PoolComparisonMode.RANGE_RECALIBRATE
  );
}

async function requireActiveRecalibrationSession(
  tx: Prisma.TransactionClient,
  params: SubmitComparisonParams
) {
  const session =
    params.recalibrationSessionId === undefined
      ? null
      : await tx.recalibrationSession.findUnique({
          where: {
            id: params.recalibrationSessionId
          }
        });

  if (session === null) {
    throw new AppError("Recalibration session not found", 404, "RECALIBRATION_NOT_FOUND");
  }

  if (
    session.userId !== params.userId ||
    session.poolId !== params.poolId ||
    session.runId !== params.runId
  ) {
    throw new AppError("Recalibration session does not belong to this run", 403, "RECALIBRATION_FORBIDDEN");
  }

  if (session.status !== RecalibrationSessionStatus.ACTIVE) {
    throw new AppError("Recalibration session is not active", 403, "RECALIBRATION_NOT_ACTIVE");
  }
}

async function incrementRecalibrationProgress(
  tx: Prisma.TransactionClient,
  sessionId: string
) {
  const session = await tx.recalibrationSession.findUnique({
    where: {
      id: sessionId
    }
  });

  if (session === null || session.status !== RecalibrationSessionStatus.ACTIVE) {
    return;
  }

  const nextCompletedCount = session.completedCount + 1;

  await tx.recalibrationSession.update({
    where: {
      id: session.id
    },
    data: {
      completedCount: {
        increment: 1
      },
      status:
        nextCompletedCount >= session.plannedCount
          ? RecalibrationSessionStatus.COMPLETED
          : RecalibrationSessionStatus.ACTIVE
    }
  });
}

function toScoreItem(score: ScoreWithAnime): ScoreItem {
  return {
    animeId: score.animeId,
    eloScore: score.eloScore,
    uncertainty: score.uncertainty,
    compareCount: score.compareCount,
    tier: score.manualTier ?? undefined,
    rank: score.manualRank ?? undefined,
    isHidden: score.isHidden,
    manualLocked: score.manualLocked
  };
}

function toPublicAnimeWithScore(
  score: ScoreWithAnime,
  display?: EffectiveAnimeDisplay
): PublicAnimeWithScore {
  return {
    ...toPublicAnime(score.anime),
    display,
    eloScore: score.eloScore,
    uncertainty: score.uncertainty,
    compareCount: score.compareCount
  };
}

function calculateQueueConfidence(scores: UserPoolScore[]): number {
  return calculateRankingConfidence(
    scores.map((score) => ({
      animeId: score.animeId,
      eloScore: score.eloScore,
      compareCount: score.compareCount,
      uncertainty: score.uncertainty
    }))
  );
}

async function upsertScore(
  tx: Prisma.TransactionClient,
  userId: string,
  poolId: string,
  runId: string,
  animeId: string,
  initialElo: number
): Promise<UserPoolScore> {
  return tx.userPoolScore.upsert({
    where: {
      userId_poolId_runId_animeId: {
        userId,
        poolId,
        runId,
        animeId
      }
    },
    create: {
      userId,
      poolId,
      runId,
      animeId,
      eloScore: initialElo,
      uncertainty: 350
    },
    update: {}
  });
}

async function requireScore(
  tx: Prisma.TransactionClient,
  userId: string,
  poolId: string,
  runId: string,
  animeId: string
): Promise<UserPoolScore> {
  const score = await tx.userPoolScore.findUnique({
    where: {
      userId_poolId_runId_animeId: {
        userId,
        poolId,
        runId,
        animeId
      }
    }
  });

  if (score === null) {
    throw new AppError("Score not found", 404, "SCORE_NOT_FOUND");
  }

  return score;
}

async function updateScoresAfterResult(
  tx: Prisma.TransactionClient,
  input: {
    params: SubmitComparisonParams;
    leftScoreBefore: UserPoolScore;
    rightScoreBefore: UserPoolScore;
    eloUpdate: ReturnType<typeof updateElo> | null;
    now: Date;
  }
): Promise<[UserPoolScore, UserPoolScore]> {
  if (input.eloUpdate !== null) {
    const result = input.params.result;
    const leftUpdate = {
      eloScore: input.eloUpdate.leftEloAfter,
      uncertainty: input.eloUpdate.leftUncertaintyAfter,
      compareCount: { increment: 1 },
      winCount: { increment: result === PoolComparisonResult.LEFT_WIN ? 1 : 0 },
      lossCount: { increment: result === PoolComparisonResult.RIGHT_WIN ? 1 : 0 },
      drawCount: { increment: result === PoolComparisonResult.DRAW ? 1 : 0 },
      lastComparedAt: input.now
    };
    const rightUpdate = {
      eloScore: input.eloUpdate.rightEloAfter,
      uncertainty: input.eloUpdate.rightUncertaintyAfter,
      compareCount: { increment: 1 },
      winCount: { increment: result === PoolComparisonResult.RIGHT_WIN ? 1 : 0 },
      lossCount: { increment: result === PoolComparisonResult.LEFT_WIN ? 1 : 0 },
      drawCount: { increment: result === PoolComparisonResult.DRAW ? 1 : 0 },
      lastComparedAt: input.now
    };

    return Promise.all([
      tx.userPoolScore.update({
        where: { id: input.leftScoreBefore.id },
        data: leftUpdate
      }),
      tx.userPoolScore.update({
        where: { id: input.rightScoreBefore.id },
        data: rightUpdate
      })
    ]);
  }

  return updateNonEffectiveScores(tx, input);
}

async function updateNonEffectiveScores(
  tx: Prisma.TransactionClient,
  input: {
    params: SubmitComparisonParams;
    leftScoreBefore: UserPoolScore;
    rightScoreBefore: UserPoolScore;
    now: Date;
  }
): Promise<[UserPoolScore, UserPoolScore]> {
  switch (input.params.result) {
    case PoolComparisonResult.SKIP:
      return Promise.all([
        tx.userPoolScore.update({
          where: { id: input.leftScoreBefore.id },
          data: { skipCount: { increment: 1 } }
        }),
        tx.userPoolScore.update({
          where: { id: input.rightScoreBefore.id },
          data: { skipCount: { increment: 1 } }
        })
      ]);
    case PoolComparisonResult.LEFT_UNSEEN:
      return Promise.all([
        markUnseen(tx, input.leftScoreBefore, input.params.userId, input.now),
        Promise.resolve(input.rightScoreBefore)
      ]);
    case PoolComparisonResult.RIGHT_UNSEEN:
      return Promise.all([
        Promise.resolve(input.leftScoreBefore),
        markUnseen(tx, input.rightScoreBefore, input.params.userId, input.now)
      ]);
    case PoolComparisonResult.BOTH_UNSEEN:
      return Promise.all([
        markUnseen(tx, input.leftScoreBefore, input.params.userId, input.now),
        markUnseen(tx, input.rightScoreBefore, input.params.userId, input.now)
      ]);
    case PoolComparisonResult.LEFT_WIN:
    case PoolComparisonResult.RIGHT_WIN:
    case PoolComparisonResult.DRAW:
      return [input.leftScoreBefore, input.rightScoreBefore];
  }
}

async function markUnseen(
  tx: Prisma.TransactionClient,
  score: UserPoolScore,
  userId: string,
  now: Date
): Promise<UserPoolScore> {
  const nextUnseenCount = score.unseenCount + 1;

  await tx.userAnimeStatus.upsert({
    where: {
      userId_animeId: {
        userId,
        animeId: score.animeId
      }
    },
    create: {
      userId,
      animeId: score.animeId,
      status: WatchStatus.UNSEEN,
      unseenCount: 1,
      source: "MATCH",
      firstMarkedAt: now,
      lastMarkedAt: now
    },
    update: {
      status: WatchStatus.UNSEEN,
      unseenCount: { increment: 1 },
      source: "MATCH",
      lastMarkedAt: now
    }
  });

  return tx.userPoolScore.update({
    where: {
      id: score.id
    },
    data: {
      unseenCount: { increment: 1 },
      isHidden: shouldHideAfterUnseen(nextUnseenCount)
    }
  });
}

function toPublicScore(score: UserPoolScore): PublicScore {
  return {
    id: score.id,
    userId: score.userId,
    poolId: score.poolId,
    runId: score.runId,
    animeId: score.animeId,
    eloScore: score.eloScore,
    uncertainty: score.uncertainty,
    compareCount: score.compareCount,
    winCount: score.winCount,
    lossCount: score.lossCount,
    drawCount: score.drawCount,
    unseenCount: score.unseenCount,
    skipCount: score.skipCount,
    isHidden: score.isHidden,
    manualTier: score.manualTier,
    manualRank: score.manualRank,
    manualLocked: score.manualLocked,
    lastComparedAt: score.lastComparedAt
  };
}
