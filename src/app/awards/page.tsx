import { AwardsShowcase } from "@/components/awards/AwardsShowcase";
import { getCurrentUser } from "@/lib/auth-session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AwardsPortalPage() {
  const user = await getCurrentUser();
  const [rows, posterRows] = await Promise.all([
    user
      ? prisma.awardCeremony.findMany({
          where: {
            OR: [
              { ownerId: user.id },
              { members: { some: { userId: user.id, status: "APPROVED" } } },
              { accessMode: "LINK" }
            ]
          },
          select: { id: true, title: true, year: true, status: true, deadline: true },
          orderBy: { createdAt: "desc" },
          take: 18
        })
      : prisma.awardCeremony.findMany({
          where: { accessMode: "LINK", status: { in: ["OPEN", "PUBLISHED", "LIVE", "COMPLETED"] } },
          select: { id: true, title: true, year: true, status: true, deadline: true },
          orderBy: { createdAt: "desc" },
          take: 12
        }),
    prisma.anime.findMany({
      where: {
        deletedAt: null,
        cachedCoverUrl: { startsWith: "https://" }
      },
      select: { id: true, titleCn: true, title: true, cachedCoverUrl: true },
      orderBy: [{ updatedAt: "desc" }],
      take: 24
    })
  ]);

  const initialCeremonies = rows.map((row) => ({
    ...row,
    deadline: row.deadline.toISOString()
  }));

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
      initialCeremonies={initialCeremonies}
      heroPosters={heroPosters}
    />
  );
}
