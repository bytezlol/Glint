import { create } from "zustand";
import { GLINT_PATH } from "../components/Logo";
import { topArtists } from "./topArtists";
import { useLibrary } from "./library";
import { useSettings } from "./settings";
import { sources, sourcesAvailable, toTrack } from "./sources";
import { GENRES, versionOf, type Version } from "./taste";
import type { Track } from "./types";

const SIZE = 100;
const VERSIONS_SHARE = 15;
const WORDS: Record<Version, string> = { sped: "sped up", slowed: "slowed reverb", remix: "remix", live: "live" };

export const useMixBuilding = create<{ busy: boolean }>(() => ({ busy: false }));

const core = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]|sped up|slowed|reverb|remix|nightcore/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function mixCover(colors: [string, string], label = "REMIX"): string {
  const c = document.createElement("canvas");
  c.width = c.height = 640;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 640, 640);
  bg.addColorStop(0, colors[0]);
  bg.addColorStop(1, "#0b0b0d");
  g.fillStyle = bg;
  g.fillRect(0, 0, 640, 640);
  const seed = Math.random() * 10;
  for (let y = 10; y < 640; y += 20)
    for (let x = 10; x < 640; x += 20) {
      const wave = Math.sin(x / 70 + seed) * Math.cos(y / 90 - seed) * 0.5 + 0.5;
      const glow = 1 - Math.hypot(x - 420, y - 260) / 620;
      const r = 2 + 6.5 * Math.max(0, wave * 0.55 + glow * 0.6);
      g.globalAlpha = 0.25 + 0.6 * Math.max(0, glow);
      g.fillStyle = y % 40 ? colors[1] : "#ffffff";
      g.beginPath();
      g.arc(x, y, Math.min(9, r), 0, Math.PI * 2);
      g.fill();
    }
  g.globalAlpha = 1;
  const shade = g.createLinearGradient(0, 380, 0, 640);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,.75)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 640, 640);
  g.save();
  g.translate(36, 36);
  g.scale(0.11, 0.11);
  g.translate(-384, -384);
  g.fillStyle = "#fff";
  g.fill(new Path2D(GLINT_PATH));
  g.restore();
  g.fillStyle = "#fff";
  g.textBaseline = "alphabetic";
  g.font = "800 128px Inter, system-ui, sans-serif";
  const size = Math.min(128, Math.floor((128 * 572) / g.measureText(label).width));
  g.font = `800 ${size}px Inter, system-ui, sans-serif`;
  g.fillText(label, 34, 600);
  return c.toDataURL("image/jpeg", 0.9);
}

async function gather(): Promise<Track[]> {
  const taste = useSettings.getState().taste;
  const artists = [...new Set([...taste.artists.map((a) => a.name), ...topArtists(15)])].slice(0, 25);
  const pool = artists.length
    ? artists
    : GENRES.filter((g) => taste.genres.includes(g.id))
        .flatMap((g) => g.artists)
        .slice(0, 20);
  const words = taste.versions.map((v) => WORDS[v]);
  const queries = [...pool.map((a) => ({ q: a, version: false })), ...pool.flatMap((a) => words.map((w) => ({ q: `${a} ${w}`, version: true })))];
  const want = { originals: words.length ? SIZE - VERSIONS_SHARE : SIZE, versions: words.length ? VERSIONS_SHARE : 0 };
  const originals: Track[] = [];
  const versions: Track[] = [];
  const ids = new Set<string>();
  const titles = new Set<string>();
  const perArtist = new Map<string, number>();
  const full = () => originals.length >= want.originals && versions.length >= want.versions;
  let next = 0;
  const worker = async () => {
    while (next < queries.length && !full()) {
      const { q, version } = queries[next++];
      const found = await sources
        .search(q, "youtube")
        .then((r) => r.tracks.map(toTrack))
        .catch(() => [] as Track[]);
      for (const t of found) {
        const list = versionOf(t) ? versions : originals;
        const cap = list === versions ? want.versions : want.originals;
        const key = core(t.title);
        const a = t.artist.toLowerCase();
        if ((list === versions) !== version || list.length >= cap || ids.has(t.id) || titles.has(key) || (perArtist.get(a) ?? 0) >= 6) continue;
        ids.add(t.id);
        titles.add(key);
        perArtist.set(a, (perArtist.get(a) ?? 0) + 1);
        list.push(t);
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  return [...originals, ...versions].sort(() => Math.random() - 0.5);
}

export async function buildYourMix(): Promise<string | null> {
  if (!sourcesAvailable() || useMixBuilding.getState().busy) return null;
  useMixBuilding.setState({ busy: true });
  try {
    const tracks = await gather();
    if (!tracks.length) return null;
    const lib = useLibrary.getState();
    const genre = GENRES.find((g) => useSettings.getState().taste.genres.includes(g.id));
    const art = mixCover(genre ? [genre.from, genre.to] : ["#7c3aed", "#f472b6"], "MIX");
    const image = window.glint ? await window.glint.saveImage(art).catch(() => art) : art;
    const existing = lib.playlists.find((p) => p.mix === "remix");
    if (existing) useLibrary.setState((st) => ({ playlists: st.playlists.map((p) => (p.id === existing.id ? { ...p, trackIds: [] } : p)) }));
    const id = existing?.id ?? lib.createPlaylist("Your Mix");
    if (!id) return null;
    lib.addToPlaylist(id, tracks);
    lib.updatePlaylist(id, { name: "Your Mix", mix: "remix", cover: image, description: `${tracks.length} songs from the artists you love` });
    return id;
  } finally {
    useMixBuilding.setState({ busy: false });
  }
}
