// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TierMakerSelection } from "@/components/pools/TierMakerSelection";

vi.mock("@/components/AnimeCover", () => ({ AnimeCover: () => null }));
afterEach(cleanup);

const items = Array.from({ length: 51 }, (_, index) => ({
  sourceIndex: index + 10, title: "作品" + index, imageUrl: "/cover.png"
}));

function Preview({ busy = false, save = vi.fn() }) {
  const [selected, setSelected] = useState(new Set<number>());
  return <TierMakerSelection items={items} title="测试" selected={selected} setSelected={setSelected}
    busy={busy} importing={false} onImport={() => save([...selected])} />;
}

it("selects exactly once per label click and preserves source IDs across pages", () => {
  const save = vi.fn();
  render(<Preview save={save} />);
  expect(screen.getAllByRole("checkbox")).toHaveLength(50);
  fireEvent.click(screen.getByText("作品0"));
  fireEvent.click(screen.getByText("下一页"));
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("上一页"));
  expect((screen.getByLabelText("作品0") as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByText("导入选中 (2)"));
  expect(save).toHaveBeenCalledWith([10, 60]);
});

it("applies bulk actions to every page and freezes edits during a save", () => {
  const view = render(<Preview />);
  fireEvent.click(screen.getByText("全选"));
  expect(screen.getByText("导入选中 (51)")).toBeTruthy();
  view.rerender(<Preview busy />);
  expect(screen.getByLabelText("作品0").hasAttribute("disabled")).toBe(true);
  expect(screen.getByText("导入选中 (51)").hasAttribute("disabled")).toBe(true);
  view.rerender(<Preview />);
  fireEvent.click(screen.getByText("取消全选"));
  expect(screen.getByText("导入选中 (0)").hasAttribute("disabled")).toBe(true);
});
