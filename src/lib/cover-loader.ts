import { isAniMatchCosCoverUrl } from "./image-proxy";

/** Browser-only delivery scheduler. Local image requests leave HTTP slots for APIs. */
type Lane = "local" | "remote";
type Task = { source: string; lane: Lane; priority: number; start: () => void };
type Options = { signal: AbortSignal; priority?: number; timeoutMs?: number };
const abortError = () => new DOMException("Aborted", "AbortError");

// Image events do not expose HTTP status. Require failures on three different
// objects in a short window, scoped to one COS bucket and this page only.
const hosts = new Map<string, { failed: Set<string>; until: number }>();
class HostCoolingDown extends Error {}

function cosHost(source: string) {
  if (!source.startsWith("https://")) return;
  try {
    const url = new URL(source);
    if (isAniMatchCosCoverUrl(url)) return url.origin;
  } catch { /* Invalid URLs are handled by the normal image error path. */ }
}

function coolingDown(host: string) {
  const state = hosts.get(host);
  return !!state && state.failed.size >= 3 && state.until > Date.now();
}

function recordFailure(host: string, source: string) {
  const now = Date.now();
  const previous = hosts.get(host);
  const state = previous && previous.until > now
    ? previous : { failed: new Set<string>(), until: now + 10000 };
  if (state.failed.size >= 3) return;
  state.failed.add(source);
  if (state.failed.size === 3) state.until = now + 45000;
  boundedSet(hosts, host, state);
}

export class CoverRequestQueue {
  private active = { local: 0, remote: 0 };
  private waiting: Task[] = [];
  constructor(private createImage: () => HTMLImageElement = () => new Image(), private limits = { local: 2, remote: 4 }) {}
  load(source: string, { signal, priority = 0, timeoutMs = 6000, hasBackup = false }: Options & { hasBackup?: boolean }): Promise<string> {
    if (signal.aborted) return Promise.reject(abortError());
    const host = cosHost(source);
    const lane: Lane = source.startsWith("/") ? "local" : "remote";
    return new Promise((resolve, reject) => {
      let image: HTMLImageElement | undefined, timer: ReturnType<typeof setTimeout> | undefined, active = false, settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true; clearTimeout(timer); signal.removeEventListener("abort", abort);
        const index = this.waiting.indexOf(task); if (index >= 0) this.waiting.splice(index, 1);
        if (image) { image.onload = null; image.onerror = null; if (error) image.removeAttribute("src"); }
        if (active) {
          this.active[lane]--;
          if (host && !signal.aborted) {
            if (error) recordFailure(host, source);
            else hosts.delete(host);
          }
        }
        error ? reject(error) : resolve(source);
        this.pump();
      };
      const abort = () => finish(abortError());
      const task: Task = { source, lane, priority, start: () => {
        // Check at dispatch time too: most of the collage can already be queued.
        if (host && hasBackup && coolingDown(host)) {
          finish(new HostCoolingDown());
          return;
        }
        active = true; this.active[lane]++;
        try {
          image = this.createImage(); image.referrerPolicy = "no-referrer"; image.decoding = "async";
          image.setAttribute("fetchpriority", task.priority > 0 ? "low" : task.priority < 0 ? "high" : "auto");
          image.onload = () => finish(image!.naturalWidth > 0 ? undefined : new Error("Invalid image"));
          image.onerror = () => finish(new Error("Image unavailable"));
          timer = setTimeout(() => finish(new Error("Image timeout")), timeoutMs);
          image.src = source;
          if (image.complete && image.naturalWidth > 0) finish();
        } catch (e) { finish(e instanceof Error ? e : new Error("Image unavailable")); }
      } };
      if (this.waiting.length >= 256) { reject(new Error("Image queue full")); return; }
      signal.addEventListener("abort", abort, { once: true }); this.waiting.push(task); this.pump();
    });
  }
  promote(sources: readonly string[], priority: number) {
    for (const task of this.waiting) if (sources.includes(task.source)) task.priority = Math.min(task.priority, priority);
    this.pump();
  }
  private pump() {
    this.waiting.sort((a, b) => a.priority - b.priority);
    for (;;) {
      // Never let speculative work occupy every slot before a visible request.
      const index = this.waiting.findIndex(({ priority, lane }) => {
        const limit = this.limits[lane];
        return this.active[lane] < (priority > 0 ? Math.max(1, limit - 1) : limit);
      });
      if (index < 0) return;
      this.waiting.splice(index, 1)[0].start();
    }
  }
  stats() { return { active: { ...this.active }, queued: this.waiting.length }; }
}

