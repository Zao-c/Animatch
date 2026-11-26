"use client";

import { useEffect, useRef } from "react";

type Poster = { coverUrl: string };

const POSTER_WIDTH = 112;
const POSTER_HEIGHT = 176;
const GAP = 12;
const STEP = POSTER_WIDTH + GAP;
const ANGLE = -Math.PI / 30;
const FRAME_INTERVAL = 1000 / 60;
const ROW_DURATIONS = [52000, 58000, 52000];

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number) {
  if (!image.complete || !image.naturalWidth) {
    ctx.fillStyle = "#18181d";
    ctx.fillRect(x, y, POSTER_WIDTH, POSTER_HEIGHT);
    return;
  }

  const scale = Math.max(POSTER_WIDTH / image.naturalWidth, POSTER_HEIGHT / image.naturalHeight);
  const sourceWidth = POSTER_WIDTH / scale;
  const sourceHeight = POSTER_HEIGHT / scale;
  ctx.drawImage(
    image,
    (image.naturalWidth - sourceWidth) / 2,
    (image.naturalHeight - sourceHeight) / 2,
    sourceWidth,
    sourceHeight,
    x,
    y,
    POSTER_WIDTH,
    POSTER_HEIGHT
  );
}

export function DesktopPosterWall({ rows }: { rows: readonly (readonly Poster[])[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const canvas = element;

    const desktop = window.matchMedia("(min-width: 640px)");
    const images = new Map<string, HTMLImageElement>();
    let frameId = 0;
    let visible = false;
    let contextLost = false;
    let previousFrame: number | undefined;
    let elapsed = 0;
    let width = 0;
    let height = 0;

    function syncAnimation() {
      if (desktop.matches && visible && !document.hidden && !contextLost) {
        if (!frameId) frameId = requestAnimationFrame(render);
        return;
      }
      cancelAnimationFrame(frameId);
      frameId = 0;
      previousFrame = undefined;
    }

    function render(now: number) {
      frameId = requestAnimationFrame(render);
      const delta = previousFrame === undefined ? 0 : now - previousFrame;
      if (previousFrame !== undefined && delta < FRAME_INTERVAL - 1) return;
      elapsed += Math.min(delta, 100);
      previousFrame = now;
      if (!width || !height) return;

      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) {
        cancelAnimationFrame(frameId);
        frameId = 0;
        return;
      }

      if (!images.size) {
        for (const poster of rows.flat()) {
          if (images.has(poster.coverUrl)) continue;
          const image = new Image();
          image.referrerPolicy = "no-referrer";
          image.decoding = "async";
          image.src = poster.coverUrl;
          images.set(poster.coverUrl, image);
        }
      }
      if (canvas.style.visibility === "hidden" && !Array.from(images.values()).some(image => image.naturalWidth)) {
        return;
      }

      // Bound the backing store even when the window spans a high-DPI ultrawide display.
      const scale = Math.min(window.devicePixelRatio, 1.5, 4096 / Math.max(width, height));
      const bitmapWidth = Math.round(width * scale);
      const bitmapHeight = Math.round(height * scale);
      if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
      if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;

      ctx.setTransform(bitmapWidth / width, 0, 0, bitmapHeight / height, 0, 0);
      ctx.fillStyle = "#0e0e11";
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      ctx.rotate(ANGLE);

      const halfVisibleWidth = (width * Math.cos(ANGLE) + height * Math.abs(Math.sin(ANGLE))) / 2;
      const top = -(rows.length * (POSTER_HEIGHT + GAP) - GAP) / 2;
      rows.forEach((row, rowIndex) => {
        const period = row.length * STEP;
        const offset = (elapsed % ROW_DURATIONS[rowIndex]) / ROW_DURATIONS[rowIndex] * period;
        const origin = -width / 2 - POSTER_WIDTH + (rowIndex === 1 ? offset : -offset);
        const first = Math.floor((-halfVisibleWidth - origin) / STEP);
        const last = Math.ceil((halfVisibleWidth - origin) / STEP);
        const y = top + rowIndex * (POSTER_HEIGHT + GAP);

        for (let slot = first; slot < last; slot++) {
          const index = ((slot % row.length) + row.length) % row.length;
          drawCover(ctx, images.get(row[index].coverUrl)!, origin + slot * STEP, y);
        }
      });
      canvas.style.visibility = "visible";
    }

    function onContextLost() {
      contextLost = true;
      canvas.style.visibility = "hidden";
      syncAnimation();
    }

    function onContextRestored() {
      contextLost = false;
      syncAnimation();
    }

    const resize = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
    });
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncAnimation();
    });
    resize.observe(canvas);
    intersection.observe(canvas);
    desktop.addEventListener("change", syncAnimation);
    document.addEventListener("visibilitychange", syncAnimation);
    canvas.addEventListener("contextlost", onContextLost);
    canvas.addEventListener("contextrestored", onContextRestored);

    return () => {
      cancelAnimationFrame(frameId);
      resize.disconnect();
      intersection.disconnect();
      desktop.removeEventListener("change", syncAnimation);
      document.removeEventListener("visibilitychange", syncAnimation);
      canvas.removeEventListener("contextlost", onContextLost);
      canvas.removeEventListener("contextrestored", onContextRestored);
    };
  }, [rows]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 hidden h-full w-full sm:block"
      style={{ visibility: "hidden" }}
    />
  );
}
