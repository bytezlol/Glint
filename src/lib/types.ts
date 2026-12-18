export interface Track {
  id: string;
  kind: "local" | "radio" | "audius" | "youtube" | "soundcloud" | "glint";
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  duration: number;
  trackNo: number | null;
  year: number | null;
  genre: string | null;
  cover: string | null;
  src: string;
  path?: string;
  addedAt: number;

  artistId?: string;

  albumId?: string;

  artists?: { id: string | null; name: string }[];
  explicit?: boolean;
  musicVideo?: boolean;

  recommended?: boolean;

  permalink?: string;

  ephemeral?: boolean;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  cover: string | null;
  year: number | null;
  genre: string | null;
  tracks: Track[];
  addedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;

  description?: string;

  cover?: string | null;

  mix?: "remix";

  banner?: string | null;

  owner?: string;
  avatar?: string | null;

  color?: string | null;

  font?: string;

  align?: "left" | "center";
  titleSize?: "m" | "l" | "xl";
  private?: boolean;
}

export const PLAYLIST_FONTS: { id: string; label: string; family: string }[] = [
  { id: "jakarta", label: "Glint", family: "'Plus Jakarta Sans Variable', sans-serif" },
  { id: "serif", label: "Serif", family: "'Playfair Display Variable', serif" },
  { id: "grotesk", label: "Grotesk", family: "'Space Grotesk Variable', sans-serif" },
  { id: "wide", label: "Wide", family: "'Unbounded Variable', sans-serif" },
  { id: "mono", label: "Mono", family: "'JetBrains Mono Variable', monospace" },
  { id: "pixel", label: "Pixel", family: "'Pixelify Sans', monospace" },
  { id: "hand", label: "Handwritten", family: "'Caveat Variable', cursive" },
];
export const fontFamily = (id?: string) => (PLAYLIST_FONTS.find((f) => f.id === id) ?? PLAYLIST_FONTS[0]).family;

export const fmtTime = (s: number) => {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

export const fmtLong = (s: number) => {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`;
};

export function hashHue(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
