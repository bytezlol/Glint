import { useLibrary } from "./library";
import { useStats, type Entry } from "./stats";

const top = (entries: Record<string, Entry> | undefined, n: number) =>
  Object.values(entries ?? {})
    .sort((a, b) => b.secs - a.secs)
    .slice(0, n);

export function topArtists(n = 12): string[] {
  const year = useStats.getState().years[String(new Date().getFullYear())];
  const fromStats = top(year?.artists, n).map((a) => a.name);
  if (fromStats.length) return fromStats;
  const lib = useLibrary.getState();
  const index = new Map([...Object.values(lib.remote), ...lib.tracks].map((t) => [t.id, t]));
  const counts = new Map<string, number>();
  for (const h of lib.history.slice(0, 200)) {
    const artist = index.get(h.id)?.artist;
    if (artist) counts.set(artist, (counts.get(artist) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([name]) => name);
}
