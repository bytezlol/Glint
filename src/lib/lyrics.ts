import { useEffect, useState } from "react";
import type { Track } from "./types";
import { useSettings } from "./settings";
import { alignToVideo } from "./align";
import { API } from "./account";

export interface Line {
  time: number;
  text: string;
}

export type Lyrics =
  | { synced: true; lines: Line[]; estimated?: boolean; source?: string; shift?: number; aligned?: boolean }
  | { synced: false; text: string; source?: string }
  | null;

export function parseLrc(lrc: string): Line[] {
  const out: Line[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw
      .replace(/\[[^\]]*\]/g, "")
      .replace(/<[^>]*>/g, "")
      .trim();
    for (const s of stamps) out.push({ time: Number(s[1]) * 60 + Number(s[2]), text });
  }
  return out.sort((a, b) => a.time - b.time);
}

const memo = new Map<string, Lyrics>();

const DISK = "lyricscache:";
function fromDisk(id: string): Lyrics | undefined {
  try {
    const raw = localStorage.getItem(DISK + id);
    return raw ? (JSON.parse(raw) as Lyrics) : undefined;
  } catch {
    return undefined;
  }
}
function toDisk(id: string, l: Lyrics) {
  try {
    localStorage.setItem(DISK + id, JSON.stringify(l));
    const keys = JSON.parse(localStorage.getItem("lyricscache") ?? "[]") as string[];
    const next = [id, ...keys.filter((k) => k !== id)];
    for (const old of next.slice(400)) localStorage.removeItem(DISK + old);
    localStorage.setItem("lyricscache", JSON.stringify(next.slice(0, 400)));
  } catch {}
}
export function forgetLyricsCache() {
  const keys = JSON.parse(localStorage.getItem("lyricscache") ?? "[]") as string[];
  for (const k of keys) localStorage.removeItem(DISK + k);
  localStorage.removeItem("lyricscache");
  memo.clear();
}

export function lookupName(t: Pick<Track, "title" | "artist" | "kind">) {
  let title = t.title;
  let artist = t.artist.split(/\s*(?:,|&|\bx\b|\bfeat\.?|\bft\.?)\s*/i)[0].trim();
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (dash && t.kind !== "local") {
    artist = dash[1].split(/\s*(?:,|&)\s*/)[0].trim();
    title = dash[2];
  }

  const altered = /slowed|sped|speed up|nightcore|reverb|8d|daycore/i.test(title);
  title =
    title
      .replace(/\s*[([][^)\]]*[)\]]/g, "")
      .replace(/\s+(feat|ft)\.?\s.*$/i, "")
      .replace(/\s*[|/].*$/, "")
      .trim() || t.title;
  return { title, artist, altered };
}

