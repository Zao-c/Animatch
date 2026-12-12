// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SongPlayerPopover } from "@/components/anisong/SongPlayerPopover";
import { SongCover } from "@/components/anisong/SongCover";
import { fetchJson } from "@/lib/client-api";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("keeps details hidden on older browsers until opened, closes and returns focus", () => {
  render(<SongPlayerPopover label="歌曲详情">专辑</SongPlayerPopover>);
  const trigger = screen.getByRole("button");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  expect(screen.getByRole("dialog").textContent).toBe("专辑");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

it("falls back from a hanging music hero and stops the timer after load", () => {
  vi.useFakeTimers();
  render(<SongCover title="试听" src="https://is1.mzstatic.com/100x100bb.jpg" variant="hero" eager />);
  expect(screen.getByRole("img").getAttribute("src")).toContain("600x600");
  act(() => vi.advanceTimersByTime(2800));
  const image = screen.getByRole("img");
  expect(image.getAttribute("src")).toContain("100x100");
  fireEvent.load(image);
  act(() => vi.advanceTimersByTime(12000));
  expect(screen.getByRole("img")).toBe(image);
});

it("releases a hung vote without automatically repeating a write", async () => {
  vi.useFakeTimers();
  const send = vi.fn((_: string, options: RequestInit) => new Promise((_, reject) => {
    options.signal?.addEventListener("abort", () => reject(new DOMException("Abort", "AbortError")));
  }));
  vi.stubGlobal("fetch", send);
  const pending = fetchJson("/vote", { method: "POST", timeoutMs: 25 }).catch(e => e);
  await vi.advanceTimersByTimeAsync(30);
  expect(await pending).toMatchObject({ status: 408 });
  expect(send).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
