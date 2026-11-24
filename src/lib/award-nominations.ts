import { AppError } from "./app-error";

export type AwardDefinition = {
  id: string;
  category: string;
  title: string;
  note?: string;
  custom?: boolean;
  kind?: "subject" | "character" | "person" | "free";
  createdBy?: string;
};
export type NomineeReference = { kind: "subject" | "person" | "character"; id: number };
export type Nominee = { title: string; workTitle: string; reason: string; mediaUrl: string; coverUrl?: string; reference?: NomineeReference };
export type SuggestedNominee = Pick<Nominee, "title" | "workTitle" | "coverUrl" | "reference"> & { key: string };
export type NominationEntry = { awardId: string; skipped: boolean; candidates: Nominee[] };
export type Shortlist = Record<string, string[]>;
export type NominationSummary = {
  awardId: string; participantCount: number; skippedCount: number;
  candidates: { key: string; title: string; workTitle: string; coverUrl?: string; reference?: NomineeReference; count: number;
    supporters: { name: string; reason: string; mediaUrl: string }[] }[];
};

export const AWARD_TEMPLATE: AwardDefinition[] = [
  // 1. 作品综合（GRAND PRIX）
  { id: "award-0-0", category: "作品综合", title: "年度最佳动画" },
  { id: "award-0-1", category: "作品综合", title: "年度“神回”奖" },
  { id: "award-0-2", category: "作品综合", title: "年度最佳动画电影" },
  { id: "award-0-3", category: "作品综合", title: "年度最佳短篇 / 特别篇" },
  { id: "award-5-1", category: "作品综合", title: "年度金酸梅奖" },

  // 2. 角色（CHARACTER）
  { id: "award-1-0", category: "角色", title: "最佳男主角" },
  { id: "award-1-1", category: "角色", title: "最佳女主角" },
  { id: "award-1-2", category: "角色", title: "最佳男配角" },
  { id: "award-1-3", category: "角色", title: "最佳女配角" },
  { id: "award-1-4", category: "角色", title: "最佳 CP" },
  { id: "award-1-5", category: "角色", title: "最佳反派 / 宿敌" },
  { id: "award-1-6", category: "角色", title: "最佳动画非人类角色" },
  { id: "award-1-7", category: "角色", title: "年度 XP 暴击奖" },
  { id: "award-1-8", category: "角色", title: "年度“妈妈！”奖" },

  // 3. 制作（STAFF & STUDIO）
  { id: "award-2-5", category: "制作", title: "最佳动画公司" },
  { id: "award-2-0", category: "制作", title: "最佳监督" },
  { id: "award-2-1", category: "制作", title: "最佳编剧" },
  { id: "award-2-2", category: "制作", title: "最佳男声优" },
  { id: "award-2-3", category: "制作", title: "最佳女声优" },

  // 4. 音乐（MUSIC）
  { id: "award-2-4", category: "音乐", title: "最佳配乐" },
  { id: "award-3-0", category: "音乐", title: "年度“绝不跳过”OP" },
  { id: "award-3-1", category: "音乐", title: "年度“绝不跳过”ED" },
  { id: "award-3-2", category: "音乐", title: "年度私藏单曲" },

  // 5. 来源与类型（SOURCE & GENRE）
  { id: "award-4-0", category: "来源与类型", title: "最佳原创动画" },
  { id: "award-4-8", category: "来源与类型", title: "最佳漫改动画" },
  { id: "award-4-9", category: "来源与类型", title: "最佳小说改动画" },
  { id: "award-4-10", category: "来源与类型", title: "最佳游戏改动画" },
  { id: "award-4-2", category: "来源与类型", title: "最佳续作动画" },
  { id: "award-4-3", category: "来源与类型", title: "最佳恋爱动画" },
  { id: "award-4-11", category: "来源与类型", title: "最佳百合动画" },
  { id: "award-4-4", category: "来源与类型", title: "最佳喜剧动画" },
  { id: "award-4-5", category: "来源与类型", title: "最佳治愈动画" },
  { id: "award-4-7", category: "来源与类型", title: "最佳异世界动画" },

  // 6. 演出与视觉（VISUAL & DIRECTION）
  { id: "award-6-3", category: "演出与视觉", title: "最佳美术风格" },
  { id: "award-6-0", category: "演出与视觉", title: "年度“经费在燃烧”奖" },
  { id: "award-6-1", category: "演出与视觉", title: "最佳演出回" },
  { id: "award-6-2", category: "演出与视觉", title: "最有记忆点场面" },

  // 7. 观众感受与整活（VIBES & FUN）
  { id: "award-5-0", category: "观众感受与整活", title: "年度黑马动画" },
  { id: "award-5-6", category: "观众感受与整活", title: "年度最让人失望奖" },
  { id: "award-5-2", category: "观众感受与整活", title: "年度“求求你快看吧”奖" },
  { id: "award-5-3", category: "观众感受与整活", title: "年度“电波对上了”奖" },
  { id: "award-5-4", category: "观众感受与整活", title: "年度最佳动画神人奖" },
  { id: "award-5-5", category: "观众感受与整活", title: "年度“快端上来吧”奖" },

  // 8. 延伸推荐（BOOKS & MANGA）
  { id: "award-7-0", category: "延伸推荐", title: "年度推荐漫画" },
  { id: "award-7-1", category: "延伸推荐", title: "年度推荐小说" }
];
export const CEREMONY_STATUS: Record<string, string> = { OPEN: "征集提名", FROZEN: "整理入围", PUBLISHED: "入围已公布", LIVE: "正在颁奖", COMPLETED: "年度回顾" };