async function load(t: Track, online: boolean): Promise<Lyrics> {
  if (t.kind === "radio") return null;
  if (window.glint && t.path) {
    const lrc = await window.glint.localLyrics(t.id).catch(() => null);
    if (lrc) {
      const lines = parseLrc(lrc);
      if (lines.length) return { synced: true, lines };
    }
  }
  if (!online) return null;
  const custom: { synced: boolean; body: string } | null = await fetch(`${API}/lyrics/${encodeURIComponent(t.id)}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (custom?.synced) {
    const lines = parseLrc(custom.body);
    if (lines.length) return { synced: true, lines, source: "Glint", aligned: true };
  }
  if (custom?.body) return { synced: false, text: custom.body, source: "Glint" };
  const { title, artist, altered } = lookupName(t);
  type Found = { id?: number; syncedLyrics?: string | null; plainLyrics?: string | null; duration?: number };

  const skip = new Set(reported(t.id));
  const ok = (x: Found | null | undefined): x is Found => !!x && !skip.has(`lrclib:${x.id}`);

  const fit = (j: Found | null | undefined): Lyrics => {
    if (!j) return null;
    const source = j.id ? `lrclib:${j.id}` : "lrclib";
    if (j.syncedLyrics) {
      const lines = parseLrc(j.syncedLyrics);
      if (!lines.length) return null;
      const k = altered && j.duration && t.duration ? t.duration / j.duration : 1;
      if (k !== 1) return { synced: true, source, lines: lines.map((l) => ({ ...l, time: l.time * k })) };

      const extra = !altered && j.duration && t.duration ? t.duration - j.duration : 0;
      if (extra >= 2.5 && extra <= 120)
        return { synced: true, source, shift: Math.round(extra * 10) / 10, lines: lines.map((l) => ({ ...l, time: l.time + extra })) };
      return { synced: true, source, lines };
    }
    const spreadOut = j.plainLyrics ? spread(j.plainLyrics, t.duration) : null;
    return spreadOut ? { ...spreadOut, source } : null;
  };

  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (t.album && t.kind === "local") q.set("album_name", t.album);
  if (t.duration && !altered) q.set("duration", String(Math.round(t.duration)));
  const [exact, list] = await Promise.all([
    fetch(`https://lrclib.net/api/get?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<Found | null>,
    fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []) as Promise<Found[]>,
  ]);

  const all = [exact, ...list].filter(ok).filter((x) => x.syncedLyrics);

  const lengths = all
    .map((x) => x.duration ?? 0)
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  const songLength = lengths[Math.floor(lengths.length / 2)] ?? 0;
  const longerVersion = !altered && !!t.duration && !!songLength && t.duration - songLength >= 2.5 && t.duration - songLength <= 120;
  const near = (x: Found) => longerVersion || !t.duration || altered || !x.duration || Math.abs(x.duration - t.duration) < 6;
  const synced = all.filter(near).length ? all.filter(near) : all;
  if (longerVersion) for (const x of synced) x.duration = songLength;
  if (synced.length) {
    const start = (x: Found) => parseLrc(x.syncedLyrics!).find((l) => l.text)?.time ?? 0;
    const starts = synced.map(start).sort((a, b) => a - b);
    const median = starts[Math.floor(starts.length / 2)];
    const best = [...synced].sort((a, b) => Math.abs(start(a) - median) - Math.abs(start(b) - median))[0];

    return fit(ok(exact) && exact.syncedLyrics && Math.abs(start(exact) - median) < 1.5 ? exact : best);
  }
  if (ok(exact) && exact.plainLyrics) return fit(exact);
  const plain = list.filter(ok).find((x) => x.plainLyrics);
  if (plain) return fit(plain);

  if (skip.has("genius")) return null;
  const text = await window.glint?.geniusLyrics(title, artist).catch(() => null);
  const g = text ? spread(text, t.duration) : null;
  return g ? { ...g, source: "genius" } : null;
}

const REPORTS = "glint-lyrics-reports";
const OFFSETS = "glint-lyrics-offsets";
const readJson = <T>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? "") as T) ?? d;
  } catch {
    return d;
  }
};

export const reported = (trackId: string) => readJson<Record<string, string[]>>(REPORTS, {})[trackId] ?? [];

export type ReportReason = "wrong-song" | "wrong-words" | "out-of-sync";

export function reportLyrics(trackId: string, source: string | undefined, reason: ReportReason, detail: string) {
  const all = readJson<Record<string, string[]>>(REPORTS, {});
  if (reason !== "out-of-sync" && source) all[trackId] = [...new Set([...(all[trackId] ?? []), source])];
  localStorage.setItem(REPORTS, JSON.stringify(all));
  const log = readJson<{ trackId: string; source?: string; reason: ReportReason; detail: string; at: number }[]>("glint-lyrics-report-log", []);
  log.push({ trackId, source, reason, detail: detail.slice(0, 300), at: Date.now() });
  localStorage.setItem("glint-lyrics-report-log", JSON.stringify(log.slice(-200)));
  if (reason !== "out-of-sync") {
    memo.delete(trackId);
    localStorage.removeItem("lyricscache:" + trackId);
    window.dispatchEvent(new CustomEvent("glint-lyrics-reload", { detail: trackId }));
  }
}

