import { ok, fromError } from "@/lib/api-response";
import { getCurrentUser } from "@/lib/auth-session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const YEAR_START = new Date("2026-01-01T00:00:00.000Z");
const YEAR_END = new Date("2027-01-01T00:00:00.000Z");

export async function GET() {
  try {
    const user = await getCurrentUser();
    const seen = new Set<string>();
    const items: Array<{
      animeId: string;
      bgmId: number;
      title: string;
      coverUrl: string | null;
      ranked: boolean;
    }> = [];

    // 1. User's top-ranked 2026 Bangumi anime first
    if (user) {
      const userScores = await prisma.userPoolScore.findMany({
        where: {
          userId: user.id,
          compareCount: { gt: 0 },
          isHidden: false,
          pool: { deletedAt: null, affectsGlobalTaste: true },
          anime: {
            deletedAt: null,
            bgmId: { not: null },
            airDate: { gte: YEAR_START, lt: YEAR_END }
          }
        },
        orderBy: [{ eloScore: "desc" }, { compareCount: "desc" }],
        take: 40,
        select: {
          anime: {
            select: {
              id: true,
              bgmId: true,
              title: true,
              titleCn: true,
              titleJa: true,
              cachedCoverUrl: true,
              imageUrl: true,
              imageMediumUrl: true
            }
          }
        }
      });

      for (const row of userScores) {
        if (!row.anime.bgmId || seen.has(row.anime.id)) continue;
        seen.add(row.anime.id);
        items.push({
          animeId: row.anime.id,
          bgmId: row.anime.bgmId,
          title: row.anime.titleCn || row.anime.title || row.anime.titleJa || "未命名作品",
          coverUrl: row.anime.cachedCoverUrl || row.anime.imageUrl || row.anime.imageMediumUrl || null,
          ranked: true
        });
        if (items.length >= 24) break;
      }
    }

    // 2. Fill remaining slots with popular 2026 Bangumi anime (with COS covers preferred)
    if (items.length < 36) {
      const popular = await prisma.anime.findMany({
        where: {
          deletedAt: null,
          bgmId: { not: null },
          airDate: { gte: YEAR_START, lt: YEAR_END },
          cachedCoverUrl: { startsWith: "https://" }
        },
        orderBy: [{ bangumiVotes: "desc" }, { bangumiScore: "desc" }],
        take: 48,
        select: {
          id: true,
          bgmId: true,
          title: true,
          titleCn: true,
          titleJa: true,
          cachedCoverUrl: true,
          imageUrl: true,
          imageMediumUrl: true
        }
      });

      for (const a of popular) {
        if (!a.bgmId || seen.has(a.id)) continue;
        seen.add(a.id);
        items.push({
          animeId: a.id,
          bgmId: a.bgmId,
          title: a.titleCn || a.title || a.titleJa || "未命名作品",
          coverUrl: a.cachedCoverUrl || a.imageUrl || a.imageMediumUrl || null,
          ranked: false
        });
        if (items.length >= 36) break;
      }
    }

    return ok(items);
  } catch (error) {
    return fromError(error);
  }
}
