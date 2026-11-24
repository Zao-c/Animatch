import { ok, fromError } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import type { SongDocument } from "@/lib/anisong/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const templates = await prisma.songTemplate.findMany({
      where: { active: true },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: { id: true, title: true, document: true }
    });

    const target =
      templates.find((t) => /2026/.test(t.title) && /op|ed|动画/i.test(t.title)) ??
      templates.find((t) => /2026/.test(t.title)) ??
      templates[0];

    if (!target) {
      return ok({ templateId: null, title: "", tracks: [] });
    }

    const doc = target.document as unknown as SongDocument;
    const tracks = Array.isArray(doc?.tracks) ? doc.tracks : [];
    return ok({
      templateId: target.id,
      title: target.title,
      tracks
    });
  } catch (error) {
    return fromError(error);
  }
}
