"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimeCover } from "@/components/AnimeCover";
import {
  ballotProgress,
  CEREMONY_STATUS,
  csvCell,
  nomineeKey,
  referenceKindForAward,
  referenceUrl,
  type NominationEntry,
  type Nominee,
  type Shortlist
} from "@/lib/award-nominations";
import { getAwardNote, getCategoryTheme, isCoreAwardTitle } from "@/lib/award-editorial";
import type { getCeremony } from "@/lib/award-service";
import { featureRequest } from "@/lib/feature-api";
import { copyTextWithFallback } from "@/lib/browser-copy";
import { EditorialCandidatePicker, type MyRankedAnime, type Songs2026Payload } from "@/components/awards/EditorialCandidatePicker";
import { AwardMembers } from "@/components/AwardMembers";

type Detail = Awaited<ReturnType<typeof getCeremony>>;

const emptyCandidate = (): Nominee => ({ title: "", workTitle: "", reason: "", mediaUrl: "" });

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawHazardStripe(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = "#D4FF00";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#0E0E11";
  const step = Math.max(20, h * 2);
  for (let sx = x - h * 2; sx < x + w + h * 2; sx += step) {
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx + step / 2, y);
    ctx.lineTo(sx + step / 2 - h, y + h);
    ctx.lineTo(sx - h, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + "…").width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return cut + "…";
}

function findTopWork(entries: NominationEntry[]): { title: string; count: number } | null {
  const counts = new Map<string, { title: string; count: number }>();
  for (const entry of entries) {
    if (entry.skipped) continue;
    for (const c of entry.candidates) {
      const raw = (c.workTitle || c.title || "").trim();
      if (!raw) continue;
      const base = raw.split(" · ")[0].trim();
      if (!base) continue;
      const key = base.toLowerCase();
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { title: base, count: 1 });
    }
  }
  let best: { title: string; count: number } | null = null;
  for (const item of counts.values()) {
    if (!best || item.count > best.count) best = item;
  }
  return best;
}

