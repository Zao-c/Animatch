import { getAnimeCoverUrl, getAnimeSourceCoverCandidates, type AnimeCoverUrlFields } from "./anime-cover-url";
import { isAniMatchCosCoverUrl } from "./image-proxy";

/**
 * Tier artwork is not a poster. Keep the source URL unchanged in persistence,
 * and generate a cached, context-specific thumbnail only for image-led entries.
 */
export type SmartCoverVariant = "card" | "tier" | "match";

export function needsSmartCover(
  source: string | null | undefined,
  url: string | null | undefined
): boolean {
  return source === "CUSTOM_UPLOAD" ||
    source === "TIERMAKER_IMPORT" ||
    // Old share snapshots may predate `source`, so identify uploads by path too.
    !!url?.startsWith("/uploads/anime-covers/") ||
    !!url?.startsWith("/uploads/custom-items/");
}

export function smartCoverUrl(
  url: string | null | undefined,
  source: string | null | undefined,
  variant: SmartCoverVariant
): string | null {
  const value = url?.trim();
  if (!value) return null;
  if (!needsSmartCover(source, value)) return value;
  // The route accepts only uploaded files and URLs validated by image-proxy.
  if (!/^https?:\/\//i.test(value) &&
    !/^\/uploads\/(?:anime-covers|custom-items)\/[a-zA-Z0-9._-]+$/.test(value)) {
    return value;
  }
  return `/api/cover-thumbnail?variant=${variant}&src=${encodeURIComponent(value)}`;
}

// An uploaded file and its COS mirror are byte-identical. Prefer a small
// cached local derivative for cards. Never substitute a different override.
export function cardArtwork(primary: string | null, original?: string | null, source?: string | null) {
  if (primary && original?.startsWith("/uploads/") && primary.startsWith("https://")) {
    try {
      if (isAniMatchCosCoverUrl(new URL(primary))) {
        const local = smartCoverUrl(original, null, "card");
        if (local && local !== original) return local;
      }
    } catch { /* Fall through to the standard source selection. */ }
  }
  return smartCoverUrl(primary, source, "card");
}

export function getCardCoverUrl(
  anime: AnimeCoverUrlFields & { source?: string | null },
  intent: "display" | "thumbnail" = "display"
) {
  const primary = getAnimeCoverUrl(anime, { intent });
  const original = primary && primary === anime.cachedCoverUrl &&
    !anime.coverUrlOverride && !anime.display?.isCoverOverridden
    ? getAnimeSourceCoverCandidates(anime).find(url => url.startsWith("/uploads/"))
    : null;
  return cardArtwork(primary, original, anime.source);
}
