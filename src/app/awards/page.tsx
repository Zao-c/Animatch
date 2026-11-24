import { AwardsShowcase } from "@/components/awards/AwardsShowcase";
import { getCurrentUser } from "@/lib/auth-session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AwardsPortalPage() {
  const user = await getCurrentUser();
  const rows = user
    ? await prisma.awardCeremony.findMany({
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
    : await prisma.awardCeremony.findMany({
        where: { accessMode: "LINK", status: { in: ["OPEN", "PUBLISHED", "LIVE", "COMPLETED"] } },
        select: { id: true, title: true, year: true, status: true, deadline: true },
        orderBy: { createdAt: "desc" },
        take: 12
      });

  const initialCeremonies = rows.map((row) => ({
    ...row,
    deadline: row.deadline.toISOString()
  }));

  return (
    <AwardsShowcase
      signedIn={Boolean(user)}
      username={user?.username ?? user?.name ?? null}
      initialCeremonies={initialCeremonies}
    />
  );
}
