import { notFound } from "next/navigation";
import { PageShell } from "@/components/PageShell";
import { GuestMatchArena } from "@/components/GuestMatchArena";
import { prisma } from "@/lib/db";
import { getEffectiveAnimeDisplay } from "@/lib/anime-display";

export const dynamic = "force-dynamic";

export default async function GuestMatchPage({ params }: { params: { poolId: string } }) {
  const pool = await prisma.customPool.findUnique({
    where: { id: params.poolId },
    include: { poolAnime: { orderBy: { position: "asc" }, include: { anime: true } } }
  });
  if (!pool || pool.deletedAt || (pool.visibility !== "PUBLIC" && pool.visibility !== "UNLISTED")) {
    notFound();
  }

  const items = pool.poolAnime.map((entry) => {
    const display = getEffectiveAnimeDisplay(entry);
    return {
      animeId: entry.animeId,
      title: display.title,
      coverUrl: display.coverUrl
    };
  });

  return (
    <PageShell>
      <GuestMatchArena poolId={pool.id} poolName={pool.name} items={items} />
    </PageShell>
  );
}
