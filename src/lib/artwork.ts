import { artwork, canPreload } from "./media";

const seen = new Set<string>();
const decoded = new Map<string, HTMLImageElement>();
const pending = new Set<string>();
const active = new Set<string>();
const maxPixels = 4 * 1024 * 1024;
let pixels = 0;
let scheduled = false;

export const artworkReady = (src: string) => seen.has(src) || decoded.has(src);
export const artworkDecoded = (src: string) => decoded.has(src);
export const saveData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

export function rememberArtwork(src: string) {
  pending.delete(src);
  seen.delete(src);
  seen.add(src);
  if (seen.size > 512) seen.delete(seen.values().next().value!);
}

export function whenIdle(run: () => void) {
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(run, { timeout: 500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 40);
  return () => window.clearTimeout(id);
}

async function prepare(src: string) {
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = "low";
  const timeout = window.setTimeout(() => image.removeAttribute("src"), 12000);
  try {
    image.src = artwork(src);
    await image.decode();
    rememberArtwork(src);
    const size = image.naturalWidth * image.naturalHeight;
    if (!size || size > maxPixels) return;
    while (decoded.size >= 64 || pixels + size > maxPixels) {
      const [old, entry] = decoded.entries().next().value!;
      decoded.delete(old);
      pixels -= entry.naturalWidth * entry.naturalHeight;
    }
    decoded.set(src, image);
    pixels += size;
  } catch {
    return;
  } finally {
    window.clearTimeout(timeout);
    active.delete(src);
    schedule();
  }
}

function schedule() {
  if (scheduled || !pending.size || active.size >= 2) return;
  if (document.hidden) {
    document.addEventListener("visibilitychange", schedule, { once: true });
    return;
  }
  if (navigator.onLine === false) {
    window.addEventListener("online", schedule, { once: true });
    return;
  }
  scheduled = true;
  whenIdle(() => {
    scheduled = false;
    if (saveData()) return pending.clear();
    if (document.hidden || navigator.onLine === false) return schedule();
    while (pending.size && active.size < 2) {
      const src = pending.values().next().value!;
      pending.delete(src);
      active.add(src);
      void prepare(src);
    }
  });
}

export function preloadArtwork(urls: (string | null | undefined)[], first = false) {
  if (typeof Image === "undefined" || saveData()) return;
  const rest = first ? [...pending] : [];
  if (first) pending.clear();
  for (const src of urls) {
    if (pending.size >= 128) break;
    if (typeof src === "string" && canPreload(src) && !artworkReady(src) && !active.has(src)) pending.add(src);
  }
  for (const src of rest) {
    if (pending.size >= 128) break;
    pending.add(src);
  }
  schedule();
}
