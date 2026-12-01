import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
describe("personal music library card metadata", () => {
  const code = readFileSync("src/components/anisong/SongWorkspace.tsx", "utf8");
  it("shows the anime name on song cards without forcing people into the details drawer", () => {
    // The card falls back to the song kind label when no anime is linked,
    // and the title attribute mirrors the same text for long values.
    expect(code).toContain("track.anime || KIND_LABELS[track.kind]");
    expect(code).toContain("KIND_LABELS[track.kind]");
  });
});
