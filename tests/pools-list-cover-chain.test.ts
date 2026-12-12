import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CoverStrip } from "../src/components/pools/CoverStrip";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("/api/pools list cover chain", () => {
  const routeSource = readFileSync("src/app/api/pools/route.ts", "utf8");
  const pageSource = readFileSync("src/app/pools/page.tsx", "utf8");
  const clientApiSource = readFileSync("src/lib/client-api.ts", "utf8");

  it("uses getAnimeCoverUrl with display intent for pool card covers", () => {
    expect(routeSource).toContain('getAnimeCoverUrl(entry.anime, { intent: "display" })');
  });

  it("returns an independent original source as coverImageFallbacks", () => {
    expect(routeSource).toContain("coverImageFallbacks");
    expect(routeSource).toContain('getAnimeSourceCoverCandidates(entry.anime)');
  });

  it("coverImageFallbacks does not repeat the cached primary", () => {
    expect(routeSource).toContain('intent: "display"');
    expect(routeSource).toContain("url !== displayUrl");
  });

  it("uses getAnimeCoverUrl unified chain, not manual intent-by-intent fallback on raw fields", () => {
    const deriveFn = routeSource.slice(
      routeSource.indexOf("function deriveCoverImages"),
      routeSource.indexOf("function labelForPoolStatus")
    );
    expect(deriveFn).toContain("getAnimeCoverUrl(entry.anime");
    expect(deriveFn).not.toContain(".thumbnailUrl ??");
    expect(deriveFn).not.toContain(".imageUrl ??");
    expect(deriveFn).not.toContain(".imageMediumUrl ??");
    expect(deriveFn).not.toContain(".imageSmallUrl ??");
    expect(deriveFn).not.toContain(".imageLargeUrl ??");
  });

  it("PoolSummary type has coverImageFallbacks field", () => {
    expect(clientApiSource).toContain("coverImageFallbacks");
  });

  it("coverImageFallbacks is typed as (string | null)[]", () => {
    expect(clientApiSource).toContain("coverImageFallbacks?: (string | null)[]");
  });

  it("renders a local thumbnail with the mirror and original as fallbacks", () => {
    expect(pageSource).toContain("fallbacks={pool.coverImageFallbacks");
    const mirror = "https://test.cos.ap-shanghai.myqcloud.com/animatch/covers/a.png";
    const original = "/uploads/custom-items/a.png";
    const html = renderToStaticMarkup(createElement(CoverStrip, {
      title: "Pool", images: [mirror], fallbacks: [original]
    }));
    expect(html).toContain('data-cover-primary-src="/api/cover-thumbnail?variant=card&amp;src=%2Fuploads%2Fcustom-items%2Fa.png"');
    expect(html).toContain(`data-export-secondary-src="${mirror}"`);
    expect(html).toContain(original);
  });

  it("limits the strip to five covers and accepts missing fallbacks", () => {
    const html = renderToStaticMarkup(createElement(CoverStrip, {
      title: "Pool", images: Array(6).fill("/a.jpg"), fallbacks: []
    }));
    expect(html.match(/<img /g)).toHaveLength(5);
    expect(html).not.toContain("data-export-secondary-src");
  });

  it("deriveCoverImages imports getAnimeCoverUrl from anime-cover-url", () => {
    expect(routeSource).toContain('import { getAnimeCoverUrl, getAnimeSourceCoverCandidates } from "@/lib/anime-cover-url"');
  });

  it("serializePoolSummary calls deriveCoverImages and maps to src/secondarySrc", () => {
    expect(routeSource).toContain("deriveCoverImages(pool.poolAnime)");
    expect(routeSource).toContain("coverImages: coverImages.map((image) => image.src)");
    expect(routeSource).toContain("coverImageFallbacks: coverImages.map((image) => image.secondarySrc)");
  });
});
