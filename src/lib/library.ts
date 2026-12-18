import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Album, Playlist, Track } from "./types";
import { limits, limitReached } from "./limits";
import { safeImage, safeText, safeTrack, safeTracks } from "./safe";
import { useSettings } from "./settings";

export interface HomeLayout {
  hidden: string[];
  order: string[];
  swaps: Record<string, Omit<CollectionRef, "at">>;
}

export const HOME_LAYOUT: HomeLayout = { hidden: [], order: [], swaps: {} };

export interface CollectionRef {
  id: string;
  source: string;
  type: "artist" | "album" | "playlist";
  title: string;
  sub: string;
  cover: string | null;
  at: number;
}

export interface ImportJob {
  done: number;
  total: number;
}

export interface PlaylistNote {
  key: number;
  track: Track;
  playlist: string;
}

interface LibraryState {
  tracks: Track[];
  playlists: Playlist[];
  liked: string[];

  remote: Record<string, Track>;

  history: { id: string; at: number }[];

  counts: Record<string, number>;
  plays: { id: string; at: number; secs: number }[];

  recent: CollectionRef[];

  saved: CollectionRef[];
  home: HomeLayout;
  setHome(home: HomeLayout): void;
  offline: string[];
  toggleOffline(id: string): void;
  importing: ImportJob | null;
  recordPlay(t: Track): void;
  touch(c: Omit<CollectionRef, "at">): void;
  toggleSave(c: Omit<CollectionRef, "at">): void;
  addTracks(t: Track[]): void;
  removeTracks(ids: string[]): void;
  moveTrack(where: string, id: string, before: string | null): void;
  toggleLike(t: Track): void;
  likeMany(tracks: Track[]): void;
  createPlaylist(name: string, tracks?: Track[]): string;
  addToPlaylist(pid: string, tracks: Track[]): void;
  removePlaylist(pid: string): void;
  updatePlaylist(pid: string, patch: Partial<Omit<Playlist, "id" | "trackIds" | "createdAt">>): void;
  removeFromPlaylist(pid: string, trackId: string): void;
  setImporting(j: ImportJob | null): void;
}

const full = (what: string, n: number) => limitReached(`You can have up to ${n.toLocaleString("en-US")} ${what}.`);

const uid = () => Math.random().toString(36).slice(2, 10);

export const usePlaylistNote = create<{ note: PlaylistNote | null }>(() => ({ note: null }));
let playlistNoteTimer = 0;

