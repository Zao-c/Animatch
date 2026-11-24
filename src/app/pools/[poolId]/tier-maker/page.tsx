import { PageShell } from "@/components/PageShell";
import { ManualTierBoard } from "@/components/ManualTierBoard";
import { getCurrentUser } from "@/lib/auth-session";
import { getGuestManualBoard, getManualBoard } from "@/lib/manual-board-service";
import { isAppError } from "@/lib/app-error";

export const dynamic = "force-dynamic";

export default async function ManualTierPage({ params }: { params: { poolId: string } }) {
  const user = await getCurrentUser();
  try {
    const board = user
      ? await getManualBoard(user.id, params.poolId)
      : await getGuestManualBoard(params.poolId);
    return (
      <PageShell>
        <ManualTierBoard
          key={`${user?.id ?? "guest"}:${params.poolId}`}
          ownerId={user?.id ?? "guest"}
          guest={!user}
          initial={board}
        />
      </PageShell>
    );
  } catch (error) {
    if (!isAppError(error)) throw error;
    return <PageShell><p role="alert" className="text-sm text-rose-200">{error.message}</p></PageShell>;
  }
}
