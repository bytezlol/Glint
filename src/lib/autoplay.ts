import { isBlocked } from "./blocked";
import { artistNames, wanted } from "./hidden";
import { useLibrary } from "./library";
import { trackIndex } from "./profileStats";
import { useSettings } from "./settings";
import { isStreamed, sources, toTrack } from "./sources";
import { useStats } from "./stats";
import { acceptsVersion, GENRES, leadArtist, recording, versionOf } from "./taste";
import type { Track } from "./types";

const artist = (t: Track) => leadArtist(t).toLowerCase();
const playable = (t: Track) => isStreamed(t) && wanted(t) && !isBlocked(t.id);

function listeningProfile() {
  const lib = useLibrary.getState();
  const byId = trackIndex(lib);
  const stats = useStats.getState().years[new Date().getFullYear()];
  const liked = new Set(lib.liked);
  const saved = new Set(lib.playlists.flatMap((p) => p.trackIds));
  const affinity = new Map<string, number>();
  for (const [id, t] of byId) {
    const plays = stats?.tracks[id]?.plays ?? Math.max(0, (lib.counts[id] ?? 0) - 1);
    const weight = (liked.has(id) ? 4 : 0) + (saved.has(id) ? 2 : 0) + Math.log2(1 + plays);
    if (!weight || isBlocked(id) || !wanted(t)) continue;
    for (const name of artistNames(t)) affinity.set(name, (affinity.get(name) ?? 0) + weight);
  }
  const recent = new Set<string>();
  for (const { id } of lib.history.slice(0, 30)) {
    const t = byId.get(id);
    if (t) recent.add(recording(t));
  }
  return { affinity, recent, liked, saved };
}

export function rankAutoplay(seed: Track, candidates: Track[], queue: Track[], continuation: Track[] = []) {
  const { taste } = useSettings.getState();
  const { affinity, recent, liked, saved } = listeningProfile();
  const favorites = new Set(taste.artists.map((a) => a.name.toLowerCase()));
  const styles = new Set(GENRES.filter((g) => taste.genres.includes(g.id)).flatMap((g) => g.artists.map((a) => a.toLowerCase())));
  const version = versionOf(seed);
  const ids = new Set(queue.map((t) => t.id));
  const recordings = new Set(queue.map(recording));
  const pool = new Map<string, { track: Track; relevance: number }>();
  for (const list of [candidates, continuation]) {
    const seen = new Set<string>();
    for (const [i, track] of list.entries()) {
      if (seen.has(track.id) || ids.has(track.id)) continue;
      seen.add(track.id);
      const relevance = (pool.get(track.id)?.relevance ?? 0) + 4 / (1 + i * 0.1);
      pool.set(track.id, { track, relevance });
    }
  }
  const ranked = [...pool.values()].flatMap(({ track: t, relevance }) => {
    const v = versionOf(t);
    const key = recording(t);
    if (!playable(t) || !acceptsVersion(v, version, taste) || recordings.has(key)) return [];
    const names = artistNames(t);
    const weight = Math.max(0, ...names.map((a) => affinity.get(a) ?? 0));
    const preference = Math.min(3, Math.log2(1 + weight)) + (names.some((a) => favorites.has(a)) ? 2 : 0);
    let score = relevance;
    if (taste.discovery === "new") score -= preference > 0 ? 2 : 0;
    else score += preference * (taste.discovery === "familiar" ? 1.5 : 0.8);
    if (names.some((a) => styles.has(a))) score += 1;
    if (v && (v === version || taste.versions.includes(v))) score += 1.5;
    if (taste.discovery !== "new" && (liked.has(t.id) || saved.has(t.id))) score += 0.8;
    if (recent.has(key)) score -= 10;
    return [{ t, key, artist: artist(t), score }];
  }).sort((a, b) => b.score - a.score);

  const picks: Track[] = [];
  const counts = new Map<string, number>();
  let last = artist(queue.at(-1) ?? seed);
  while (ranked.length && picks.length < 8) {
    const next = ranked.findIndex((r) => r.artist !== last && r.score >= ranked[0].score - 2);
    const [{ t, key, artist: name }] = ranked.splice(Math.max(0, next), 1);
    const count = counts.get(name) ?? 0;
    if (count >= 2 || recordings.has(key)) continue;
    recordings.add(key);
    counts.set(name, count + 1);
    picks.push({ ...t, recommended: true });
    last = name;
  }
  return picks;
}

export async function songRadio(queue: Track[], index: number) {
  const current = queue[index];
  let seed = current;
  for (let i = index - 1; seed.recommended && i >= 0; i--) {
    if (!queue[i].recommended && isStreamed(queue[i])) seed = queue[i];
  }
  const radio = (t: Track) => sources.radio(t.id).catch(() => []);
  const [related, continuation] = await Promise.all([radio(seed), seed === current ? [] : radio(current)]);
  const picks = rankAutoplay(seed, related, queue, continuation);
  const name = leadArtist(seed);
  if (picks.length || !name || (seed.kind !== "youtube" && seed.kind !== "soundcloud")) return picks;
  const byArtist = async (source: StreamSource) => {
    const results = await sources.search(name, source).catch(() => null);
    const songs = results?.tracks.map(toTrack).filter((t) => artistNames(t).includes(name.toLowerCase())) ?? [];
    return rankAutoplay(seed, songs, queue);
  };
  const local = await byArtist(seed.kind);
  return local.length ? local : byArtist(seed.kind === "youtube" ? "soundcloud" : "youtube");
}
