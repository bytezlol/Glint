import { topArtists } from "./topArtists";
import { onlyWanted } from "./hidden";
import { useLibrary } from "./library";
import { mixCover } from "./mix";
import { useSettings } from "./settings";
import { isStreamed, sources, toTrack } from "./sources";
import { GENRES, versionOf } from "./taste";
import type { Track } from "./types";

export interface Mix {
  id: string;
  title: string;
  sub: string;
  label: string;
  colors: [string, string];
  load(): Promise<Track[]>;
}

const DAY = 24 * 3600_000;
const PALETTE: [string, string][] = [
  ["#f43f5e", "#fda4af"],
  ["#0ea5e9", "#7dd3fc"],
  ["#22c55e", "#86efac"],
  ["#f59e0b", "#fcd34d"],
  ["#a855f7", "#d8b4fe"],
  ["#14b8a6", "#5eead4"],
];

export const week = () => Math.floor((Date.now() / DAY + 3) / 7);

function shuffled<T>(list: T[], seed: number): T[] {
  let s = seed || 1;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  return list
    .map((v) => ({ v, k: rand() }))
    .sort((a, b) => a.k - b.k)
    .map(({ v }) => v);
}

function played(): Track[] {
  const lib = useLibrary.getState();
  const index = new Map([...Object.values(lib.remote), ...lib.tracks].map((t) => [t.id, t]));
  return lib.history.map((h) => index.get(h.id)).filter((t): t is Track => !!t && t.kind !== "radio");
}

function tally(from: number, to = Date.now()) {
  const counts = new Map<string, number>();
  for (const p of useLibrary.getState().plays ?? []) if (p.at >= from && p.at < to) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
  return counts;
}

function unique(tracks: Track[], skip = new Set<string>(), perArtist = 3): Track[] {
  const per = new Map<string, number>();
  return tracks.filter((t) => {
    const a = t.artist.toLowerCase();
    if (versionOf(t) || skip.has(t.id) || (per.get(a) ?? 0) >= perArtist) return false;
    skip.add(t.id);
    per.set(a, (per.get(a) ?? 0) + 1);
    return true;
  });
}

const radio = (id: string) => sources.radio(id).then(onlyWanted, () => [] as Track[]);
const search = (q: string) =>
  sources
    .search(q, "youtube")
    .then((r) => onlyWanted(r.tracks.map(toTrack)))
    .catch(() => [] as Track[]);

async function seedFor(artist: string): Promise<Track | null> {
  const mine = played().find((t) => isStreamed(t) && t.artist.toLowerCase().includes(artist.toLowerCase()));
  return mine ?? (await search(artist))[0] ?? null;
}

export function madeForYou(): Mix[] {
  const mixes: Mix[] = [];
  const history = played();
  const heard = new Set(history.slice(0, 200).map((t) => t.id));
  const index = new Map(history.map((t) => [t.id, t]));
  const byCount = (counts: Map<string, number>) =>
    [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => index.get(id))
      .filter((t): t is Track => !!t);

  const seeds = unique(history.filter(isStreamed), new Set(), 1).slice(0, 6);
  if (seeds.length)
    mixes.push({
      id: "discover-weekly",
      title: "Discover Weekly",
      sub: "New music picked for you every week",
      label: "DISCOVER",
      colors: ["#2563eb", "#93c5fd"],
      load: async () => shuffled(unique((await Promise.all(seeds.map((s) => radio(s.id)))).flat(), new Set(heard), 2), week()).slice(0, 30),
    });

  const onRepeat = byCount(tally(Date.now() - 30 * DAY)).slice(0, 30);
  if (onRepeat.length >= 5)
    mixes.push({
      id: "on-repeat",
      title: "On Repeat",
      sub: "The songs you can't stop playing",
      label: "REPEAT",
      colors: ["#db2777", "#f9a8d4"],
      load: async () => onRepeat,
    });

  const recent = tally(Date.now() - 30 * DAY);
  const rewind = byCount(tally(0, Date.now() - 30 * DAY))
    .filter((t) => !recent.has(t.id))
    .slice(0, 30);
  if (rewind.length >= 5)
    mixes.push({
      id: "repeat-rewind",
      title: "Repeat Rewind",
      sub: "Past favorites you haven't played lately",
      label: "REWIND",
      colors: ["#7c3aed", "#c4b5fd"],
      load: async () => rewind,
    });

  topArtists(5).forEach((artist, i) =>
    mixes.push({
      id: `daily-${i + 1}`,
      title: `Daily Mix ${i + 1}`,
      sub: `${artist} and more`,
      label: `MIX ${i + 1}`,
      colors: PALETTE[i % PALETTE.length],
      load: async () => {
        const seed = await seedFor(artist);
        return seed ? shuffled(unique([seed, ...(await radio(seed.id))]), week() + i).slice(0, 40) : [];
      },
    }),
  );

  const taste = useSettings.getState().taste;
  for (const g of GENRES.filter((x) => taste.genres.includes(x.id)))
    mixes.push({
      id: `genre-${g.id}`,
      title: `${g.label} Mix`,
      sub: `${g.artists.slice(0, 3).join(", ")} and more`,
      label: g.label.toUpperCase(),
      colors: [g.from, g.to],
      load: async () =>
        shuffled(
          unique(
            (await Promise.all(g.artists.map(search))).flatMap((l) => l.slice(0, 6)),
            new Set(),
            4,
          ),
          week(),
        ).slice(0, 40),
    });

  const lead = taste.artists[0]?.name ?? topArtists(1)[0] ?? "";
  for (const [id, title, sub, query, colors] of [
    ["chill", "Chill Mix", "Slow down and breathe", "chill", ["#0d9488", "#99f6e4"]],
    ["workout", "Workout Mix", "High energy to keep you going", "workout hype", ["#ea580c", "#fdba74"]],
    ["night", "Late Night", "For the drive home after midnight", "late night", ["#4338ca", "#a5b4fc"]],
    ["throwback", "Throwback Mix", "The hits you grew up with", "2010s throwback hits", ["#ca8a04", "#fde68a"]],
  ] as const)
    mixes.push({
      id: `mood-${id}`,
      title,
      sub,
      label: title.split(" ")[0].toUpperCase(),
      colors: [colors[0], colors[1]],
      load: async () =>
        shuffled(
          unique((await Promise.all([search(`${query} songs`), search(`${query} playlist`), lead ? search(`${lead} ${query}`) : []])).flat(), new Set(), 2),
          week(),
        ).slice(0, 40),
    });

  return mixes;
}

const covers = new Map<string, string>();
export function coverOf(mix: Mix) {
  if (!covers.has(mix.id)) covers.set(mix.id, mixCover(mix.colors, mix.label));
  return covers.get(mix.id)!;
}

const loaded = new Map<string, Promise<Track[]>>();
export function tracksOfMix(mix: Mix) {
  const key = `${mix.id}:${week()}`;
  if (!loaded.has(key)) {
    const p = mix.load();
    loaded.set(key, p);
    p.then((t) => !t.length && loaded.delete(key)).catch(() => loaded.delete(key));
  }
  return loaded.get(key)!;
}
