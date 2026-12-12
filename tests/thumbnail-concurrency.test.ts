import { NextResponse } from "next/server";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/cover-thumbnail/route";
import { GET as proxy } from "@/app/api/image-proxy/route";

vi.mock("@/app/api/image-proxy/route", () => ({ GET: vi.fn() }));

it("generates a local thumbnail while two remote sources are stalled", async () => {
  const root = await mkdtemp(join(tmpdir(), "animatch-slots-"));
  vi.stubEnv("ANIMATCH_CUSTOM_ITEM_UPLOAD_DIR", root);
  vi.stubEnv("ANIMATCH_SMART_COVER_CACHE_DIR", join(root, "cache"));
  const bytes = await sharp({ create: {
    width: 128, height: 128, channels: 3, background: "blue"
  } }).png().toBuffer();
  await writeFile(join(root, "fast.png"), bytes);
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  vi.mocked(proxy).mockImplementation(async () => {
    await gate;
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "image/png" } });
  });
  const load = (src: string) => GET(new Request(
    "http://localhost/api/cover-thumbnail?variant=card&src=" + encodeURIComponent(src)
  ));
  const remote = [load("https://example.com/a.png"), load("https://example.com/b.png")];
  try {
    await vi.waitFor(() => expect(proxy).toHaveBeenCalledTimes(2));
    expect((await load("/uploads/custom-items/fast.png")).status).toBe(200);
  } finally {
    resume();
    await Promise.all(remote);
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
});
