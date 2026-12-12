"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { AnimeCover } from "@/components/AnimeCover";
import { AppButton } from "@/components/ui/AppButton";
import type { TierMakerPreviewItem } from "@/lib/client-api";

const PAGE_SIZE = 50;

interface Props {
  items: TierMakerPreviewItem[];
  title: string;
  selected: ReadonlySet<number>;
  setSelected: Dispatch<SetStateAction<Set<number>>>;
  busy: boolean;
  importing: boolean;
  onImport: () => void;
}

export function TierMakerSelection({ items, title, selected, setSelected, busy, importing, onImport }: Props) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(items.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const start = current * PAGE_SIZE;
  const disabled = busy || importing;

  function toggle(index: number) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return (
    <div className="space-y-3" aria-busy={importing}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="text-xs text-slate-400" role="status">
            共 {items.length} 项，已选 {selected.size} 项
          </p>
        </div>
        <div className="flex gap-2">
          <AppButton type="button" disabled={disabled} variant="ghost" size="sm"
            onClick={() => setSelected(new Set(items.map(item => item.sourceIndex)))}>
            全选
          </AppButton>
          <AppButton type="button" disabled={disabled} variant="ghost" size="sm"
            onClick={() => setSelected(new Set())}>
            取消全选
          </AppButton>
        </div>
      </div>
      {pages > 1 && (
        <nav aria-label="预览翻页" className="flex items-center justify-between text-sm">
          <AppButton type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
            上一页
          </AppButton>
          <span aria-live="polite">第 {current + 1} / {pages} 页</span>
          <AppButton type="button" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>
            下一页
          </AppButton>
        </nav>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {items.slice(start, start + PAGE_SIZE).map(item => {
          const checked = selected.has(item.sourceIndex);
          return (
            <label key={item.sourceIndex} className={`cursor-pointer overflow-hidden rounded-xl border transition duration-anime focus-within:ring-2 ${
              checked ? "border-white/35 bg-white/[0.08] ring-1 ring-white/20"
                : "border-anime-border bg-white/[0.03] hover:border-white/25"
            }`}>
              <AnimeCover src={item.imageUrl} secondarySrc={null} title={item.title} size="sm"
                fit="contain" className="aspect-[3/4] w-full rounded-none border-0" />
              <span className="flex items-center gap-2 p-2">
                <input type="checkbox" disabled={disabled} checked={checked} aria-label={item.title}
                  onChange={() => toggle(item.sourceIndex)} className="h-4 w-4 accent-zinc-200" />
                <span className="line-clamp-1 min-w-0 text-xs text-slate-300">{item.title}</span>
              </span>
            </label>
          );
        })}
      </div>
      <AppButton type="button" onClick={onImport} disabled={disabled || !selected.size}
        variant="primary" className="w-full">
        {importing ? "导入中..." : `导入选中 (${selected.size})`}
      </AppButton>
    </div>
  );
}