function notifyPlaylistAdd(track: Track, playlist: string) {
  clearTimeout(playlistNoteTimer);
  usePlaylistNote.setState({ note: { key: Date.now(), track, playlist } });
  playlistNoteTimer = window.setTimeout(() => usePlaylistNote.setState({ note: null }), 1000);
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      tracks: [],
      playlists: [],
      liked: [],
      remote: {},
      history: [],
      counts: {},
      plays: [],
      recent: [],
      saved: [],
      home: HOME_LAYOUT,
      setHome: (home) => set({ home }),
      offline: [],
      toggleOffline: (id) => set((s) => ({ offline: s.offline.includes(id) ? s.offline.filter((x) => x !== id) : [...s.offline, id] })),
      importing: null,
      recordPlay: (t) =>
        set((s) => ({
          history: [{ id: t.id, at: Date.now() }, ...s.history.filter((h) => h.id !== t.id)].slice(0, 300),
          counts: { ...s.counts, [t.id]: (s.counts[t.id] ?? 0) + 1 },
          plays: [{ id: t.id, at: Date.now(), secs: Math.round(t.duration || 0) }, ...(s.plays ?? [])].slice(0, 5000),
          remote: remember(s.remote, [t], true),
        })),
      touch: (c) => set((s) => ({ recent: [{ ...c, at: Date.now() }, ...s.recent.filter((r) => r.id !== c.id)].slice(0, 40) })),
      toggleSave: (c) =>
        set((s) => {
          if (s.saved.some((r) => r.id === c.id)) return { saved: s.saved.filter((r) => r.id !== c.id) };
          if (s.saved.length >= limits().saved) return (full("saved albums and playlists", limits().saved), s);
          return { saved: [{ ...c, at: Date.now() }, ...s.saved] };
        }),
      addTracks: (t) =>
        set((s) => {
          t = safeTracks(t);
          const seen = new Set(s.tracks.map((x) => x.id));
          return { tracks: [...s.tracks, ...t.filter((x) => !seen.has(x.id))] };
        }),
      moveTrack: (where, id, before) =>
        set((s) => {
          const move = (ids: string[]) => {
            const rest = ids.filter((x) => x !== id);
            const at = before ? rest.indexOf(before) : -1;
            rest.splice(at < 0 ? rest.length : at, 0, id);
            return rest;
          };
          return where === "liked"
            ? { liked: move(s.liked) }
            : { playlists: s.playlists.map((p) => (p.id === where ? { ...p, trackIds: move(p.trackIds) } : p)) };
        }),
      removeTracks: (ids) => {
        window.glint?.removeTracks(ids);
        set((s) => ({
          tracks: s.tracks.filter((t) => !ids.includes(t.id)),
          liked: s.liked.filter((i) => !ids.includes(i)),
          playlists: s.playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter((i) => !ids.includes(i)) })),
        }));
      },
      toggleLike: (raw) =>
        set((s) => {
          const t = safeTrack(raw);
          if (!t) return s;
          if (s.liked.includes(t.id)) return { liked: s.liked.filter((i) => i !== t.id) };
          if (s.liked.length >= limits().liked) return (full("liked songs", limits().liked), s);
          return { liked: [t.id, ...s.liked], remote: remember(s.remote, [t]) };
        }),
      likeMany: (tracks) =>
        set((s) => {
          tracks = safeTracks(tracks);
          const have = new Set(s.liked);
          const room = Math.max(0, limits().liked - s.liked.length);
          const fresh = tracks.filter((t) => !have.has(t.id) && have.add(t.id)).slice(0, room);
          if (fresh.length < tracks.filter((t) => !s.liked.includes(t.id)).length) full("liked songs", limits().liked);
          return fresh.length ? { liked: [...fresh.map((t) => t.id), ...s.liked], remote: remember(s.remote, fresh) } : s;
        }),
      createPlaylist: (name, tracks = []) => {
        if (get().playlists.length >= limits().playlists) return (full("playlists", limits().playlists), "");
        tracks = safeTracks(tracks).slice(0, limits().playlistTracks);
        name = safeText(name, 100);
        if (!name) {
          const names = new Set(get().playlists.map((p) => p.name));
          let n = names.size + 1;
          while (names.has(`My Playlist #${n}`)) n++;
          name = `My Playlist #${n}`;
        }
        const id = uid();
        set((s) => ({
          playlists: [...s.playlists, { id, name, trackIds: tracks.map((t) => t.id), createdAt: Date.now() }],
          remote: remember(s.remote, tracks),
        }));
        if (tracks.length === 1) notifyPlaylistAdd(tracks[0], name);
        return id;
      },
      addToPlaylist: (pid, tracks) => {
        const p = get().playlists.find((x) => x.id === pid);
        if (!p) return;
        tracks = safeTracks(tracks);
        const fresh = tracks.filter((t) => !p.trackIds.includes(t.id));
        const added = fresh.slice(0, Math.max(0, limits().playlistTracks - p.trackIds.length));
        if (added.length < fresh.length) full("songs in a playlist", limits().playlistTracks);
        set((s) => ({
          remote: remember(s.remote, tracks),
          playlists: s.playlists.map((x) => (x.id === pid ? { ...x, trackIds: [...x.trackIds, ...added.map((t) => t.id)] } : x)),
        }));
        if (added.length === 1) notifyPlaylistAdd(added[0], p.name);
      },
      removePlaylist: (pid) => {
        set((s) => ({ playlists: s.playlists.filter((p) => p.id !== pid) }));
        const { sidebarPinned, sidebarHidden, set: update } = useSettings.getState();
        update({
          sidebarPinned: sidebarPinned.filter((id) => id !== pid),
          sidebarHidden: sidebarHidden.filter((id) => id !== pid),
        });
      },
      updatePlaylist: (pid, patch) => set((s) => ({ playlists: s.playlists.map((p) => (p.id === pid ? { ...p, ...cleanPatch(patch) } : p)) })),
      removeFromPlaylist: (pid, trackId) =>
        set((s) => ({ playlists: s.playlists.map((p) => (p.id === pid ? { ...p, trackIds: p.trackIds.filter((i) => i !== trackId) } : p)) })),
      setImporting: (importing) => set({ importing }),
    }),
    {
      name: "glint-library",
      partialize: (s) => ({
        tracks: s.tracks.filter((t) => !t.ephemeral),
        playlists: s.playlists,
        liked: s.liked,
        remote: s.remote,
        history: s.history,
        counts: s.counts,
        plays: s.plays,
        recent: s.recent,
        saved: s.saved,
        home: s.home,
        offline: s.offline,
      }),
    },
  ),
);

const remember = (map: Record<string, Track>, ts: Track[], refresh = false) => {
  const extra = ts.filter((t) => t.kind !== "local" && t.kind !== "radio" && !t.ephemeral && (refresh || !map[t.id])).map(({ recommended: _r, ...t }) => t);
  return extra.length ? { ...map, ...Object.fromEntries(extra.map((t) => [t.id, t])) } : map;
};