async function exportNominationPoster(data: Detail, entries: NominationEntry[]) {
  const picks = data.awards
    .map((award, idx) => {
      const entry = entries.find((e) => e.awardId === award.id);
      const first = entry?.candidates.find((c) => c.title.trim());
      return first
        ? {
            idx: idx + 1,
            awardTitle: award.title,
            category: award.category,
            custom: Boolean(award.custom),
            kind: referenceKindForAward(award),
            candidate: first
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const N = picks.length;
  if (!N) return;
  const officialTotal = data.awards.filter((a) => !a.custom).length;
  const totalAwards = Math.max(officialTotal, N);

  // Dynamic column count C based on N
  const cols =
    N === 1 ? 1 :
    N <= 4 ? 2 :
    N <= 9 ? 3 :
    N <= 16 ? 4 :
    N <= 25 ? 5 : 6;

  const remainder = N % cols;
  const emptySlots = remainder === 0 ? 0 : cols - remainder;
  const rows = Math.ceil(N / cols);

  const W = cols === 1 ? 680 : 1440;
  const padX = cols === 1 ? 48 : 44;
  const innerW = W - padX * 2;
  const gap = cols >= 6 ? 16 : cols >= 5 ? 18 : 22;
  const cardW = cols === 1 ? Math.min(480, innerW) : Math.floor((innerW - (cols - 1) * gap) / cols);
  const startX = cols === 1 ? Math.floor((W - cardW) / 2) : padX;
  const imgH = Math.round(cardW * 1.5); // Strict 2:3 vertical poster aspect ratio
  const bandH = cols >= 6 ? 78 : cols >= 5 ? 86 : 98;
  const cardH = imgH + bandH;
  const headerH = 216;
  const footerH = 76;
  const H = headerH + rows * cardH + Math.max(0, rows - 1) * gap + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background + subtle dot grid
  ctx.fillStyle = "#0E0E11";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for (let gx = 16; gx < W; gx += 24) {
    for (let gy = 24; gy < H; gy += 24) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Hazard stripe top bar
  drawHazardStripe(ctx, 0, 0, W, 14);

  // Header
  ctx.fillStyle = "#D4FF00";
  ctx.font = "italic 900 28px sans-serif";
  ctx.fillText(`/// ${data.year} ANIMATCH AWARDS /// MY PICKS`, padX, 70);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 50px sans-serif";
  ctx.fillText(fitText(ctx, data.title, W - padX * 2), padX, 134);

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "700 21px sans-serif";
  ctx.fillText(`已锁定 ${N} / ${totalAwards} 项年度奖项 · ${cols}×${rows} 自适应方阵 · ANIMATCH`, padX, 178);

  // Draw nominated award cards
  const awardFontSize = cols >= 6 ? 13 : cols >= 5 ? 14 : 16;
  const titleFontSize = cols >= 6 ? 16 : cols >= 5 ? 18 : 21;
  const subFontSize = cols >= 6 ? 12 : 13;
  const badgeH = cols >= 6 ? 26 : 32;
  const badgeW = cols >= 6 ? 92 : 112;

  for (let i = 0; i < N; i++) {
    const item = picks[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (cardW + gap);
    const y = headerH + row * (cardH + gap);

    ctx.fillStyle = "#18181D";
    ctx.fillRect(x, y, cardW, cardH);
    ctx.strokeStyle = "#2A2A32";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, cardW, cardH);

    // Draw cover (direct for mzstatic, proxy fallback for others)
    if (item.candidate.coverUrl) {
      const rawUrl = item.candidate.coverUrl;
      const loadSrc = rawUrl.startsWith("/")
        ? rawUrl
        : /^https:\/\/is\d+-ssl\.mzstatic\.com\//i.test(rawUrl)
          ? rawUrl
          : `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = "anonymous";
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = loadSrc;
        });
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, cardW, imgH);
        ctx.clip();
        if (item.kind === "character") {
          ctx.fillStyle = "#0E0E11";
          ctx.fillRect(x, y, cardW, imgH);
          const scale = Math.min(cardW / img.naturalWidth, imgH / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, x + (cardW - dw) / 2, y + (imgH - dh) / 2, dw, dh);
        } else {
          const scale = Math.max(cardW / img.naturalWidth, imgH / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          const dy = item.kind === "person" ? y : y + (imgH - dh) / 2;
          ctx.drawImage(img, x + (cardW - dw) / 2, dy, dw, dh);
        }
        ctx.restore();
      } catch {
        // fallback solid block
      }
    }

    // Top-left acid badge (magenta for custom awards)
    ctx.fillStyle = item.custom ? "#FF2A54" : "#D4FF00";
    ctx.fillRect(x, y, item.custom ? badgeW + 6 : badgeW, badgeH);
    ctx.fillStyle = item.custom ? "#FFFFFF" : "#000000";
    ctx.font = `italic 900 ${cols >= 6 ? 14 : 16}px sans-serif`;
    ctx.fillText(item.custom ? "CUSTOM" : `${String(item.idx).padStart(2, "0")} / PICK`, x + 8, y + badgeH - 7);

    // Bottom info band
    const bandY = y + imgH;
    ctx.fillStyle = "#0E0E11";
    ctx.fillRect(x, bandY, cardW, bandH);
    const padCard = cols >= 6 ? 10 : 12;
    const maxTextW = cardW - padCard * 2;

    ctx.fillStyle = "#D4FF00";
    ctx.font = `700 ${awardFontSize}px sans-serif`;
    ctx.fillText(fitText(ctx, item.awardTitle, maxTextW), x + padCard, bandY + (cols >= 6 ? 21 : 25));

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 ${titleFontSize}px sans-serif`;
    ctx.fillText(fitText(ctx, item.candidate.title, maxTextW), x + padCard, bandY + (cols >= 6 ? 46 : 54));

    if (item.candidate.workTitle && item.candidate.workTitle !== item.candidate.title) {
      ctx.fillStyle = "#9CA3AF";
      ctx.font = `600 ${subFontSize}px sans-serif`;
      ctx.fillText(fitText(ctx, item.candidate.workTitle, maxTextW), x + padCard, bandY + (cols >= 6 ? 67 : 78));
    }
  }

  // Tail-row Adaptive Filler Card (彻底消灭尾行留白)
  if (emptySlots > 0) {
    const fx = startX + remainder * (cardW + gap);
    const fy = headerH + (rows - 1) * (cardH + gap);
    const fw = emptySlots * cardW + (emptySlots - 1) * gap;
    const fh = cardH;
    const topWork = findTopWork(entries);

    // Card base
    ctx.fillStyle = "#15151B";
    ctx.fillRect(fx, fy, fw, fh);
    ctx.strokeStyle = "#D4FF00";
    ctx.lineWidth = 3;
    ctx.strokeRect(fx + 1.5, fy + 1.5, fw - 3, fh - 3);

    // Top & bottom hazard stripes inside filler card
    drawHazardStripe(ctx, fx + 3, fy + 3, fw - 6, 10);
    drawHazardStripe(ctx, fx + 3, fy + fh - 13, fw - 6, 10);

    if (emptySlots === 1) {
      // Compact vertical badge card
      const cx = fx + fw / 2;
      ctx.textAlign = "center";

      ctx.fillStyle = "#FF2A54";
      ctx.fillRect(fx + 16, fy + 32, fw - 32, 26);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 13px sans-serif";
      ctx.fillText("SPECIAL EDITION", cx, fy + 50);

      ctx.fillStyle = "#D4FF00";
      ctx.font = `italic 900 ${cols >= 6 ? 56 : 72}px sans-serif`;
      ctx.fillText(String(data.year), cx, fy + fh * 0.42);

      // LOCKED N/42 badge
      const pillW = Math.min(fw - 28, 172);
      ctx.fillStyle = "#D4FF00";
      ctx.fillRect(cx - pillW / 2, fy + fh * 0.50, pillW, 34);
      ctx.fillStyle = "#000000";
      ctx.font = "italic 900 16px sans-serif";
      ctx.fillText(`LOCKED ${N}/${totalAwards}`, cx, fy + fh * 0.50 + 23);

      // Divider
      ctx.strokeStyle = "#2A2A32";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx + 22, fy + fh * 0.70);
      ctx.lineTo(fx + fw - 22, fy + fh * 0.70);
      ctx.stroke();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 15px sans-serif";
      ctx.fillText("ANIMATCH AWARDS", cx, fy + fh * 0.80);

      ctx.fillStyle = "#9CA3AF";
      ctx.font = "700 12px sans-serif";
      ctx.fillText(fitText(ctx, "animatch.sparrowland.xyz", fw - 20), cx, fy + fh * 0.88);
      ctx.textAlign = "left";
    } else {
      // Wide horizontal magazine data card (emptySlots >= 2)
      const leftPad = 32;
      const splitX = fx + Math.round(fw * 0.62);

      // Left zone: Personal stats & top anime
      ctx.fillStyle = "#D4FF00";
      ctx.font = "italic 900 20px sans-serif";
      ctx.fillText(`/// ${data.year} PERSONAL REPORT`, fx + leftPad, fy + 58);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 34px sans-serif";
      ctx.fillText(`已锁定 ${N} / ${totalAwards} 项年度大赏`, fx + leftPad, fy + 110);

      // Segmented charge bar
      const segTotal = 14;
      const segFilled = Math.max(1, Math.round((N / totalAwards) * segTotal));
      const segW = Math.min(26, Math.floor((splitX - fx - leftPad * 2 - (segTotal - 1) * 6) / segTotal));
      for (let s = 0; s < segTotal; s++) {
        ctx.fillStyle = s < segFilled ? "#D4FF00" : "#2A2A32";
        ctx.fillRect(fx + leftPad + s * (segW + 6), fy + 132, segW, 12);
      }

      if (topWork) {
        ctx.fillStyle = "#FF2A54";
        ctx.font = "800 16px sans-serif";
        ctx.fillText(`年度本命（提名次数最多 · 出现 ${topWork.count} 次）`, fx + leftPad, fy + 196);

        ctx.fillStyle = "#FFFFFF";
        ctx.font = "900 30px sans-serif";
        ctx.fillText(fitText(ctx, `《${topWork.title}》`, splitX - fx - leftPad - 24), fx + leftPad, fy + 240);
      }

      ctx.fillStyle = "#9CA3AF";
      ctx.font = "600 16px sans-serif";
      ctx.fillText("这一年追过的新番、角色、OP/ED 与神回，在此留档。", fx + leftPad, fy + fh - 42);

      // Vertical dashed divider
      ctx.save();
      ctx.strokeStyle = "#2A2A32";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(splitX, fy + 34);
      ctx.lineTo(splitX, fy + fh - 34);
      ctx.stroke();
      ctx.restore();

      // Right zone: Stamp + CTA + URL
      const rx = splitX + (fx + fw - splitX) / 2;
      const rightW = fx + fw - splitX - 36;
      ctx.textAlign = "center";

      ctx.fillStyle = "#D4FF00";
      ctx.font = "italic 900 66px sans-serif";
      ctx.fillText(String(data.year), rx, fy + fh * 0.40);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 22px sans-serif";
      ctx.fillText("交出你的年度最佳", rx, fy + fh * 0.56);

      const urlPillW = Math.min(rightW, 300);
      ctx.fillStyle = "#D4FF00";
      ctx.fillRect(rx - urlPillW / 2, fy + fh * 0.65, urlPillW, 38);
      ctx.fillStyle = "#000000";
      ctx.font = "900 15px sans-serif";
      ctx.fillText(fitText(ctx, "animatch.sparrowland.xyz/awards", urlPillW - 16), rx, fy + fh * 0.65 + 24);

      ctx.fillStyle = "#9CA3AF";
      ctx.font = "700 13px sans-serif";
      ctx.fillText("ANIMATCH ANNUAL ANIME AWARDS", rx, fy + fh - 40);
      ctx.textAlign = "left";
    }
  }

  // Footer
  ctx.fillStyle = "#6B7280";
  ctx.font = "700 17px sans-serif";
  ctx.fillText(`ANIMATCH ${data.year} ANNUAL ANIME AWARDS · animatch.sparrowland.xyz/awards`, padX, H - 30);

  const link = document.createElement("a");
  link.download = `animatch-${data.year}-my-picks.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function CeremonyWorkspace({ ceremonyId, embedded = false }: { ceremonyId: string; embedded?: boolean }) {
  const params = { id: ceremonyId };
  const api = `/api/ceremonies/${encodeURIComponent(params.id)}`;
  const [data, setData] = useState<Detail | null>(null);
  const [myAnime, setMyAnime] = useState<MyRankedAnime[]>([]);
  const [songs2026, setSongs2026] = useState<Songs2026Payload>({ templateId: null, title: "", tracks: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [exportingPoster, setExportingPoster] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [entries, setEntries] = useState<NominationEntry[]>([]);
  const [dirty, setDirty] = useState(false);
  const [shortlist, setShortlist] = useState<Shortlist>({});
  const [shortlistDirty, setShortlistDirty] = useState(false);
  const [tab, setTab] = useState<"mine" | "published" | "organizer">("mine");
  const [expandedId, setExpandedId] = useState<string>("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [organizerAwardId, setOrganizerAwardId] = useState<string>("");
  const [clock, setClock] = useState(Date.now());
  const [candidatePage, setCandidatePage] = useState(1);
  const [deleteTitle, setDeleteTitle] = useState("");
  const [deleted, setDeleted] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);
  const [mergeFrom, setMergeFrom] = useState("");
  const [mergeTo, setMergeTo] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [joinedCustomIds, setJoinedCustomIds] = useState<string[]>([]);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customNote, setCustomNote] = useState("");
  const [customKind, setCustomKind] = useState<"subject" | "character" | "person" | "free">("subject");
  const [creatingCustom, setCreatingCustom] = useState(false);

  const editVersion = useRef(0);
  const saving = useRef(false);
  const saveRef = useRef<(action: "save" | "submit", auto?: boolean) => Promise<void>>();

  const load = useCallback(async (reset = false) => {
    const next = await featureRequest<Detail>(api);
    setData(next);
    setOrganizerAwardId((id) => id || next.awards[0]?.id || "");
    if (reset) {
      editVersion.current++;
      setAutoPaused(false);
      setEntries(next.mine.draft);
      setDirty(false);
      setShortlist(next.organizer?.shortlist ?? {});
      setShortlistDirty(false);
    }
    return next;
  }, [api]);

  useEffect(() => {
    load(true).catch((e) => setError(e.message)).finally(() => setLoading(false));
    featureRequest<MyRankedAnime[]>(`${api}/my-anime`).then(setMyAnime).catch(() => {});
    featureRequest<Songs2026Payload>(`${api}/songs-2026`).then(setSongs2026).catch(() => {});
  }, [api, load]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!dirty && !shortlistDirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty, shortlistDirty]);

  useEffect(() => {
    if (!dirty || busy || autoSaving || autoPaused || !data?.canEdit || deleted) return;
    const timer = setTimeout(() => {
      void saveRef.current?.("save", true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [entries, dirty, busy, autoSaving, autoPaused, data?.canEdit, deleted]);

  async function handleCreateCustomAward() {
    if (!data || creatingCustom) return;
    const title = customTitle.trim();
    if (title.length < 2) {
      setError("自定义奖项名称至少需要 2 个字");
      return;
    }
    setCreatingCustom(true);
    setError("");
    setNotice("");
    try {
      const res = await featureRequest<{ award: Detail["awards"][number]; existed: boolean }>(`${api}/custom-awards`, {
        method: "POST",
        body: JSON.stringify({ title, note: customNote.trim(), kind: customKind })
      });
      setData((old) => {
        if (!old) return old;
        const alreadyIn = old.awards.some((a) => a.id === res.award.id);
        return alreadyIn ? old : { ...old, awards: [...old.awards, res.award] };
      });
      setJoinedCustomIds((old) => (old.includes(res.award.id) ? old : [...old, res.award.id]));
      setCustomTitle("");
      setCustomNote("");
      setShowCustomForm(false);
      setExpandedId(res.award.id);
      setNotice(
        res.existed
          ? `「${res.award.title}」已存在，已直接加入你的提名册！`
          : `已创建自创奖项「${res.award.title}」，现在就可以锁定候选并导出到海报！`
      );
      setTimeout(() => {
        const el = document.getElementById(`award-band-${res.award.id}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建自定义奖项失败");
    } finally {
      setCreatingCustom(false);
    }
  }

  function updateEntry(entry: NominationEntry) {
    editVersion.current++;
    setEntries((old) => [...old.filter((item) => item.awardId !== entry.awardId), entry]);
    setDirty(true);
    setNotice("");
  }

  async function handleUploadCustomCover(file: File, entry: NominationEntry, slotIdx: number) {
    if (!data) return;
    setUploadingCover(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${api}/upload-cover`, { method: "POST", body: form });
      const json = (await res.json()) as { ok?: boolean; data?: { coverUrl?: string }; error?: { message?: string } };
      if (!res.ok || !json.data?.coverUrl) {
        throw new Error(json.error?.message || "图片上传失败");
      }
      updateEntry({
        ...entry,
        candidates: entry.candidates.map((c, i) => (i === slotIdx ? { ...c, coverUrl: json.data!.coverUrl } : c))
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "图片上传失败");
    } finally {
      setUploadingCover(false);
    }
  }

  async function save(action: "save" | "submit", auto = false) {
    if (!data || saving.current) return;
    const version = editVersion.current;
    const cleaned = entries.map((entry) => ({
      ...entry,
      candidates: entry.candidates.filter((c) => [c.title, c.workTitle, c.reason, c.mediaUrl].some((v) => v.trim()))
    }));
    const progress = ballotProgress(cleaned, data.awards);
    if (
      action === "submit" &&
      !window.confirm(`确认提交整份提名？已锁定 ${progress.nominated} 个奖项（跳过 ${progress.skipped} 项）。截止前可随时修改重交。`)
    ) {
      return;
    }
    saving.current = true;
    if (auto) setAutoSaving(true);
    else setBusy(true);
    setError("");
    if (!auto) setNotice("");
    try {
      const saved = await featureRequest<{ revision: number; savedAt: string; submittedAt: string | null }>(`${api}/ballot`, {
        method: "PUT",
        body: JSON.stringify({ action, revision: data.mine.revision, entries: cleaned })
      });
      if (editVersion.current === version) {
        setEntries(cleaned);
        setDirty(false);
      }
      setAutoPaused(false);
      setData(
        (old) =>
          old && {
            ...old,
            submittedCount: old.submittedCount + (action === "submit" && !old.mine.submittedAt ? 1 : 0),
            mine: {
              ...old.mine,
              ...saved,
              draft: cleaned,
              submitted: action === "submit" ? cleaned : old.mine.submitted
            }
          }
      );
      if (!auto) setNotice(action === "submit" ? "提名已正式锁定提交！可点击上方生成年度提名海报。" : "草稿已自动保存。");
    } catch (e) {
      setAutoPaused(true);
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      saving.current = false;
      setBusy(false);
      setAutoSaving(false);
    }
  }
  saveRef.current = save;

  async function organize(action: "freeze" | "save" | "publish") {
    if (!data) return;
    if (action === "freeze" && !window.confirm("结束征集后所有人都不能再修改提名，只汇总已正式提交的版本。确定？")) return;
    const unselected = data.awards.filter((a) => !shortlist[a.id]?.length).length;
    if (action === "publish" && !window.confirm(`公布入围名单？${unselected} 个奖项暂未设入围。公布后名单固定。`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await featureRequest<{ revision: number }>(
        action === "freeze" ? api : `${api}/shortlist`,
        {
          method: action === "freeze" ? "PATCH" : "PUT",
          body: JSON.stringify({ revision: data.revision, shortlist, publish: action === "publish" })
        }
      );
      setData((old) => old && { ...old, revision: saved.revision, status: action === "freeze" ? "FROZEN" : action === "publish" ? "PUBLISHED" : old.status });
      setShortlistDirty(false);
      await load(false);
      setNotice(action === "freeze" ? "征集已结束。" : action === "publish" ? "入围名单已公布。" : "入围草案已保存。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  async function merge() {
    if (!data || !mergeFrom || !mergeTo || mergeFrom === mergeTo || !window.confirm("将来源候选合并到目标？")) return;
    setBusy(true);
    setError("");
    try {
      await featureRequest(`${api}/merge`, {
        method: "POST",
        body: JSON.stringify({ awardId: organizerAwardId, from: mergeFrom, to: mergeTo, revision: data.revision })
      });
      setMergeFrom("");
      setMergeTo("");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "合并失败");
    } finally {
      setBusy(false);
    }
  }

  async function removeCeremony() {
    if (!data || deleteTitle !== data.title || !window.confirm(`永久删除「${data.title}」？此操作不可恢复。`)) return;
    setBusy(true);
    setError("");
    try {
      await featureRequest(api, { method: "DELETE", body: JSON.stringify({ revision: data.revision, title: deleteTitle }) });
      setDirty(false);
      setShortlistDirty(false);
      setDeleted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBusy(false);
    }
  }

  function exportSummary(detail = false) {
    if (!data?.organizer) return;
    const rows: (string | number)[][] = [
      detail
        ? ["奖项", "候选", "所属作品", "提名者", "理由", "素材链接"]
        : ["奖项", "候选", "所属作品", "提名人数", "是否入围", "Bangumi 资料"]
    ];
    for (const summary of data.organizer.summaries) {
      for (const candidate of summary.candidates) {
        const title = data.awards.find((a) => a.id === summary.awardId)?.title ?? "";
        if (detail) {
          for (const supporter of candidate.supporters) {
            rows.push([title, candidate.title, candidate.workTitle, supporter.name, supporter.reason, supporter.mediaUrl]);
          }
        } else {
          rows.push([
            title,
            candidate.title,
            candidate.workTitle,
            candidate.count,
            shortlist[summary.awardId]?.includes(candidate.key) ? "是" : "否",
            candidate.reference ? referenceUrl(candidate.reference) : ""
          ]);
        }
      }
    }
    download(
      `年度提名-${detail ? "明细" : "候选汇总"}-${data.year}.csv`,
      "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
      "text/csv;charset=utf-8"
    );
  }

  async function share() {
    const result = await copyTextWithFallback(window.location.href);
    setNotice(result === "copied" ? "活动链接已复制，可直接发给朋友。" : `请复制地址栏链接：${window.location.href}`);
    setMenuOpen(false);
  }

  function jumpToAward(awardId: string, open = true) {
    if (open) setExpandedId(awardId);
    const el = document.getElementById(`award-band-${awardId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const categories = useMemo(
    () => (data ? [...new Set(data.awards.map((a) => a.category))] : []),
    [data]
  );

  if (deleted) {
    return (
      <div className="street-bg min-h-screen p-8 text-white">
        <div className="mx-auto max-w-xl border-2 border-[#2A2A32] bg-[#18181D] p-6">
          <h1 className="text-xl font-black">活动已删除</h1>
          <Link href="/awards" className="street-btn-acid mt-4 inline-block px-5 py-2.5 text-sm font-extrabold">
            返回年度大赏
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="street-bg min-h-screen p-8 text-sm text-[#9CA3AF]">
        <p role="status" className="mx-auto max-w-6xl">正在加载提名册…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="street-bg min-h-screen p-6 text-white">
        <div className="mx-auto max-w-xl border-2 border-[#2A2A32] bg-[#18181D] p-6">
          <h1 className="text-xl font-black">暂时无法打开活动</h1>
          <p role="alert" className="my-3 text-sm text-[#FF2A54]">{error}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              className="street-btn-acid px-5 py-2.5 text-sm font-extrabold"
              href={`/login?next=${encodeURIComponent(`/ceremonies/${params.id}`)}`}
            >
              登录后参与
            </Link>
            <AwardMembers id={params.id} onJoined={() => void load(true)} />
          </div>
        </div>
      </div>
    );
  }

  const officialAwards = data.awards.filter((a) => !a.custom);
  const customAwards = data.awards.filter((a) => a.custom);
  const joinedCustomSet = new Set([
    ...joinedCustomIds,
    ...entries.filter((e) => e.candidates.some((c) => c.title.trim())).map((e) => e.awardId)
  ]);
  const myCustomAwards = customAwards.filter((a) => joinedCustomSet.has(a.id));
  const customCounts = data.customAwardCounts ?? {};
  const poolCustomAwards = customAwards
    .filter((a) => !joinedCustomSet.has(a.id))
    .sort((a, b) => (customCounts[b.id] ?? 0) - (customCounts[a.id] ?? 0));

  const progress = ballotProgress(
    entries.map((e) => ({ ...e, candidates: e.candidates.filter((c) => c.title.trim()) })),
    officialAwards
  );
  const customNominatedCount = myCustomAwards.filter((a) =>
    entries.some((e) => e.awardId === a.id && !e.skipped && e.candidates.some((c) => c.title.trim()))
  ).length;
  const canEdit = data.status === "OPEN" && new Date(data.deadline).getTime() > clock;
  const totalSlotsPicked = entries.reduce((sum, e) => sum + e.candidates.filter((c) => c.title.trim()).length, 0);
  const segments = Math.min(12, Math.max(5, officialAwards.length));
  const filledSegments = officialAwards.length ? Math.round(((progress.nominated + progress.skipped) / officialAwards.length) * segments) : 0;
  const coreAwards = officialAwards.filter((a) => isCoreAwardTitle(a.title));
  const extraAwards = officialAwards.filter((a) => !isCoreAwardTitle(a.title));
  const orgAward = data.awards.find((a) => a.id === organizerAwardId) ?? data.awards[0];
  const orgSummary = data.organizer?.summaries.find((s) => s.awardId === orgAward.id);

  function renderAwardBand(award: Detail["awards"][number], globalIndex: number) {
    const entry = entries.find((e) => e.awardId === award.id) ?? { awardId: award.id, skipped: false, candidates: [] };
    const validCandidates = entry.candidates.filter((c) => c.title.trim());
    const validCount = validCandidates.length;
    const isExpanded = expandedId === award.id;
    const theme = getCategoryTheme(award.category);
    const awardKind = referenceKindForAward(award);
    const slotFit = awardKind === "character" ? "contain" : awardKind === "person" ? "cover-top" : "cover";
    const suggestions = data!.suggestions?.find((s) => s.awardId === award.id)?.candidates ?? [];
    const nextAward = data!.awards[globalIndex + 1];

    return (
      <article
        key={award.id}
        id={`award-band-${award.id}`}
        className="min-w-0 scroll-mt-36 overflow-hidden rounded-sm border-2 bg-[#18181D] transition-colors"
        style={{
          borderColor: isExpanded ? "#D4FF00" : validCount > 0 ? "#FFFFFF" : "#2A2A32",
          borderLeftWidth: 5,
          borderLeftColor: theme.accent
        }}
      >
        {/* Header Row */}
        <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="street-num text-sm font-bold text-[#9CA3AF]">
                {String(globalIndex + 1).padStart(2, "0")}
              </span>
              <span className="street-skew inline-block px-2 py-0.5 text-[11px] font-extrabold text-black" style={{ backgroundColor: theme.accent }}>
                <span className="street-unskew">{award.category}</span>
              </span>
              {entry.skipped ? (
                <span className="border border-[#2A2A32] bg-[#0E0E11] px-2 py-0.5 text-xs font-bold text-[#9CA3AF]">
                  已跳过
                </span>
              ) : validCount > 0 ? (
                <span className="street-num bg-[#D4FF00] px-2 py-0.5 text-xs font-black text-black">
                  LOCKED {validCount}/3
                </span>
              ) : null}
            </div>
            <h2 className="mt-2 text-xl font-black tracking-tight text-white sm:text-2xl">
              {award.title}
            </h2>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              {getAwardNote(award.title, award.note)}
              {award.custom && award.createdBy ? ` · 由 ${award.createdBy} 发起` : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setExpandedId(isExpanded ? "" : award.id)}
            className={`street-clip-sm shrink-0 px-4 py-2 text-xs font-extrabold transition-colors ${
              isExpanded
                ? "bg-[#2A2A32] text-white"
                : "border-2 border-white bg-[#0E0E11] text-white hover:bg-[#D4FF00] hover:border-[#D4FF00] hover:text-black"
            }`}
          >
            {isExpanded ? "收起面板 ▲" : "展开选番 ▼"}
          </button>
        </div>

        {/* 3 Squad Slots (2:3 Vertical Poster Slots) — Always visible unless skipped */}
        {!entry.skipped && (
          <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            <div className="grid grid-cols-3 gap-3 sm:max-w-xl sm:gap-4">
              {[0, 1, 2].map((slotIndex) => {
                const cand = entry.candidates[slotIndex];
                const hasContent = Boolean(cand && cand.title.trim());

                if (hasContent && cand) {
                  const cardKey = `${award.id}:${slotIndex}`;
                  return (
                    <div
                      key={slotIndex}
                      className="group relative aspect-[2/3] overflow-hidden rounded-sm border-2 border-[#D4FF00] bg-[#0E0E11] shadow-[3px_3px_0_#D4FF00]"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setExpandedId(award.id);
                          setEditingKey(cardKey);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setExpandedId(award.id);
                            setEditingKey(cardKey);
                          }
                        }}
                        className="h-full w-full cursor-pointer"
                      >
                        {cand.coverUrl ? (
                          <AnimeCover
                            src={cand.coverUrl}
                            title={cand.title}
                            size="md"
                            fit={slotFit}
                            className="h-full w-full rounded-none border-0 transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col justify-between bg-[#161722] p-3">
                            <span className="street-num text-[11px] font-bold text-[#9CA3AF]">
                              {theme.en}
                            </span>
                            <p className="line-clamp-4 text-sm font-black text-white sm:text-base">
                              {cand.title}
                            </p>
                            <span className="truncate text-[11px] text-[#9CA3AF]">
                              {cand.workTitle || "手填候选"}
                            </span>
                          </div>
                        )}
                        {/* Bottom dark overlay for title + workTitle */}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black via-black/85 to-transparent px-2 pb-2 pt-8 sm:px-2.5 sm:pb-2.5">
                          <p className="line-clamp-2 text-xs font-extrabold leading-4 text-white sm:text-sm">
                            {cand.title}
                          </p>
                          {cand.workTitle && cand.workTitle !== cand.title && (
                            <p className="mt-0.5 truncate text-[10px] font-bold text-[#D4FF00] sm:text-[11px]">
                              {cand.workTitle}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Top-left skewed acid corner badge */}
                      <div className="street-skew pointer-events-none absolute left-1.5 top-1.5 z-20 bg-[#D4FF00] px-1.5 py-0.5 text-[9px] font-black text-black sm:px-2 sm:text-[10px]">
                        <span className="street-unskew street-num">0{slotIndex + 1} / PICK</span>
                      </div>

                      {/* Top-right reorder + remove controls */}
                      {canEdit && (
                        <div className="absolute right-1 top-1 z-30 flex items-center gap-1 opacity-95 transition-opacity sm:right-1.5 sm:top-1.5 sm:opacity-0 sm:group-hover:opacity-100">
                          {slotIndex > 0 && (
                            <button
                              type="button"
                              title="前移一位"
                              aria-label={`将 ${cand.title} 前移一位`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = [...entry.candidates];
                                [next[slotIndex - 1], next[slotIndex]] = [next[slotIndex], next[slotIndex - 1]];
                                updateEntry({ ...entry, candidates: next });
                              }}
                              className="flex h-6 w-6 items-center justify-center bg-black/85 text-xs font-black text-white hover:bg-[#D4FF00] hover:text-black sm:h-7 sm:w-7"
                            >
                              ←
                            </button>
                          )}
                          {slotIndex < entry.candidates.length - 1 && (
                            <button
                              type="button"
                              title="后移一位"
                              aria-label={`将 ${cand.title} 后移一位`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = [...entry.candidates];
                                [next[slotIndex], next[slotIndex + 1]] = [next[slotIndex + 1], next[slotIndex]];
                                updateEntry({ ...entry, candidates: next });
                              }}
                              className="flex h-6 w-6 items-center justify-center bg-black/85 text-xs font-black text-white hover:bg-[#D4FF00] hover:text-black sm:h-7 sm:w-7"
                            >
                              →
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`移除 ${cand.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              updateEntry({
                                ...entry,
                                candidates: entry.candidates.filter((_, i) => i !== slotIndex)
                              });
                            }}
                            className="flex h-6 w-6 items-center justify-center bg-[#FF2A54] text-xs font-black text-white sm:h-7 sm:w-7"
                          >
                            ×
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                // Empty Industrial Dashed Slot
                return (
                  <button
                    key={slotIndex}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setExpandedId(award.id)}
                    className="group flex aspect-[2/3] flex-col items-center justify-center gap-1.5 rounded-sm border-2 border-dashed border-[#2A2A32] bg-[#0E0E11]/70 p-2 text-center transition-colors hover:border-[#D4FF00] hover:bg-[#161722] disabled:opacity-40"
                  >
                    <span className="street-num text-2xl font-black text-[#2A2A32] transition-colors group-hover:text-[#D4FF00]">
                      +
                    </span>
                    <span className="text-[11px] font-bold text-[#6B7280] group-hover:text-white">
                      空缺席位
                    </span>
                    <span className="street-num text-[10px] text-[#4B5563]">
                      SLOT 0{slotIndex + 1}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Expanded Picker Drawer */}
        {isExpanded && (
          <div className="space-y-5 border-t-2 border-[#2A2A32] bg-[#161722] p-5 sm:p-6">
            {entry.skipped ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#2A2A32] bg-[#0E0E11] p-4 text-sm text-[#9CA3AF]">
                <span>已跳过这个奖项。</span>
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => updateEntry({ awardId: award.id, skipped: false, candidates: [] })}
                  className="street-btn-acid px-4 py-2 text-xs font-extrabold"
                >
                  取消跳过，重新选番
                </button>
              </div>
            ) : (
              <>
                <EditorialCandidatePicker
                  ceremonyId={data!.id}
                  award={award}
                  assisted={data!.nominationMode === "ASSISTED"}
                  initial={suggestions}
                  myAnime={myAnime}
                  songs2026={songs2026}
                  selected={entry.candidates}
                  accentColor={theme.accent}
                  disabled={
                    !canEdit ||
                    busy ||
                    (entry.candidates.length >= 3 &&
                      !entry.candidates.some((c) => ![c.title, c.workTitle, c.reason, c.mediaUrl].some((v) => v.trim())))
                  }
                  onChoose={(candidate) => {
                    if (entry.candidates.some((c) => nomineeKey(c) === nomineeKey(candidate))) return;
                    const emptyIdx = entry.candidates.findIndex(
                      (c) => ![c.title, c.workTitle, c.reason, c.mediaUrl].some((v) => v.trim())
                    );
                    const next =
                      emptyIdx >= 0
                        ? entry.candidates.map((c, i) => (i === emptyIdx ? candidate : c))
                        : [...entry.candidates, candidate];
                    if (next.length > 3) return;
                    updateEntry({ ...entry, skipped: false, candidates: next });
                    if (candidate.title.endsWith(" · ")) {
                      setEditingKey(`${award.id}:${next.length - 1}`);
                    }
                  }}
                  onManualAdd={() => {
                    if (!canEdit || busy || entry.candidates.length >= 3) return;
                    const nextList = [...entry.candidates, emptyCandidate()];
                    updateEntry({ ...entry, skipped: false, candidates: nextList });
                    setEditingKey(`${award.id}:${nextList.length - 1}`);
                  }}
                />

                {/* Inline Editor for a specific slot when requested or manual add */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2A32] pt-4">
                  <button
                    type="button"
                    disabled={!canEdit || busy || entry.candidates.length >= 3}
                    onClick={() => {
                      const nextList = [...entry.candidates, emptyCandidate()];
                      updateEntry({ ...entry, skipped: false, candidates: nextList });
                      setEditingKey(`${award.id}:${nextList.length - 1}`);
                    }}
                    className="border-2 border-[#2A2A32] bg-[#0E0E11] px-3.5 py-2 text-xs font-bold text-white hover:border-[#D4FF00] disabled:opacity-40"
                  >
                    + 手动填写候选（单集 / 场面 / 无条目）
                  </button>
                  <span className="text-xs text-[#9CA3AF]">点击上方任意已填海报卡可补充推荐理由或片段链接</span>
                </div>

                {editingKey && editingKey.startsWith(`${award.id}:`) && (() => {
                  const slotIdx = Number(editingKey.split(":")[1]);
                  const cand = entry.candidates[slotIdx];
                  if (!cand) return null;
                  return (
                    <div className="space-y-3 border-2 border-[#D4FF00] bg-[#0E0E11] p-4">
                      <div className="flex items-center justify-between">
                        <span className="street-num text-xs font-black text-[#D4FF00]">
                          EDIT SLOT 0{slotIdx + 1} · 补充详情
                        </span>
                        <button type="button" onClick={() => setEditingKey(null)} className="text-xs font-bold text-white hover:text-[#D4FF00]">
                          完成 ✕
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          maxLength={150}
                          readOnly={!!cand.reference}
                          disabled={!canEdit || busy}
                          className="min-h-10 w-full rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-3 py-2 text-sm text-white focus:border-[#D4FF00]"
                          placeholder="候选名称（作品、角色、单集或曲名）"
                          value={cand.title}
                          onChange={(e) =>
                            updateEntry({
                              ...entry,
                              candidates: entry.candidates.map((c, i) => (i === slotIdx ? { ...c, title: e.target.value } : c))
                            })
                          }
                        />
                        <input
                          maxLength={150}
                          disabled={!canEdit || busy}
                          className="min-h-10 w-full rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-3 py-2 text-sm text-white focus:border-[#D4FF00]"
                          placeholder="所属作品（选填）"
                          value={cand.workTitle}
                          onChange={(e) =>
                            updateEntry({
                              ...entry,
                              candidates: entry.candidates.map((c, i) => (i === slotIdx ? { ...c, workTitle: e.target.value } : c))
                            })
                          }
                        />
                      </div>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        disabled={!canEdit || busy}
                        className="w-full rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-3 py-2 text-sm text-white focus:border-[#D4FF00]"
                        placeholder="推荐理由（选填）"
                        value={cand.reason}
                        onChange={(e) =>
                          updateEntry({
                            ...entry,
                            candidates: entry.candidates.map((c, i) => (i === slotIdx ? { ...c, reason: e.target.value } : c))
                          })
                        }
                      />
                      <input
                        type="url"
                        maxLength={1000}
                        disabled={!canEdit || busy}
                        className="min-h-10 w-full rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-3 py-2 text-sm text-white focus:border-[#D4FF00]"
                        placeholder="片段 / OP / ED 链接 https://…（选填）"
                        value={cand.mediaUrl}
                        onChange={(e) =>
                          updateEntry({
                            ...entry,
                            candidates: entry.candidates.map((c, i) => (i === slotIdx ? { ...c, mediaUrl: e.target.value } : c))
                          })
                        }
                      />
                      <div className="flex flex-wrap items-center gap-2 border-t border-[#2A2A32] pt-3">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 border-2 border-[#D4FF00] bg-[#18181D] px-3 py-1.5 text-xs font-extrabold text-[#D4FF00] hover:bg-[#D4FF00] hover:text-black">
                          <span>{uploadingCover ? "上传中…" : "上传自定义封面图"}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            disabled={!canEdit || busy || uploadingCover}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) void handleUploadCustomCover(file, entry, slotIdx);
                            }}
                          />
                        </label>
                        <input
                          type="url"
                          maxLength={1000}
                          disabled={!canEdit || busy}
                          className="min-h-9 min-w-[180px] flex-1 rounded-sm border-2 border-[#2A2A32] bg-[#18181D] px-2.5 py-1 text-xs text-white focus:border-[#D4FF00]"
                          placeholder="或粘贴封面图片链接 https://…（提交后群友可见）"
                          value={cand.coverUrl ?? ""}
                          onChange={(e) =>
                            updateEntry({
                              ...entry,
                              candidates: entry.candidates.map((c, i) =>
                                i === slotIdx ? { ...c, coverUrl: e.target.value.trim() || undefined } : c
                              )
                            })
                          }
                        />
                        {cand.coverUrl && (
                          <button
                            type="button"
                            disabled={!canEdit || busy}
                            onClick={() =>
                              updateEntry({
                                ...entry,
                                candidates: entry.candidates.map((c, i) => (i === slotIdx ? { ...c, coverUrl: undefined } : c))
                              })
                            }
                            className="border border-[#2A2A32] px-2.5 py-1 text-xs text-[#9CA3AF] hover:border-[#FF2A54] hover:text-[#FF2A54]"
                          >
                            清除图片
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            {/* Bottom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2A32] pt-4">
              <button
                type="button"
                disabled={!canEdit || busy}
                onClick={() => {
                  if (entry.candidates.some((c) => c.title) && !window.confirm("跳过会清空本项候选，继续？")) return;
                  updateEntry({ awardId: award.id, skipped: true, candidates: [] });
                  if (nextAward) jumpToAward(nextAward.id, true);
                  else setExpandedId("");
                }}
                className="border border-[#2A2A32] bg-[#0E0E11] px-4 py-2 text-xs font-bold text-[#9CA3AF] hover:border-white hover:text-white"
              >
                跳过此奖项
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedId("")}
                  className="border border-[#2A2A32] bg-[#0E0E11] px-4 py-2 text-xs font-bold text-white"
                >
                  收起
                </button>
                {nextAward && (
                  <button
                    type="button"
                    onClick={() => jumpToAward(nextAward.id, true)}
                    className="street-btn-acid px-4 py-2 text-xs font-extrabold"
                  >
                    下一项 ↓
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="street-bg min-h-screen overflow-x-clip text-white">
      {/* Top Bar — Hidden when embedded directly inside /awards */}
      {!embedded && <header className="border-b-2 border-[#2A2A32] bg-[#0E0E11]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/awards" className="text-sm font-bold text-[#9CA3AF] hover:text-[#D4FF00]">
              ← 年度大赏
            </Link>
            <span className="street-skew inline-block bg-[#FF2A54] px-2.5 py-0.5 text-xs font-extrabold text-white">
              <span className="street-unskew">
                {data.status === "OPEN" && !canEdit ? "征集已截止" : CEREMONY_STATUS[data.status]}
              </span>
            </span>
          </div>

          <div className="relative flex items-center gap-2">
            {data.published.length > 0 && (
              <Link
                href={`/ceremonies/${data.id}/live`}
                className="street-btn-magenta px-3.5 py-1.5 text-xs font-extrabold"
              >
                进入决选现场
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="border-2 border-[#2A2A32] bg-[#18181D] px-3.5 py-1.5 text-xs font-bold text-white hover:border-[#D4FF00]"
            >
              更多 ▾
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-11 z-50 w-52 border-2 border-[#D4FF00] bg-[#18181D] p-1.5 shadow-[4px_4px_0_#000000]">
                <button type="button" onClick={share} className="block w-full px-3 py-2 text-left text-xs font-bold text-white hover:bg-[#D4FF00] hover:text-black">
                  复制邀请链接
                </button>
                <button
                  type="button"
                  onClick={() => { setTab("published"); setMenuOpen(false); }}
                  className="block w-full px-3 py-2 text-left text-xs font-bold text-white hover:bg-[#D4FF00] hover:text-black"
                >
                  查看入围名单
                </button>
                <Link href={`/ceremonies/${data.id}/results`} className="block w-full px-3 py-2 text-left text-xs font-bold text-white hover:bg-[#D4FF00] hover:text-black">
                  获奖总览
                </Link>
                {data.mine.submitted && (
                  <button
                    type="button"
                    onClick={() => {
                      download(
                        `我的年度提名-${data.year}.json`,
                        JSON.stringify({ event: data.title, submittedAt: data.mine.submittedAt, awards: data.awards, entries: data.mine.submitted }, null, 2),
                        "application/json"
                      );
                      setMenuOpen(false);
                    }}
                    className="block w-full px-3 py-2 text-left text-xs font-bold text-[#9CA3AF] hover:bg-[#D4FF00] hover:text-black"
                  >
                    导出 JSON 备份
                  </button>
                )}
                {data.isOwner && (
                  <>
                    <div className="my-1 border-t border-[#2A2A32]" />
                    <button
                      type="button"
                      onClick={() => { setTab("organizer"); setMenuOpen(false); }}
                      className="block w-full px-3 py-2 text-left text-xs font-extrabold text-[#D4FF00] hover:bg-[#D4FF00] hover:text-black"
                    >
                      整理提名（组织者）
                    </button>
                    {data.published.length > 0 && (
                      <Link href={`/ceremonies/${data.id}/host`} className="block w-full px-3 py-2 text-left text-xs font-extrabold text-[#FF2A54] hover:bg-[#FF2A54] hover:text-white">
                        进入导播主持台
                      </Link>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>}

      {/* Hero Title Band (hidden when embedded in /awards which has its own poster-wall Hero) */}
      {!embedded &&
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6">
        <div className="border-2 border-[#2A2A32] bg-[#18181D] p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="street-num text-xs font-bold tracking-widest text-[#D4FF00]">
                {"///"} {data.year} SPECIAL EDITION · {data.ownerName} · {data.submittedCount} PARTICIPANTS
              </p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
                {data.title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tab !== "mine" && (
                <button
                  type="button"
                  onClick={() => setTab("mine")}
                  className="street-btn-acid px-4 py-2 text-xs font-extrabold"
                >
                  ← 返回我的提名
                </button>
              )}
              {totalSlotsPicked > 0 && (
                <button
                  type="button"
                  disabled={exportingPoster}
                  onClick={async () => {
                    setExportingPoster(true);
                    try { await exportNominationPoster(data, entries); }
                    finally { setExportingPoster(false); }
                  }}
                  className="border-2 border-white bg-[#0E0E11] px-4 py-2 text-xs font-extrabold text-white hover:bg-white hover:text-black disabled:opacity-40"
                >
                  {exportingPoster ? "生成海报中…" : "生成我的年度提名海报"}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

}

      {/* Sticky Game Charge Progress Bar + Category Jump */}
      {tab === "mine" && (
        <div className="sticky top-0 z-30 mt-4 border-y-2 border-[#2A2A32] bg-[#0E0E11]/95">
          <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <p className="text-sm font-black text-white">
                    已锁定 <span className="street-num text-lg text-[#D4FF00]">{totalSlotsPicked}</span> 个席位
                    <span className="ml-2 text-xs font-normal text-[#9CA3AF]">
                      （{progress.nominated} 个奖项已填 · {autoSaving ? "保存中…" : data.mine.submittedAt ? "已提交" : "自动草稿"}）
                    </span>
                  </p>
                  {/* Skewed Segmented Charge Bar */}
                  <div className="mt-1.5 flex gap-1" aria-label="提名充能进度">
                    {Array.from({ length: segments }).map((_, i) => (
                      <span
                        key={i}
                        className={`street-skew h-2.5 w-4 sm:w-6 ${
                          i < filledSegments ? "bg-[#D4FF00]" : "bg-[#2A2A32]"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {totalSlotsPicked > 0 && (
                  <button
                    type="button"
                    disabled={exportingPoster}
                    onClick={async () => {
                      setExportingPoster(true);
                      try { await exportNominationPoster(data, entries); }
                      finally { setExportingPoster(false); }
                    }}
                    className="border-2 border-white bg-[#18181D] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-white hover:text-black disabled:opacity-40 sm:px-4 sm:py-2.5"
                  >
                    {exportingPoster ? "生成海报中…" : "生成年度海报"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || autoSaving || !canEdit}
                  onClick={() => void save("submit")}
                  className="street-btn-acid street-clip-sm px-5 py-2 text-xs font-black disabled:opacity-40 sm:px-6 sm:py-2.5 sm:text-sm"
                >
                  {busy ? "提交中…" : data.mine.submittedAt ? "更新已提交提名" : "锁定并提交提名"}
                </button>
              </div>
            </div>

            {/* Category Jump Bar */}
            <div className="mt-3 flex gap-2 overflow-x-auto pb-0.5">
              {categories.filter((c) => c !== "玩家自创").map((cat) => {
                const first = officialAwards.find((a) => a.category === cat);
                const theme = getCategoryTheme(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => first && jumpToAward(first.id, true)}
                    className="shrink-0 border border-[#2A2A32] bg-[#18181D] px-3 py-1 text-xs font-bold text-white transition-colors hover:border-[#D4FF00] hover:text-[#D4FF00]"
                    style={{ borderLeftWidth: 3, borderLeftColor: theme.accent }}
                  >
                    {cat}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById("custom-awards-hub");
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="shrink-0 border border-[#F472B6]/60 bg-[#18181D] px-3 py-1 text-xs font-extrabold text-[#F472B6] transition-colors hover:bg-[#F472B6] hover:text-black"
                style={{ borderLeftWidth: 3, borderLeftColor: "#F472B6" }}
              >
                + 玩家自创{customAwards.length > 0 ? ` (${customAwards.length})` : ""}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Alerts */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
        {error && <p role="alert" className="mb-3 border-2 border-[#FF2A54] bg-[#18181D] p-3.5 text-sm font-bold text-[#FF2A54]">{error}</p>}
        {notice && <p role="status" className="mb-3 border-2 border-[#D4FF00] bg-[#18181D] p-3.5 text-sm font-bold text-[#D4FF00]">{notice}</p>}
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-2 sm:px-6">
        {tab === "mine" && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_230px]">
            <div className="min-w-0 space-y-6">
              {/* Group 1: Core Awards */}
              <section className="space-y-4">
                <div className="flex items-center gap-3">
                  <span className="street-skew bg-[#D4FF00] px-3 py-1 text-xs font-black text-black">
                    <span className="street-unskew street-num">CORE 01–0{coreAwards.length}</span>
                  </span>
                  <h2 className="text-base font-black text-white">核心必选 · 填完这几项就能提交</h2>
                </div>
                {coreAwards.map((award) => renderAwardBand(award, data.awards.findIndex((x) => x.id === award.id)))}
              </section>

              {/* Hazard Divider */}
              {extraAwards.length > 0 && (
                <>
                  <div className="street-hazard h-3 w-full" aria-hidden="true" />
                  <section className="space-y-4">
                    <div className="flex items-center gap-3">
                      <span className="street-skew bg-[#FF2A54] px-3 py-1 text-xs font-black text-white">
                        <span className="street-unskew street-num">EXTRA AWARDS</span>
                      </span>
                      <h2 className="text-base font-black text-white">进阶与趣味奖项 · 按兴趣选填</h2>
                    </div>
                    {extraAwards.map((award) => renderAwardBand(award, data.awards.findIndex((x) => x.id === award.id)))}
                  </section>
                </>
              )}

              {/* Custom Awards Hub (Self-create + Reuse Community Custom Awards) */}
              <div className="street-hazard h-3 w-full" aria-hidden="true" />
              <section id="custom-awards-hub" className="scroll-mt-36 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="street-skew bg-[#F472B6] px-3 py-1 text-xs font-black text-black">
                      <span className="street-unskew street-num">CUSTOM AWARDS</span>
                    </span>
                    <div>
                      <h2 className="text-base font-black text-white">玩家自创奖项 · 自由整活与跟投</h2>
                      <p className="text-xs text-[#9CA3AF]">
                        创建自己的「年度 XXX」或一键复用群友自创奖项，填写后自动排进你的年度海报，高人气奖项将被后台统计采纳。
                      </p>
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setShowCustomForm((v) => !v)}
                      className="street-btn-acid street-clip-sm px-4 py-2 text-xs font-black"
                    >
                      {showCustomForm ? "收起创建表单" : "+ 自创一个年度奖项"}
                    </button>
                  )}
                </div>

                {/* Create Custom Award Form */}
                {showCustomForm && canEdit && (
                  <div className="space-y-3 border-2 border-[#F472B6] bg-[#18181D] p-5 shadow-[4px_4px_0_#F472B6]">
                    <p className="street-num text-xs font-black text-[#F472B6]">CREATE CUSTOM AWARD · 不限数量</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        maxLength={40}
                        className="min-h-10 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00]"
                        placeholder="奖项名称（例：年度最佳败犬 / 年度最强颜艺）"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                      />
                      <input
                        maxLength={120}
                        className="min-h-10 w-full rounded-sm border-2 border-[#2A2A32] bg-[#0E0E11] px-3 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#D4FF00]"
                        placeholder="一句话说明（选填）"
                        value={customNote}
                        onChange={(e) => setCustomNote(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-[#9CA3AF]">候选类型：</span>
                      {([
                        ["subject", "动画作品"],
                        ["character", "角色"],
                        ["person", "制作 / 声优"],
                        ["free", "自由整活 / 名场面"]
                      ] as const).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setCustomKind(val)}
                          className={`border-2 px-3 py-1.5 font-extrabold transition-colors ${
                            customKind === val
                              ? "border-[#D4FF00] bg-[#D4FF00] text-black"
                              : "border-[#2A2A32] bg-[#0E0E11] text-[#9CA3AF] hover:text-white"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowCustomForm(false)}
                        className="border border-[#2A2A32] bg-[#0E0E11] px-4 py-2 text-xs font-bold text-[#9CA3AF] hover:text-white"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={creatingCustom || customTitle.trim().length < 2}
                        onClick={() => void handleCreateCustomAward()}
                        className="street-btn-acid px-5 py-2 text-xs font-black disabled:opacity-40"
                      >
                        {creatingCustom ? "创建中…" : "确认创建并加入我的提名"}
                      </button>
                    </div>
                  </div>
                )}

                {/* User's Joined / Created Custom Awards */}
                {myCustomAwards.length > 0 && (
                  <div className="space-y-4">
                    <p className="street-num text-xs font-bold text-[#D4FF00]">
                      MY CUSTOM AWARDS · 已加入我的提名册（{myCustomAwards.length} 项{customNominatedCount > 0 ? `，已填 ${customNominatedCount} 项` : ""}）
                    </p>
                    {myCustomAwards.map((award) => renderAwardBand(award, data.awards.findIndex((x) => x.id === award.id)))}
                  </div>
                )}

                {/* Community Custom Awards Pool (One-Click Follow / Reuse) */}
                <div className="border-2 border-[#2A2A32] bg-[#18181D] p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-black text-white">
                      群友自创奖项池 · 点击一键跟投（{poolCustomAwards.length}）
                    </p>
                    <span className="text-xs text-[#9CA3AF]">按参与人数排序，加入后自动同步进你的个人海报</span>
                  </div>
                  {poolCustomAwards.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {poolCustomAwards.map((award) => {
                        const count = customCounts[award.id] ?? 0;
                        return (
                          <div
                            key={award.id}
                            className="flex items-start justify-between gap-3 border-2 border-[#2A2A32] bg-[#0E0E11] p-3.5 transition-colors hover:border-[#F472B6]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="street-num bg-[#F472B6]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#F472B6]">
                                  {count > 0 ? `${count} 人跟投` : "新发起"}
                                </span>
                                {award.createdBy && (
                                  <span className="text-[11px] text-[#6B7280]">by {award.createdBy}</span>
                                )}
                              </div>
                              <p className="mt-1.5 text-sm font-black text-white">{award.title}</p>
                              {award.note && <p className="mt-0.5 line-clamp-2 text-xs text-[#9CA3AF]">{award.note}</p>}
                            </div>
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => {
                                setJoinedCustomIds((old) => (old.includes(award.id) ? old : [...old, award.id]));
                                setExpandedId(award.id);
                              }}
                              className="shrink-0 border-2 border-[#D4FF00] bg-[#18181D] px-3 py-1.5 text-xs font-extrabold text-[#D4FF00] hover:bg-[#D4FF00] hover:text-black disabled:opacity-40"
                            >
                              + 跟投
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="py-4 text-center text-xs text-[#9CA3AF]">
                      {customAwards.length > 0
                        ? "当前所有群友自创奖项都已加入你的提名册，也可以点右上角继续发起新奖项！"
                        : "还没有群友发起自创奖项，点右上角「+ 自创一个年度奖项」当第一个整活先锋！"}
                    </p>
                  )}
                </div>
              </section>
            </div>

            {/* Right Sticky Quick-Jump Index */}
            <aside className="sticky top-32 hidden max-h-[calc(100dvh-9rem)] overflow-y-auto border-2 border-[#2A2A32] bg-[#18181D] p-3.5 lg:block">
              <p className="street-num border-b border-[#2A2A32] pb-2 text-xs font-bold tracking-wider text-[#D4FF00]">
                QUICK JUMP
              </p>
              <nav aria-label="奖项目录" className="mt-2 space-y-1">
                {[...officialAwards, ...myCustomAwards].map((a, idx) => {
                  const e = entries.find((item) => item.awardId === a.id);
                  const filled = Boolean(e?.candidates.some((c) => c.title.trim()));
                  const skipped = Boolean(e?.skipped);
                  const active = expandedId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => jumpToAward(a.id, true)}
                      className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs font-bold transition-colors ${
                        active ? "bg-[#D4FF00] text-black" : "text-[#9CA3AF] hover:bg-[#2A2A32] hover:text-white"
                      }`}
                    >
                      <span className="truncate">
                        <span className="street-num mr-1.5 opacity-60">
                          {a.custom ? "★" : String(idx + 1).padStart(2, "0")}
                        </span>
                        {a.title.replace(/^年度/, "")}
                      </span>
                      <span
                        className="h-2 w-2 shrink-0"
                        style={{
                          backgroundColor: filled ? (active ? "#000000" : "#D4FF00") : skipped ? "#6B7280" : "transparent",
                          border: filled || skipped ? "none" : "1px solid currentColor"
                        }}
                      />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById("custom-awards-hub");
                    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="mt-2 flex w-full items-center justify-between border-t border-[#2A2A32] px-2.5 pt-2.5 text-left text-xs font-extrabold text-[#F472B6] hover:text-white"
                >
                  <span>+ 玩家自创奖项池</span>
                  <span className="street-num">{customAwards.length}</span>
                </button>
              </nav>
            </aside>
          </div>
        )}

        {/* Published Shortlist Tab */}
        {tab === "published" && (
          <section className="space-y-4">
            {!data.published.length ? (
              <div className="border-2 border-dashed border-[#2A2A32] bg-[#18181D] p-10 text-center">
                <h2 className="text-lg font-black text-white">正式入围名单尚未公布</h2>
                <p className="mt-2 text-sm text-[#9CA3AF]">待征集截止并由组织者确认后，将在此公开发布。</p>
              </div>
            ) : (
              data.awards.map((award, idx) => {
                const list = data.published.find((p) => p.awardId === award.id)?.candidates ?? [];
                const theme = getCategoryTheme(award.category);
                return (
                  <article
                    key={award.id}
                    className="border-2 border-[#2A2A32] bg-[#18181D] p-5"
                    style={{ borderLeftWidth: 5, borderLeftColor: theme.accent }}
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <span className="street-num text-[#9CA3AF]">{String(idx + 1).padStart(2, "0")}</span>
                      <span className="font-bold" style={{ color: theme.accent }}>{award.category}</span>
                    </div>
                    <h2 className="mt-1 text-xl font-black text-white">{award.title}</h2>
                    {list.length ? (
                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                        {list.map((c) => (
                          <div key={c.key} className="overflow-hidden border-2 border-[#2A2A32] bg-[#0E0E11]">
                            <div className="aspect-[2/3] w-full">
                              <AnimeCover src={c.coverUrl} title={c.title} size="md" className="h-full w-full rounded-none border-0" />
                            </div>
                            <div className="p-2.5">
                              <p className="line-clamp-2 text-xs font-bold text-white">{c.title}</p>
                              {c.workTitle && <p className="mt-0.5 truncate text-[11px] text-[#9CA3AF]">{c.workTitle}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-[#6B7280]">本项暂未设入围</p>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* Organizer Tab (Hidden from normal users, entered via right menu) */}
        {tab === "organizer" && data.organizer && (
          <section className="grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
            <aside className="border-2 border-[#2A2A32] bg-[#18181D] p-4">
              <p className="street-num mb-2.5 text-xs font-bold text-[#D4FF00]">ORGANIZER · 整理入围</p>
              <div className="max-h-[60dvh] space-y-1 overflow-y-auto">
                {data.awards.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => { setOrganizerAwardId(a.id); setCandidatePage(1); }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold ${
                      orgAward.id === a.id ? "bg-[#D4FF00] text-black" : "text-[#9CA3AF] hover:bg-[#2A2A32] hover:text-white"
                    }`}
                  >
                    <span className="truncate">{a.title.replace(/^年度/, "")}</span>
                    <span className="street-num shrink-0">{shortlist[a.id]?.length ?? 0}</span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="space-y-4 border-2 border-[#2A2A32] bg-[#18181D] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2A32] pb-3">
                <div>
                  <p className="text-xs text-[#9CA3AF]">{orgAward.category}</p>
                  <h2 className="text-xl font-black text-white">{orgAward.title}</h2>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" onClick={() => exportSummary(false)} className="border border-[#2A2A32] bg-[#0E0E11] px-3 py-1.5 font-bold text-white hover:border-[#D4FF00]">
                    候选汇总 CSV
                  </button>
                  <button type="button" onClick={() => exportSummary(true)} className="border border-[#2A2A32] bg-[#0E0E11] px-3 py-1.5 font-bold text-white hover:border-[#D4FF00]">
                    提名明细 CSV
                  </button>
                  {data.status === "OPEN" && (
                    <button type="button" disabled={busy} onClick={() => void organize("freeze")} className="street-btn-acid px-3.5 py-1.5 font-extrabold">
                      结束征集，整理入围
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-[#9CA3AF]">
                本项 {orgSummary?.participantCount ?? 0} 人提名，{orgSummary?.skippedCount ?? 0} 人跳过。每项最多勾选 12 位入围。
              </p>

              <div className="space-y-2.5">
                {orgSummary?.candidates.slice((candidatePage - 1) * 8, candidatePage * 8).map((candidate) => (
                  <div key={candidate.key} className="border-2 border-[#2A2A32] bg-[#0E0E11] p-3.5">
                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[#D4FF00]"
                        disabled={busy || data.status !== "FROZEN"}
                        checked={shortlist[orgAward.id]?.includes(candidate.key) ?? false}
                        onChange={(e) => {
                          const current = shortlist[orgAward.id] ?? [];
                          if (e.target.checked && current.length >= 12) {
                            setError("每项最多入围 12 位候选");
                            return;
                          }
                          setShortlist((old) => ({
                            ...old,
                            [orgAward.id]: e.target.checked ? [...current, candidate.key] : current.filter((k) => k !== candidate.key)
                          }));
                          setShortlistDirty(true);
                        }}
                      />
                      <AnimeCover src={candidate.coverUrl} title={candidate.title} size="sm" className="h-12 w-9 shrink-0 rounded-none" />
                      <span className="min-w-0 flex-1">
                        <strong className="text-white">{candidate.title}</strong>
                        {candidate.workTitle && <span className="ml-2 text-xs text-[#9CA3AF]">{candidate.workTitle}</span>}
                      </span>
                      <span className="street-num shrink-0 text-sm font-black text-[#D4FF00]">{candidate.count} VOTES</span>
                    </label>
                    <details className="mt-2 text-xs text-[#9CA3AF]">
                      <summary className="cursor-pointer py-1">查看提名理由与素材</summary>
                      <div className="mt-2 space-y-1.5">
                        {candidate.supporters.map((s, i) => (
                          <div key={i} className="bg-[#18181D] p-2.5">
                            <p className="font-bold text-white">{s.name}</p>
                            <p className="mt-1 whitespace-pre-wrap text-[#9CA3AF]">{s.reason || "未填写理由"}</p>
                            {s.mediaUrl && (
                              <a className="mt-1 inline-block text-[#D4FF00] underline" target="_blank" rel="noopener noreferrer" href={s.mediaUrl}>
                                打开素材链接 ↗
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                ))}
                {!orgSummary?.candidates.length && (
                  <p className="py-8 text-center text-sm text-[#6B7280]">本项暂无正式提交的提名。</p>
                )}
              </div>

              {(orgSummary?.candidates.length ?? 0) > 8 && (
                <div className="flex items-center justify-between text-xs">
                  <button type="button" disabled={candidatePage === 1} onClick={() => setCandidatePage((p) => p - 1)} className="border border-[#2A2A32] px-3 py-1.5 disabled:opacity-40">
                    上一页
                  </button>
                  <span className="street-num text-[#9CA3AF]">
                    {candidatePage} / {Math.ceil((orgSummary?.candidates.length ?? 0) / 8)}
                  </span>
                  <button
                    type="button"
                    disabled={candidatePage * 8 >= (orgSummary?.candidates.length ?? 0)}
                    onClick={() => setCandidatePage((p) => p + 1)}
                    className="border border-[#2A2A32] px-3 py-1.5 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}

              {data.status === "FROZEN" && (
                <div className="space-y-3 border-t border-[#2A2A32] pt-4">
                  <div className="flex flex-wrap gap-2 text-sm">
                    <button type="button" disabled={busy} onClick={() => void organize("save")} className="border-2 border-white px-4 py-2 font-bold text-white">
                      保存入围草案
                    </button>
                    <button type="button" disabled={busy} onClick={() => void organize("publish")} className="street-btn-magenta px-5 py-2 font-extrabold">
                      公布本届入围名单
                    </button>
                  </div>
                  <details className="text-xs text-[#9CA3AF]">
                    <summary className="cursor-pointer py-1">合并重复候选</summary>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <select className="border-2 border-[#2A2A32] bg-[#0E0E11] p-2 text-white" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)}>
                        <option value="">来源候选</option>
                        {orgSummary?.candidates.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                      <select className="border-2 border-[#2A2A32] bg-[#0E0E11] p-2 text-white" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)}>
                        <option value="">合并到</option>
                        {orgSummary?.candidates.filter((c) => c.key !== mergeFrom).map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                    </div>
                    <button type="button" disabled={busy || !mergeFrom || !mergeTo || shortlistDirty} onClick={() => void merge()} className="street-btn-acid mt-2 px-4 py-1.5 text-xs font-extrabold disabled:opacity-40">
                      确认合并
                    </button>
                  </details>
                </div>
              )}

              <details className="border-t border-[#2A2A32] pt-3 text-xs text-[#9CA3AF]">
                <summary className="cursor-pointer py-1">成员管理与删除活动</summary>
                <div className="mt-3 space-y-4">
                  <AwardMembers id={data.id} />
                  <div className="border-2 border-[#FF2A54] bg-[#0E0E11] p-3.5">
                    <p className="font-bold text-[#FF2A54]">永久删除活动</p>
                    <input
                      className="mt-2 w-full border-2 border-[#2A2A32] bg-[#18181D] px-3 py-2 text-xs text-white"
                      placeholder={`输入「${data.title}」确认删除`}
                      value={deleteTitle}
                      onChange={(e) => setDeleteTitle(e.target.value)}
                    />
                    <button type="button" disabled={busy || deleteTitle !== data.title} onClick={() => void removeCeremony()} className="mt-2 bg-[#FF2A54] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40">
                      确认永久删除
                    </button>
                  </div>
                </div>
              </details>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}


