import { ok, fromError } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import type { SongDocument, SongTrack } from "@/lib/anisong/types";

export const dynamic = "force-dynamic";

export type AggregatedSongTrack = SongTrack & {
  templateId?: string;
};

export async function GET() {
  try {
    const templates = await prisma.songTemplate.findMany({
      where: { active: true },
      orderBy: { updatedAt: "desc" },
      take: 30,
      select: { id: true, title: true, document: true }
    });

    // Prioritize 2026 OP/ED template first, then aggregate all other active templates
    const sorted = [...templates].sort((a, b) => {
      const a26 = /2026/.test(a.title) ? 1 : 0;
      const b26 = /2026/.test(b.title) ? 1 : 0;
      if (a26 !== b26) return b26 - a26;
      const aOp = /op|ed|动画/i.test(a.title) ? 1 : 0;
      const bOp = /op|ed|动画/i.test(b.title) ? 1 : 0;
      return bOp - aOp;
    });

    const primary = sorted[0];
    const seen = new Set<string>();
    const tracks: AggregatedSongTrack[] = [];

    for (const tpl of sorted) {
      const doc = tpl.document as unknown as SongDocument;
      const list = Array.isArray(doc?.tracks) ? doc.tracks : [];
      for (const t of list) {
        if (!t || !t.title?.trim()) continue;
        const norm = `${t.title.trim().toLowerCase()}|${(t.artist || "").trim().toLowerCase()}`;
        if (seen.has(norm)) continue;
        seen.add(norm);
        tracks.push({
          ...t,
          templateId: tpl.id
        });
      }
    }

    return ok({
      templateId: primary?.id ?? null,
      title: primary?.title ?? "全站公共曲库",
      tracks
    });
  } catch (error) {
    return fromError(error);
  }
}