export const lyricsOffset = (trackId: string) => readJson<Record<string, number>>(OFFSETS, {})[trackId] ?? 0;
export function setLyricsOffset(trackId: string, seconds: number) {
  const all = readJson<Record<string, number>>(OFFSETS, {});
  if (Math.abs(seconds) < 0.05) delete all[trackId];
  else all[trackId] = Math.round(seconds * 10) / 10;
  localStorage.setItem(OFFSETS, JSON.stringify(all));
  window.dispatchEvent(new CustomEvent("glint-lyrics-offset", { detail: trackId }));
}

function spread(text: string, duration: number): Lyrics {
  const raw = text.split("\n").map((l) => l.trim());
  const sung = raw.filter((l) => l && !/^\[.*\]$/.test(l));
  if (!duration || sung.length < 2) return { synced: false, text };
  const start = Math.min(12, duration * 0.08);
  const end = duration * 0.94;
  const weight = (l: string) => 1.2 + Math.min(l.length, 60) / 20;
  const total = sung.reduce((s, l) => s + weight(l), 0);
  const lines: Line[] = [];
  let at = start;
  for (const l of sung) {
    lines.push({ time: at, text: l });
    at += ((end - start) * weight(l)) / total;
  }
  return { synced: true, lines, estimated: true };
}

export function activeLyric(lines: Line[], time: number) {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].time <= time) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

export function useLyrics(t: Track | null, refineTiming = true) {
  const online = useSettings((s) => s.onlineLyrics);
  const [state, setState] = useState<{ id: string | null; lyrics: Lyrics; loading: boolean }>({ id: null, lyrics: null, loading: false });
  const id = t && t.kind !== "radio" ? t.id : null;

  const [reload, setReload] = useState(0);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<string>).detail === id && setReload((n) => n + 1);
    window.addEventListener("glint-lyrics-reload", on);
    return () => window.removeEventListener("glint-lyrics-reload", on);
  }, [id]);
  useEffect(() => {
    if (!t || !id) return setState({ id: null, lyrics: null, loading: false });
    let alive = true;

    const refine = (l: Lyrics) => {
      if (!refineTiming || !l?.synced || !l.shift || l.aligned !== undefined || t.kind !== "youtube" || !online) return;
      const shift = l.shift;
      const { title, artist } = lookupName(t);
      const song = l.lines.map((x) => ({ ...x, time: x.time - shift }));
      void alignToVideo(t.id, title, artist, t.duration - shift, song).then((placed) => {
        const first = song.findIndex((x) => x.text);
        const next: Lyrics = placed
          ? { ...l, lines: placed, aligned: true, shift: first >= 0 ? Math.max(0, placed[first].time - song[first].time) : shift }
          : { ...l, aligned: false };
        memo.set(id, next);
        toDisk(id, next);
        if (alive) setState({ id, lyrics: next, loading: false });
      });
    };
    if (memo.has(id)) {
      setState({ id, lyrics: memo.get(id)!, loading: false });
      refine(memo.get(id)!);
      return () => void (alive = false);
    }
    const saved = reload ? undefined : fromDisk(id);
    if (saved !== undefined && saved !== null) {
      memo.set(id, saved);
      setState({ id, lyrics: saved, loading: false });
      refine(saved);
      return () => void (alive = false);
    }
    setState({ id, lyrics: null, loading: true });
    load(t, online)
      .catch(() => null)
      .then((l) => {
        memo.set(id, l);
        if (l) toDisk(id, l);
        if (alive) setState({ id, lyrics: l, loading: false });
        refine(l);
      });
    return () => {
      alive = false;
    };
  }, [id, online, reload, refineTiming]);
  return state;
}