const queue = new CoverRequestQueue();
const successful = new Map<string, { source: string; expires: number }>();
const failures = new Map<string, number>();
const flights = new Map<string, { promise: Promise<string>; controller: AbortController; users: number; priority: { value: number } }>();
const keyFor = (sources: readonly string[]) => JSON.stringify(sources);
function boundedSet<T>(map: Map<string, T>, key: string, value: T) {
  map.delete(key); while (map.size >= 256) map.delete(map.keys().next().value!); map.set(key, value);
}
export function rememberedCover(sources: readonly string[]) {
  const key = keyFor(sources), cached = successful.get(key);
  if (cached && cached.expires > Date.now()) return cached.source;
  successful.delete(key); return undefined;
}
export function forgetCoverSource(source: string) {
  for (const [key, value] of successful) if (value.source === source) successful.delete(key);
  boundedSet(failures, source, Date.now() + 10000);
}
export function retryCoverSources(sources: readonly string[]) {
  successful.delete(keyFor(sources));
  for (const source of sources) {
    failures.delete(source);
    const host = cosHost(source);
    if (host) hosts.delete(host);
  }
}
// Start a second request only if the first stalls. Definite failures advance
// immediately. A long list of alternative URLs never consumes the entire queue.
async function deliver(sources: readonly string[], signal: AbortSignal, priority: { value: number }) {
  const pending = [...new Set(sources)].filter(source => (failures.get(source) ?? 0) <= Date.now());
  if (!pending.length) throw new Error("Images temporarily unavailable");
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const deadline = setTimeout(abort, 12000);
  let hedge: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      let active = 0;
      let done = false;
      const stop = () => { done = true; reject(abortError()); };
      controller.signal.addEventListener("abort", stop, { once: true });
      if (signal.aborted) return stop();

      function start(index = 0) {
        if (done || !pending.length) return;
        const [source] = pending.splice(index, 1);
        active++;
        // A pair of stalled generated thumbnails can otherwise occupy both
        // local slots while their original files are waiting behind them.
        const localBackup = source.startsWith("/api/cover-thumbnail?") &&
          pending.length > 0 && pending.every(url => url.startsWith("/"));
        queue.load(source, {
          signal: controller.signal,
          priority: priority.value,
          hasBackup: pending.length > 0,
          timeoutMs: localBackup ? 2400 : 6000
        }).then(
          value => {
            if (done) return;
            done = true;
            resolve(value);
          },
          error => {
            if (done) return;
            active--;
            if (!(error instanceof HostCoolingDown)) boundedSet(failures, source, Date.now() + 10000);
            if (pending.length) start();
            else if (!active) reject(error);
          }
        );

        if (active === 1 && pending.length) {
          clearTimeout(hedge);
          hedge = setTimeout(() => {
            // A second proxy request cannot help if both local slots are busy.
            const alternate = pending.findIndex(url => url.startsWith("/") !== source.startsWith("/"));
            start(Math.max(0, alternate));
          }, source.startsWith("/api/cover-thumbnail?") ? 1400 : 500);
        }
      }
      start();
    });
  } finally {
    clearTimeout(hedge);
    clearTimeout(deadline);
    controller.abort();
    signal.removeEventListener("abort", abort);
  }
}
export async function loadCoverImage(sources: readonly string[], { signal, priority = 0 }: Options): Promise<string> {
  if (signal.aborted) throw abortError();
  const key = keyFor(sources), cached = rememberedCover(sources); if (cached) return cached;
  let flight = flights.get(key);
  if (!flight) {
    if (flights.size >= 256) throw new Error("Cover queue full");
    const controller = new AbortController();
    const sharedPriority = { value: priority };
    const promise = deliver(sources, controller.signal, sharedPriority);
    flight = { promise, controller, users: 0, priority: sharedPriority }; flights.set(key, flight);
    const current = flight;
    void promise.then((source) => {
      if (!controller.signal.aborted) boundedSet(successful, key, { source, expires: Date.now() + 10 * 60 * 1000 });
      if (flights.get(key) === current) flights.delete(key);
    }, () => { if (flights.get(key) === current) flights.delete(key); });
  }
  if (priority < flight.priority.value) { flight.priority.value = priority; queue.promote(sources, priority); }
  const current = flight; current.users++;
  try {
    return await new Promise<string>((resolve, reject) => {
      const abort = () => reject(abortError()); signal.addEventListener("abort", abort, { once: true });
      current.promise.then((source) => { signal.removeEventListener("abort", abort); resolve(source); }, (error) => { signal.removeEventListener("abort", abort); reject(error); });
    });
  } finally { if (--current.users === 0) { current.controller.abort(); if (flights.get(key) === current) flights.delete(key); } }
}
export function coverLoaderStats() { return { ...queue.stats(), inFlight: flights.size, remembered: successful.size }; }