function invalid(message: string): never { throw new AppError(message, 400, "AWARD_INVALID"); }
export function objectInput(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("请求内容格式不正确");
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, label: string, required = false): string {
  if (value === undefined && !required) return "";
  if (typeof value !== "string" || value.length > max) invalid(`${label}最多 ${max} 字`);
  const result = value.trim();
  if (required && !result) invalid(`请填写${label}`);
  return result;
}
export function parseCeremony(value: unknown, now = new Date()) {
  const input = objectInput(value);
  const title = text(input.title, 100, "活动名称", true);
  const description = text(input.description, 1500, "作品资格与活动说明");
  if (!Number.isInteger(input.year) || Number(input.year) < 1960 || Number(input.year) > 2200) invalid("请选择有效年份");
  const deadline = new Date(typeof input.deadline === "string" ? input.deadline : "");
  if (!Number.isFinite(deadline.getTime()) || deadline <= now) invalid("提名截止时间必须在未来");
  if (!Array.isArray(input.awardIds) || !input.awardIds.length || input.awardIds.length > AWARD_TEMPLATE.length) invalid("至少选择一个奖项");
  const ids = new Set(input.awardIds);
  if (ids.size !== input.awardIds.length || [...ids].some((id) => !AWARD_TEMPLATE.some((a) => a.id === id))) invalid("奖项选择无效");
  const nominationMode = input.nominationMode ?? "ASSISTED", accessMode = input.accessMode ?? "LINK";
  if (!["ASSISTED", "INDEPENDENT"].includes(String(nominationMode)) || !["LINK", "APPROVAL"].includes(String(accessMode))) invalid("活动参与规则无效");
  const eligibility = input.eligibility === undefined ? {} : objectInput(input.eligibility);
  const yearBasis = eligibility.yearBasis ?? "WATCHED";
  if (!["WATCHED", "AIRED", "UNLIMITED"].includes(String(yearBasis))) invalid("请选择年度资格范围");
  return { title, description, year: Number(input.year), deadline, awards: AWARD_TEMPLATE.filter((a) => ids.has(a.id)),
    nominationMode: String(nominationMode), accessMode: String(accessMode),
    eligibility: { yearBasis: String(yearBasis), allowSequels: eligibility.allowSequels !== false, allowMovies: eligibility.allowMovies !== false } };
}
export function revisionInput(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) invalid("缺少有效版本，请刷新后重试");
  return Number(value);
}
export function referenceKindForAward(award: AwardDefinition): NomineeReference["kind"] | null {
  if (award.custom && award.kind) {
    return award.kind === "free" ? null : award.kind;
  }
  if (award.title.includes("配乐")) return "subject";
  if (award.title.includes("美术风格")) return "subject";
  if (award.title.includes("神人")) return "character";
  if (
    award.category === "演出作画" ||
    award.category === "演出与视觉" ||
    award.category === "音乐" ||
    award.title.includes("单集") ||
    award.title.includes("神回") ||
    award.title.includes("CP")
  ) {
    return null;
  }
  if (award.category === "角色") return "character";
  if (award.category === "制作") return "person";
  return "subject";
}
export function referenceUrl(reference: NomineeReference): string {
  return `https://bgm.tv/${reference.kind}/${reference.id}`;
}
export function normalizeNomineeText(value: string): string { return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(); }
export function nomineeKey(nominee: Pick<Nominee, "title" | "workTitle" | "reference">): string {
  if (nominee.reference) return `bgm:${nominee.reference.kind}:${nominee.reference.id}`;
  return JSON.stringify([normalizeNomineeText(nominee.title), normalizeNomineeText(nominee.workTitle)]);
}
export function parseEntries(value: unknown, awards: AwardDefinition[], draft = false): NominationEntry[] {
  if (!Array.isArray(value) || value.length > awards.length) invalid("提名表格式不正确");
  const seen = new Set<string>();
  return value.map((raw) => {
    const entry = objectInput(raw);
    if (typeof entry.awardId !== "string" || !awards.some((a) => a.id === entry.awardId) || seen.has(entry.awardId)) invalid("奖项不存在或重复");
    seen.add(entry.awardId);
    if (typeof entry.skipped !== "boolean" || !Array.isArray(entry.candidates) || entry.candidates.length > 3) invalid("每项最多提名 3 位候选");
    if (entry.skipped && entry.candidates.length) invalid("跳过的奖项不能同时填写候选");
    const keys = new Set<string>();
    const candidates = entry.candidates.map((rawCandidate) => {
      const candidate = objectInput(rawCandidate);
      const rawCover = text(candidate.coverUrl, 1000, "封面链接");
      const safeCover = rawCover && (/^https?:\/\//i.test(rawCover) || rawCover.startsWith("/")) ? rawCover : undefined;
      const nominee: Nominee = { title: text(candidate.title, 150, "候选名称", !draft), workTitle: text(candidate.workTitle, 150, "所属作品"),
        reason: text(candidate.reason, 1000, "提名理由"), mediaUrl: text(candidate.mediaUrl, 1000, "素材链接"), ...(safeCover ? { coverUrl: safeCover } : {}) };
      if (candidate.reference !== undefined) {
        const ref = objectInput(candidate.reference);
        const kind = referenceKindForAward(awards.find((a) => a.id === entry.awardId)!);
        if (!kind || ref.kind !== kind || !Number.isSafeInteger(ref.id) || Number(ref.id) <= 0 || Number(ref.id) > 2_147_483_647) invalid("候选资料类型与奖项不符；单集、CP、歌曲和片段请填写独立名称");
        nominee.reference = { kind, id: Number(ref.id) };
      }
      if (nominee.mediaUrl && !draft) {
        let url: URL;
        try { url = new URL(nominee.mediaUrl); } catch { invalid("素材链接需要完整的 http 或 https 地址"); }
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) invalid("素材链接需要不含账号密码的 http 或 https 地址");
      }
      const key = nomineeKey(nominee);
      if (keys.has(key) && !draft) invalid("同一个奖项不能重复提名同一候选");
      keys.add(key);
      return nominee;
    });
    return { awardId: entry.awardId, skipped: entry.skipped, candidates };
  });
}
export function ballotProgress(entries: NominationEntry[], awards: AwardDefinition[]) {
  const nominated = entries.filter((e) => !e.skipped && e.candidates.length > 0).length;
  const skipped = entries.filter((e) => e.skipped).length;
  return { nominated, skipped, remaining: awards.length - nominated - skipped };
}
export function summarizeNominations(awards: AwardDefinition[], ballots: { name: string; entries: NominationEntry[] }[]): NominationSummary[] {
  return awards.map((award) => {
    const map = new Map<string, NominationSummary["candidates"][number]>();
    let participantCount = 0, skippedCount = 0;
    for (const ballot of ballots) {
      const entry = ballot.entries.find((e) => e.awardId === award.id);
      if (!entry) continue;
      if (entry.skipped) { skippedCount++; continue; }
      if (entry.candidates.length) participantCount++;
      const seen = new Set<string>();
      for (const candidate of entry.candidates) {
        const key = nomineeKey(candidate);
        if (seen.has(key)) continue;
        seen.add(key);
        const current = map.get(key) ?? { key, title: candidate.title, workTitle: candidate.workTitle, ...(candidate.coverUrl ? { coverUrl: candidate.coverUrl } : {}), ...(candidate.reference ? { reference: candidate.reference } : {}), count: 0, supporters: [] };
        if (!current.coverUrl && candidate.coverUrl) current.coverUrl = candidate.coverUrl;
        current.count++;
        current.supporters.push({ name: ballot.name, reason: candidate.reason, mediaUrl: candidate.mediaUrl });
        map.set(key, current);
      }
    }
    return { awardId: award.id, participantCount, skippedCount, candidates: [...map.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)) };
  });
}
export function nominationSuggestions(summaries: NominationSummary[]) {
  // Names are intentionally shared. Alphabetical order does not reveal nomination popularity.
  return summaries.map((s) => ({ awardId: s.awardId, candidates: s.candidates.map((c): SuggestedNominee => ({ key: c.key, title: c.title, workTitle: c.workTitle, ...(c.coverUrl ? { coverUrl: c.coverUrl } : {}), ...(c.reference ? { reference: c.reference } : {}) }))
    .sort((a, b) => a.title.localeCompare(b.title, "zh-CN") || a.key.localeCompare(b.key)) }));
}
export function parseShortlist(value: unknown, summaries: NominationSummary[]): Shortlist {
  const input = objectInput(value);
  const result: Shortlist = {};
  for (const [awardId, keys] of Object.entries(input)) {
    const summary = summaries.find((s) => s.awardId === awardId);
    if (!summary || !Array.isArray(keys) || keys.length > 12 || keys.some((key) => typeof key !== "string" || !summary.candidates.some((c) => c.key === key))) invalid("入围名单包含无效候选，或单项超过 12 位");
    if (new Set(keys).size !== keys.length) invalid("入围名单存在重复候选");
    result[awardId] = keys as string[];
  }
  return result;
}
// Exports are also safe to open in spreadsheet applications.
export function csvCell(value: string | number): string {
  const input = String(value);
  const safe = /^[\s]*[=+@-]/.test(input) || /^[\t\r\n]/.test(input) ? `'${input}` : input;
  return `"${safe.replace(/"/g, '""')}"`;
}
