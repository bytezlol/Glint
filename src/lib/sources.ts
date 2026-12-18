import { useEffect, useState } from "react";
import type { Track } from "./types";

export const sourcesAvailable = () => !!window.glint?.sources;

export const isStreamed = (t: Pick<Track, "kind">) => t.kind === "youtube" || t.kind === "soundcloud";

export const streamQuery = (t: Track) => new URLSearchParams({
  title: t.title,
  artist: t.artists?.[0]?.name || t.artist,
  duration: String(t.duration),
}).toString();

export function toTrack(r: RemoteTrack): Track {
  return {
    id: r.id,
    kind: r.source,
    title: r.title,
    artist: r.artist,
    album: r.album ?? "",
    albumArtist: r.artist,
    duration: r.duration,
    trackNo: null,
    year: null,
    genre: null,
    cover: r.cover,
    src: `glint-media://stream/${encodeURIComponent(r.id)}`,
    addedAt: Date.now(),
    artistId: r.artistId ?? undefined,
    artists: r.artists,
    albumId: r.albumId ?? undefined,
    explicit: r.explicit || undefined,
    musicVideo: r.musicVideo || undefined,
  };
}

function bridge() {
  const s = window.glint?.sources;
  if (!s) throw new Error("Streaming needs the Glint desktop app.");
  return s;
}

let hoverTimer: number | undefined;

export const sources = {
  search: (q: string, source: StreamSource | "all" = "all") => bridge().search(q, source),
  page: (id: string) => bridge().page(id),
  radio: async (id: string) => (await bridge().radio(id)).map(toTrack),
  prefetch: (t: Track) => window.glint?.sources?.prefetch(t.id, streamQuery(t)),

  warm: (t: Track) => window.glint?.sources?.warm(t.id, streamQuery(t)),
  hover: (t: Track) => {
    clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => sources.warm(t), 250);
  },
};

export const sourceLabel = (s: string) =>
  s === "youtube" ? "YouTube Music" : s === "soundcloud" ? "SoundCloud" : s === "audius" ? "Audius" : s === "local" ? "On this computer" : s;

const cache = new Map<string, Promise<unknown>>();

export function warm<T>(key: string, fn: () => Promise<T>) {
  if (cache.has(key) || !sourcesAvailable()) return;
  const p = fn();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  setTimeout(() => cache.delete(key), 10 * 60_000);
}

let warmed = false;
export function warmSearch() {
  if (warmed || !sourcesAvailable()) return;
  warmed = true;
  void bridge()
    .search("music", "youtube")
    .catch(() => (warmed = false));
}

export function useSlowLoading(loading: boolean, ms = 450) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return setSlow(false);
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [loading, ms]);
  return slow;
}

const DISK = "glint-q:";
const KEEP = /^(home|page|mix|tracks|genre|radio|new):/;

function fromDisk<T>(key: string | null): T | null {
  if (!key || !KEEP.test(key)) return null;
  try {
    return JSON.parse(localStorage.getItem(DISK + key) ?? "null");
  } catch {
    return null;
  }
}

function toDisk(key: string, data: unknown) {
  if (!KEEP.test(key) || data == null) return;
  try {
    const index = (JSON.parse(localStorage.getItem(DISK) ?? "[]") as string[]).filter((k) => k !== key);
    index.unshift(key);
    for (const old of index.splice(40)) localStorage.removeItem(DISK + old);
    localStorage.setItem(DISK, JSON.stringify(index));
    localStorage.setItem(DISK + key, JSON.stringify(data));
  } catch {
    localStorage.removeItem(DISK + key);
  }
}

export function useQuery<T>(key: string | null, fn: () => Promise<T>, cacheMs = 10 * 60_000) {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string | null }>(() => ({ key, data: fromDisk<T>(key), error: null }));
  useEffect(() => {
    if (!key) return setState({ key: null, data: null, error: null });
    let alive = true;
    setState((s) => (s.key === key ? s : { key, data: fromDisk<T>(key), error: null }));
    let p = cacheMs ? cache.get(key) as Promise<T> | undefined : undefined;
    if (!p) {
      p = fn();
      if (cacheMs) {
        cache.set(key, p);
        p.then(
          (data) => toDisk(key, data),
          () => {},
        );
        p.catch(() => cache.delete(key));
        setTimeout(() => cache.delete(key), cacheMs);
      }
    }
    p.then(
      (data) => alive && setState({ key, data, error: null }),
      (e) =>
        alive &&
        setState((s) =>
          s.key === key && s.data
            ? s
            : {
                key,
                data: null,
                error: e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Something went wrong",
              },
        ),
    );
    return () => {
      alive = false;
    };
  }, [key, cacheMs]);
  const mine = state.key === key;
  return { data: mine ? state.data : null, error: mine ? state.error : null, loading: !!key && (!mine || (!state.data && !state.error)) };
}

export function hiRes(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/googleusercontent\.com|ggpht\.com/.test(url)) return url.replace(/=w\d+-h\d+[^&]*$/, "=w1200-h1200-l90-rj").replace(/=s\d+[^&]*$/, "=s1200");
  if (/sndcdn\.com/.test(url)) return url.replace(/-(large|t\d+x\d+|crop)\./, "-t500x500.");
  return url;
}
