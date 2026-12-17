import type { Track } from "./types";

export type Version = "sped" | "slowed" | "remix" | "live";
export type Discovery = "familiar" | "mix" | "new";

export interface Taste {
  genres: string[];
  artists: { name: string; cover: string | null }[];
  versions: Version[];
  discovery: Discovery;
}

export const NO_TASTE: Taste = { genres: [], artists: [], versions: [], discovery: "mix" };

export const GENRES: { id: string; label: string; from: string; to: string; artists: string[] }[] = [
  {
    id: "deutschrap",
    label: "Deutschrap",
    from: "#e11d48",
    to: "#7c2d12",
    artists: ["Ufo361", "Capital Bra", "Luciano", "Apache 207", "RAF Camora", "Shindy"],
  },
  { id: "hiphop", label: "Hip-Hop", from: "#f59e0b", to: "#b45309", artists: ["Drake", "Travis Scott", "Kendrick Lamar", "Future", "21 Savage", "Eminem"] },
  {
    id: "pop",
    label: "Pop",
    from: "#ec4899",
    to: "#8b5cf6",
    artists: ["The Weeknd", "Taylor Swift", "Dua Lipa", "Billie Eilish", "Sabrina Carpenter", "Gracie Abrams"],
  },
  {
    id: "rnb",
    label: "R&B",
    from: "#a855f7",
    to: "#4c1d95",
    artists: ["SZA", "Frank Ocean", "Brent Faiyaz", "Daniel Caesar", "PARTYNEXTDOOR", "Summer Walker"],
  },
  { id: "drill", label: "Drill", from: "#475569", to: "#0f172a", artists: ["Central Cee", "Pop Smoke", "Headie One", "Digga D", "Kay Flock", "Fivio Foreign"] },
  { id: "phonk", label: "Phonk", from: "#7c3aed", to: "#1e1b4b", artists: ["Kordhell", "DVRST", "INTERWORLD", "MoonDeity", "Hensonn", "PlayaPhonk"] },
  {
    id: "electronic",
    label: "Electronic",
    from: "#06b6d4",
    to: "#1e3a8a",
    artists: ["Fred again..", "Avicii", "Calvin Harris", "Skrillex", "Disclosure", "Kygo"],
  },
  {
    id: "techno",
    label: "Techno",
    from: "#22d3ee",
    to: "#164e63",
    artists: ["Charlotte de Witte", "Amelie Lens", "Boris Brejcha", "ANNA", "Reinier Zonneveld", "I Hate Models"],
  },
  {
    id: "indie",
    label: "Indie",
    from: "#84cc16",
    to: "#365314",
    artists: ["Arctic Monkeys", "Tame Impala", "The 1975", "Mac DeMarco", "Clairo", "beabadoobee"],
  },
  { id: "rock", label: "Rock", from: "#ef4444", to: "#450a0a", artists: ["Linkin Park", "Nirvana", "Red Hot Chili Peppers", "Queen", "Foo Fighters", "AC/DC"] },
  { id: "latin", label: "Latin", from: "#f97316", to: "#9a3412", artists: ["Bad Bunny", "Feid", "KAROL G", "Rauw Alejandro", "J Balvin", "Peso Pluma"] },
  { id: "afro", label: "Afrobeats", from: "#facc15", to: "#a16207", artists: ["Burna Boy", "Wizkid", "Rema", "Tems", "Asake", "Ayra Starr"] },
  { id: "kpop", label: "K-Pop", from: "#f472b6", to: "#be185d", artists: ["BTS", "BLACKPINK", "Stray Kids", "NewJeans", "TWICE", "aespa"] },
  { id: "lofi", label: "Lo-fi", from: "#a78bfa", to: "#312e81", artists: ["Nujabes", "Joji", "potsu", "Idealism", "Kupla", "j'san"] },
  {
    id: "metal",
    label: "Metal",
    from: "#71717a",
    to: "#18181b",
    artists: ["Metallica", "Bring Me The Horizon", "Slipknot", "System Of A Down", "Rammstein", "Sleep Token"],
  },
  {
    id: "jazz",
    label: "Jazz & Soul",
    from: "#d97706",
    to: "#422006",
    artists: ["Amy Winehouse", "Miles Davis", "Nina Simone", "Frank Sinatra", "Norah Jones", "Leon Bridges"],
  },
];

export const VERSIONS: { id: Version; label: string; hint: string; from: string; to: string }[] = [
  { id: "sped", label: "Sped up", hint: "Faster, higher, more energy", from: "#f43f5e", to: "#9f1239" },
  { id: "slowed", label: "Slowed & reverb", hint: "Deep, slow, late night", from: "#6366f1", to: "#1e1b4b" },
  { id: "remix", label: "Remixes", hint: "Club edits and bootlegs", from: "#14b8a6", to: "#134e4a" },
  { id: "live", label: "Live & acoustic", hint: "Stripped back and raw", from: "#f59e0b", to: "#78350f" },
];

export const DISCOVERY: { id: Discovery; label: string; hint: string }[] = [
  { id: "familiar", label: "Mostly favorites", hint: "Stay close to what you already love" },
  { id: "mix", label: "A bit of both", hint: "Favorites with new finds in between" },
  { id: "new", label: "Mostly new", hint: "Keep surprising me" },
];

const PATTERNS: Record<Version, RegExp> = {
  sped: /sped ?up|speed ?up|nightcore/i,
  slowed: /slowed|reverb/i,
  remix: /remix|\bedit\b|bootleg|\bflip\b/i,
  live: /\blive\b|acoustic|unplugged/i,
};

export const versionOf = (t: Pick<Track, "title">) => (Object.keys(PATTERNS) as Version[]).find((v) => PATTERNS[v].test(t.title)) ?? null;

export const leadArtist = (t: Track) => (t.artists?.[0]?.name ?? t.artist.split(/\s*,\s*|\s*&\s*/)[0]).trim();

export function recording(t: Track) {
  const title = t.title.toLowerCase().replace(/\s*[([].*?[)\]]/g, "").replace(/^.*?\s+[-–—]\s+/, "");
  return leadArtist(t).toLowerCase() + "/" + title.replace(/[^\p{L}\p{N}]+/gu, "");
}

export const acceptsVersion = (v: Version | null, seed: Version | null, taste: Taste) =>
  !v || v === seed || !taste.versions.length || taste.versions.includes(v);

export function shapeForTaste(seed: Track, tracks: Track[], taste: Taste): Track[] {
  const seedVersion = versionOf(seed);
  const loved = new Set(taste.artists.map((a) => a.name.toLowerCase()));
  const kept = tracks.filter((t) => acceptsVersion(versionOf(t), seedVersion, taste));
  const score = (t: Track) => {
    const v = versionOf(t);
    const fav = t.artist
      .toLowerCase()
      .split(/\s*,\s*|\s*&\s*/)
      .some((a) => loved.has(a));
    return (v && taste.versions.includes(v) ? 2 : 0) + (fav ? (taste.discovery === "new" ? -1 : taste.discovery === "familiar" ? 3 : 1) : 0);
  };
  return kept
    .map((t, i) => ({ t, i, s: score(t) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ t }) => t);
}
