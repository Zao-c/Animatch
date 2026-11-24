import { ok, fromError } from "@/lib/api-response";
import { requireCurrentUser } from "@/lib/auth-session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const rows = await prisma.userPoolScore.findMany({
      where: {
        userId: user.id,
        compareCount: { gt: 0 },
        isHidden: false,
        pool: { deletedAt: null, affectsGlobalTaste: true },
        anime: { deletedAt: null }
      },
      orderBy: [{ eloScore: "desc" }, { compareCount: "desc" }],
      take: 60,
      select: {
        eloScore: true,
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

    const seen = new Set<string>();
    const items: Array<{ animeId: string; bgmId: number | null; title: string; coverUrl: string | null; elo: number }> = [];
    for (const row of rows) {
      if (seen.has(row.anime.id)) continue;
      seen.add(row.anime.id);
      const title = row.anime.titleCn || row.anime.title || row.anime.titleJa || "未命名作品";
      const coverUrl = row.anime.cachedCoverUrl || row.anime.imageUrl || row.anime.imageMediumUrl || null;
      items.push({
        animeId: row.anime.id,
        bgmId: row.anime.bgmId,
        title,
        coverUrl,
        elo: Math.round(row.eloScore)
      });
      if (items.length >= 24) break;
    }

    return ok(items);
  } catch (error) {
    return fromError(error);
  }
}
