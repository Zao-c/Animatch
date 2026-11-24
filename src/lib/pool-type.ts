export type PoolType = "ANIME" | "CHARACTER" | "MUSIC" | "OTHER";

export const POOL_TYPE_OPTIONS: ReadonlyArray<{
  value: PoolType;
  label: string;
  unit: string;
  tagToken: string;
}> = [
  { value: "ANIME", label: "动画", unit: "部动画", tagToken: "type:anime" },
  { value: "CHARACTER", label: "角色", unit: "个角色", tagToken: "type:character" },
  { value: "MUSIC", label: "音乐", unit: "首歌", tagToken: "type:music" },
  { value: "OTHER", label: "其他", unit: "项", tagToken: "type:other" }
];

export function inferPoolType(pool: {
  poolType?: string | null;
  name?: string | null;
  description?: string | null;
  tags?: readonly string[] | null;
}): PoolType {
  const explicit = pool.poolType?.toUpperCase();
  if (explicit === "ANIME" || explicit === "CHARACTER" || explicit === "MUSIC" || explicit === "OTHER") {
    return explicit;
  }
  const tags = (pool.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes("type:character") || tags.includes("角色")) return "CHARACTER";
  if (tags.includes("type:music") || tags.includes("音乐")) return "MUSIC";
  if (tags.includes("type:other")) return "OTHER";
  if (tags.includes("type:anime")) return "ANIME";

  const text = `${pool.name ?? ""} ${pool.description ?? ""}`.toLowerCase();
  if (/(角色|立绘|自机|老婆|老公|人物|character)/.test(text)) return "CHARACTER";
  if (/(燃曲|歌单|曲单|歌曲|专辑|op|ed|ost|music|song)/.test(text)) return "MUSIC";
  return "ANIME";
}

export function formatPoolItemCount(count: number, type: PoolType): string {
  const opt = POOL_TYPE_OPTIONS.find((item) => item.value === type) ?? POOL_TYPE_OPTIONS[0];
  return `${count} ${opt.unit}`;
}

export function poolTypeLabel(type: PoolType): string {
  return (POOL_TYPE_OPTIONS.find((item) => item.value === type) ?? POOL_TYPE_OPTIONS[0]).label;
}
