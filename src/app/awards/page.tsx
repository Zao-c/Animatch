import { AwardsShowcase } from "@/components/awards/AwardsShowcase";
import { getCurrentUser } from "@/lib/auth-session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const YEAR_START = new Date("2026-01-01T00:00:00.000Z");
const YEAR_END = new Date("2027-01-01T00:00:00.000Z");

export default async function AwardsPortalPage() {
  const user = await getCurrentUser();
  const [ceremonies, posterRows] = await Promise.all([
    prisma.awardCeremony.findMany({
      orderBy: [{ year: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: { id: true, title: true, year: true, status: true, deadline: true, ownerId: true }
    }),
    // STRICTLY 2026 Bangumi anime with COS covers (zero game character pools!)
    prisma.anime.findMany({
      where: {
        deletedAt: null,
        bgmId: { not: null },
        airDate: { gte: YEAR_START, lt: YEAR_END },
        cachedCoverUrl: { startsWith: "https://" }
      },
      select: { id: true, titleCn: true, title: true, cachedCoverUrl: true },
      orderBy: [{ bangumiVotes: "desc" }, { bangumiScore: "desc" }],
      take: 24
    })
  ]);

  const activeEvent = ceremonies.find((c) => c.year === 2026) ?? ceremonies[0] ?? null;

  const heroPosters = posterRows
    .filter((a) => Boolean(a.cachedCoverUrl))
    .map((a) => ({
      id: a.id,
      title: a.titleCn || a.title,
      coverUrl: a.cachedCoverUrl!
    }));

  return (
    <AwardsShowcase
      signedIn={Boolean(user)}
      username={user?.username ?? user?.name ?? null}
      isOwner={Boolean(user && activeEvent && activeEvent.ownerId === user.id)}
      activeEvent={
        activeEvent
          ? {
              id: activeEvent.id,
              title: activeEvent.title,
              year: activeEvent.year,
              status: activeEvent.status,
              deadline: activeEvent.deadline.toISOString()
            }
          : null
      }
      heroPosters={heroPosters}
    />
  );
}