export function useTrackIndex() {
  const tracks = useLibrary((s) => s.tracks);
  const remote = useLibrary((s) => s.remote);
  return useMemo(() => new Map<string, Track>([...Object.values(remote), ...tracks].map((t) => [t.id, t])), [tracks, remote]);
}

export function groupAlbums(tracks: Track[]): Album[] {
  const map = new Map<string, Album>();
  for (const t of tracks) {
    if (t.kind !== "local") continue;
    const key = `${t.albumArtist}::${t.album}`.toLowerCase();
    let a = map.get(key);
    if (!a) {
      a = { id: key, title: t.album, artist: t.albumArtist, cover: t.cover, year: t.year, genre: t.genre, tracks: [], addedAt: t.addedAt };
      map.set(key, a);
    }
    a.tracks.push(t);
    a.cover ??= t.cover;
    a.year ??= t.year;
    a.addedAt = Math.max(a.addedAt, t.addedAt);
  }
  for (const a of map.values()) a.tracks.sort((x, y) => (x.trackNo ?? 999) - (y.trackNo ?? 999) || x.title.localeCompare(y.title));
  return [...map.values()].sort((a, b) => b.addedAt - a.addedAt || a.title.localeCompare(b.title));
}

function cleanPatch(patch: Partial<Playlist>): Partial<Playlist> {
  const out = { ...patch };
  for (const k of ["name", "owner"] as const) if (k in out) out[k] = safeText(out[k], 100) || (k === "name" ? "New playlist" : undefined);
  if ("description" in out) out.description = safeText(out.description, 300) || undefined;
  for (const k of ["cover", "banner", "avatar"] as const) if (k in out) out[k] = safeImage(out[k]);
  if ("color" in out) out.color = typeof out.color === "string" && /^#[0-9a-f]{3,8}$/i.test(out.color) ? out.color : null;
  return out;
}

export async function importMusic(mode: "files" | "folder") {
  const lib = useLibrary.getState();
  if (window.glint) {
    try {
      const res = await window.glint.importMusic(mode);
      lib.addTracks(res.map((r) => ({ ...r, kind: "local" as const })));
      return res.length;
    } finally {
      lib.setImporting(null);
    }
  }
  return importInBrowser(mode);
}

function importInBrowser(mode: "files" | "folder") {
  return new Promise<number>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "audio/*,video/mp4,video/webm,.m4v";
    if (mode === "folder") input.webkitdirectory = true;
    input.onchange = () => importFiles([...(input.files ?? [])]).then(resolve);
    input.oncancel = () => resolve(0);
    input.click();
  });
}

export async function importFiles(all: File[]) {
  const files = all.filter((f) => f.type.startsWith("audio/") || /\.(mp3|flac|m4a|ogg|opus|wav|mp4|m4v|webm)$/i.test(f.name));
  const { parseBlob } = await import("music-metadata");
  const lib = useLibrary.getState();
  const out: Track[] = [];
  const covers = new Map<string, string>();
  for (let i = 0; i < files.length; i++) {
    lib.setImporting({ done: i, total: files.length });
    const f = files[i];
    try {
      const m = await parseBlob(f, { duration: true });
      const c = m.common;
      const album = c.album ?? "Unknown album";
      const albumArtist = c.albumArtist ?? c.artist ?? "Unknown artist";
      const key = `${albumArtist}::${album}`;
      let cover = covers.get(key) ?? null;
      const pic = c.picture?.[0];
      if (!cover && pic) {
        cover = URL.createObjectURL(new Blob([pic.data as BlobPart], { type: pic.format }));
        covers.set(key, cover);
      }
      out.push({
        id: `web-${f.name}-${f.size}`,
        kind: "local",
        musicVideo: /\.(mp4|m4v|webm)$/i.test(f.name),
        title: c.title ?? f.name.replace(/\.[^.]+$/, ""),
        artist: c.artist ?? albumArtist,
        album,
        albumArtist,
        duration: m.format.duration ?? 0,
        trackNo: c.trackNumber ?? null,
        year: c.year ?? null,
        genre: c.genres?.[0] ?? null,
        cover,
        src: URL.createObjectURL(f),
        addedAt: Date.now(),
        ephemeral: true,
      });
    } catch {}
  }
  lib.setImporting(null);
  lib.addTracks(out);
  return out.length;
}

window.glint?.onImported((res) => useLibrary.getState().addTracks(res.map((r) => ({ ...r, kind: "local" as const }))));
window.glint?.onImportProgress((p) => useLibrary.getState().setImporting(p.done >= p.total ? null : p));

if (import.meta.env.DEV) (window as unknown as { __glintImport: typeof importFiles }).__glintImport = importFiles;

const likedSets = new WeakMap<string[], Set<string>>();
export function likedSet(liked: string[]) {
  let set = likedSets.get(liked);
  if (!set) likedSets.set(liked, (set = new Set(liked)));
  return set;
}
