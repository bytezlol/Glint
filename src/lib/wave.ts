import { isBlocked } from "./blocked";
import { wanted } from "./hidden";
import { useLibrary } from "./library";
import { trackIndex } from "./profileStats";
import { useSettings } from "./settings";
import { isStreamed, sources, toTrack } from "./sources";
import { GENRES, shapeForTaste, type Discovery } from "./taste";
import type { Track } from "./types";

export const WAVE_DISCOVERY: { id: Discovery; label: string; hint: string }[] = [
  { id: "familiar", label: "Familiar", hint: "Top artists" },
  { id: "mix", label: "Balanced", hint: "A mix" },
  { id: "new", label: "Fresh", hint: "New artists" },
];

const lead = (t: Track) => (t.artists?.[0]?.name ?? t.artist.split(/\s*,\s*|\s*&\s*/)[0]).trim();
const artist = (t: Track) => lead(t).toLowerCase();
const playable = (t: Track) => t.kind !== "radio" && wanted(t) && !isBlocked(t.id);
const shuffle = <T,>(list: T[]) => list.map((v) => ({ v, r: Math.random() })).sort((a, b) => a.r - b.r).map(({ v }) => v);

// Keep alternate uploads of a known song out, even across providers.
function recording(t: Track) {
  const title = t.title.toLowerCase().replace(/\s*[([].*?[)\]]/g, "").replace(/^.*?\s+[-–—]\s+/, "");
  return artist(t) + "/" + title.replace(/[^\p{L}\p{N}]+/gu, "");
}

function profile(saved: Track[] = []) {
  const lib = useLibrary.getState();
  const byId = trackIndex(lib);
  const weights = new Map<string, number>();
  const playlists = new Set<string>();
  const add = (id: string, n: number) => weights.set(id, (weights.get(id) ?? 0) + n);
  for (const list of lib.playlists) {
    for (const id of list.trackIds) {
      playlists.add(id);
      add(id, 4);
    }
  }
  for (const id of lib.liked) add(id, 6);
  for (const t of saved) {
    byId.set(t.id, t);
    playlists.add(t.id);
    add(t.id, 3);
  }
  for (const [id, n] of Object.entries(lib.counts)) add(id, Math.min(7, Math.log2(n + 1)));
  lib.history.forEach(({ id }, i) => add(id, i < 30 ? 2 : 1));
  const ranked = [...weights].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id))
    .filter((t): t is Track => !!t && playable(t));
  return { ranked, playlists, known: new Set([...weights.keys(), ...byId.keys()]), recordings: new Set([...byId.values()].map(recording)) };
}

export function waveStyles() {
  const groups = new Map<string, { id: string; label: string; count: number }>();
  for (const t of profile().ranked) {
    const id = artist(t);
    const group = groups.get(id) ?? { id, label: lead(t), count: 0 };
    group.count++;
    groups.set(id, group);
  }
  return [...groups.values()].filter((g) => g.count >= 2).slice(0, 6);
}

async function search(query: string) {
  try {
    return (await sources.search(query, "youtube")).tracks.map(toTrack).filter(playable);
  } catch {
    return [];
  }
}

export async function buildWave(queue: Track[] = []): Promise<Track[]> {
  const { waveStyle, taste } = useSettings.getState();
  const refs = useLibrary.getState().saved.filter((r) =>
    (r.type === "playlist" || r.type === "album") && (r.source === "youtube" || r.source === "soundcloud"));
  const saved = await Promise.all(shuffle(refs).slice(0, 2).map(async (r) => {
    try { return (await sources.page(r.id)).tracks.map(toTrack); } catch { return []; }
  }));
  const { ranked, playlists, known, recordings } = profile(saved.flat());
  for (const t of queue) {
    known.add(t.id);
    recordings.add(recording(t));
  }
  const style = ranked.filter((t) => artist(t) === waveStyle);
  // Reserve space for library picks even when long listening histories dominate the ranking.
  const liked = new Set(useLibrary.getState().liked);
  const recent = new Set(useLibrary.getState().history.slice(0, 40).map((h) => h.id));
  const groups = [playlists, liked, recent];
  const pool = style.length ? shuffle(style) : [
    ...groups.flatMap((ids) => shuffle(ranked.filter((t) => ids.has(t.id))).slice(0, 1)),
    ...shuffle(ranked.slice(0, 24)),
  ];
  const seeds: Track[] = [];
  const artists = new Set<string>();
  for (const t of pool) {
    if (!style.length && artists.has(artist(t))) continue;
    seeds.push(t);
    artists.add(artist(t));
    if (seeds.length === 4) break;
  }

  const favorites = taste.artists.map((a) => a.name);
  const genres = GENRES.filter((g) => taste.genres.includes(g.id)).flatMap((g) => g.artists);
  const queries = [...new Set([...seeds.filter((t) => !isStreamed(t)).map(lead),
    ...(!style.length ? [...shuffle(favorites), ...shuffle(genres)] : [])])];
  const streams = seeds.filter(isStreamed);
  const names = queries.filter((q) => q && !streams.some((s) => artist(s) === q.toLowerCase())).slice(0, Math.max(style.length ? 0 : 1, 4 - streams.length));
  if (!streams.length && !names.length) throw new Error("Like a song, add a playlist or choose artists in Music taste to start My Wave.");

  async function radio(seed: Track) {
    const songs = await sources.radio(seed.id).catch(() => [] as Track[]);
    return shapeForTaste(seed, songs.filter(playable), taste);
  }
  const lists = await Promise.all([
    ...streams.map(radio),
    ...names.map(async (name) => {
      const songs = await search(name);
      return songs.length ? [...await radio(songs[0]), ...shapeForTaste(songs[0], songs, taste)] : [];
    }),
  ]);

  const familiar = new Set([...ranked.map(artist), ...favorites.map((s) => s.toLowerCase())]);
  const perArtist = new Map<string, number>();
  function pick(lists: Track[][]) {
    const candidates = lists.flatMap((list) => list.map((t, i) => {
      const match = familiar.has(artist(t));
      const boost = taste.discovery === "mix" ? 0 : (taste.discovery === "familiar") === match ? 16 : 0;
      return { t, rank: i + Math.random() * 8 - boost };
    })).sort((a, b) => a.rank - b.rank);
    const picks: Track[] = [];
    for (const { t } of candidates) {
      const key = recording(t);
      const n = perArtist.get(artist(t)) ?? 0;
      if (known.has(t.id) || recordings.has(key) || n >= (taste.discovery === "familiar" ? 5 : 3)) continue;
      known.add(t.id);
      recordings.add(key);
      perArtist.set(artist(t), n + 1);
      picks.push({ ...t, recommended: true });
      if (picks.length === 40) break;
    }
    return picks;
  }
  const tracks = pick(lists);
  if (tracks.length < 5) {
    const fallback = await Promise.all(streams.slice(0, 2).map(async (s) => shapeForTaste(s, await search(lead(s)), taste)));
    tracks.push(...pick(fallback));
  }
  return tracks.slice(0, 40);
}
