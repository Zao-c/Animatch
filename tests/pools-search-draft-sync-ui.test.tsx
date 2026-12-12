// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PoolsPage from "@/app/pools/page";
import { listPools } from "@/lib/client-api";

const route = vi.hoisted(() => ({ replace: vi.fn(), params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useRouter: () => route, useSearchParams: () => route.params }));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: React.PropsWithChildren) => children }));
vi.mock("@/lib/client-api", () => ({ listPools: vi.fn() }));
const api = vi.mocked(listPools);
beforeEach(() => {
  route.params = new URLSearchParams("view=public&q=old");
  api.mockResolvedValue({ items: [] });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("keeps the draft through rapid filter changes, submits deliberately and clears query/status", async () => {
  const page = render(<PoolsPage />);
  const input = screen.getByRole("searchbox") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "new" } });
  fireEvent.change(screen.getByLabelText("筛选番组状态"), { target: { value: "READY" } });
  fireEvent.change(screen.getByLabelText("排序番组"), { target: { value: "NAME" } });
  expect(route.replace.mock.lastCall?.[0]).toBe("/pools?view=public&q=old&status=READY&sort=NAME");
  route.params = new URLSearchParams("view=public&q=old&status=READY&sort=NAME");
  page.rerender(<PoolsPage />);
  expect(input.value).toBe("new");
  fireEvent.submit(screen.getByRole("search"));
  expect(route.replace.mock.lastCall?.[0]).toBe("/pools?view=public&q=new&status=READY&sort=NAME");
  fireEvent.click(screen.getByText("清除筛选"));
  expect(input.value).toBe("");
  expect(route.replace.mock.lastCall?.[0]).toBe("/pools?view=public&sort=NAME");
  await screen.findByText("没有匹配的番组");
});

it("cancels stale reads, permits a new search while loading and syncs browser history", async () => {
  api.mockImplementationOnce(() => new Promise(() => {}));
  const page = render(<PoolsPage />);
  const previous = api.mock.calls[0][0]?.signal;
  const input = screen.getByRole("searchbox") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "next" } });
  fireEvent.click(screen.getByText("搜索"));
  expect(route.replace).toHaveBeenCalledWith("/pools?view=public&q=next", { scroll: false });
  route.params = new URLSearchParams("q=back&view=mine");
  page.rerender(<PoolsPage />);
  await waitFor(() => expect(previous?.aborted).toBe(true));
  expect(input.value).toBe("back");
  expect(api.mock.lastCall?.[0]).toMatchObject({ q: "back", view: "mine" });
});
