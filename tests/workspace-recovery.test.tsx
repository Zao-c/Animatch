// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SongWorkspace } from "@/components/anisong/SongWorkspace";
import { HomeFeaturedShowcase } from "@/components/home/HomeFeaturedShowcase";
import { emptySongDocument } from "@/lib/anisong/types";
import { SongApiError, songRequest } from "@/lib/anisong/client";
import { listPools } from "@/lib/client-api";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/client-api", () => ({ listPools: vi.fn() }));
vi.mock("@/lib/anisong/client", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/anisong/client")>(), songRequest: vi.fn()
}));
vi.mock("@/components/anisong/SongMatchPanel", () => ({
  SongMatchPanel: ({ onVote }: { onVote: (result: string) => void }) =>
    <button onClick={() => { onVote("DRAW"); onVote("DRAW"); }}>模拟连续投票</button>
}));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("retries the failed home section independently and distinguishes an empty result", async () => {
  vi.mocked(songRequest).mockResolvedValue({ templates: [] });
  vi.mocked(listPools).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ items: [] });
  render(<HomeFeaturedShowcase />);
  fireEvent.click(await screen.findByText("重新加载番组"));
  expect(await screen.findByText(/暂无公开番组/)).toBeTruthy();
  expect(songRequest).toHaveBeenCalledTimes(1);
  expect(listPools).toHaveBeenCalledTimes(2);
});

it("blocks duplicate votes and requires a confirmed revision after a conflict", async () => {
  const board = {
    id: "one", title: "测试榜", revision: 1,
    document: { ...emptySongDocument(), tracks: ["a", "b"].map(id => ({
      id, title: id, artist: "", anime: "", tags: [], source: { kind: "url" }
    })) }
  };
  const api = vi.mocked(songRequest);
  api.mockResolvedValueOnce(board)
    .mockRejectedValueOnce(new SongApiError("版本冲突", 409))
    .mockResolvedValueOnce({ ...board, revision: 3 })
    .mockResolvedValueOnce({ ...board, revision: 4 });
  render(<SongWorkspace boardId="one" view="match" />);
  fireEvent.click(await screen.findByText("模拟连续投票"));
  await screen.findByText("版本冲突");
  fireEvent.click(screen.getByText("模拟连续投票"));
  expect(api).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("重新载入"));
  await waitFor(() => expect(screen.queryByText("版本冲突")).toBeNull());
  fireEvent.click(screen.getByText("模拟连续投票"));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(4));
  const init = api.mock.calls[3][1];
  expect(init?.method).toBe("PATCH");
  expect(JSON.parse(String(init?.body))).toMatchObject({ revision: 3, result: "DRAW" });
});
