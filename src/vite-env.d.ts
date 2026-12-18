/// <reference types="vite/client" />
interface ImportedTrack {
  id: string;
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
  path: string;
  addedAt: number;
}
type StreamSource = "youtube" | "soundcloud";
interface RemoteTrack {
  id: string;
  source: StreamSource;
  title: string;
  artist: string;
  artistId: string | null;
  artists?: { id: string | null; name: string }[];
  album: string | null;
  albumId: string | null;
  duration: number;
  cover: string | null;
  explicit: boolean;
  musicVideo?: boolean;
  plays: number | null;
}
interface RemoteItem {
  id: string;
  source: StreamSource;
  type: "artist" | "album" | "playlist";
  title: string;
  sub: string;
  cover: string | null;
  year?: number;
}
interface RemotePage extends RemoteItem {
  tracks: RemoteTrack[];
  albums: RemoteItem[];
  singles: RemoteItem[];
  description?: string;
  verified?: boolean;
  banner?: string | null;
  listeners?: string | null;
  followers?: number | null;
}
interface LyricMatch {
  track: RemoteTrack;
  title: string;
  artist: string;
  cover: string | null;
  snippet: string;
}
interface Imported {
  name: string;
  owner?: string | null;
  cover?: string | null;
  service: string;
  tracks: RemoteTrack[];
  missing: string[];
}
interface DiscordStatus {
  state: "off" | "connecting" | "connected" | "no-discord";
  user?: string | null;
  id?: string | null;
  accounts: { id: string; user: string; selected: boolean }[];
}
interface GateStatus {
  verified: boolean;
  authorized: boolean;
  user?: string | null;
  token?: string;
}
interface AppUpdate {
  version: string;
  current: string;
  notes: string;
  date?: string | null;
  url: string;
  size: number;
  sameVersion: boolean;
  build: number;
}
interface SearchAnswer {
  lyrics?: LyricMatch[];
  tracks: RemoteTrack[];
  artists: RemoteItem[];
  albums: RemoteItem[];
  playlists: RemoteItem[];
}
type YoutubeStatus =
  | { state: "signed-out" }
  | { state: "waiting"; code: { userCode: string; verificationUrl: string; expiresAt: number } }
  | { state: "signed-in"; name?: string; photo?: string }
  | { state: "error"; message: string };
interface SharedThing {
  id: string;
  kind: "playlist" | "track";
  title: string;
  description?: string;
  owner?: string;
  avatar?: string | null;
  cover?: string | null;
  banner?: string | null;
  color: string;
  font?: string;
  tracks: { id: string; kind: string; title: string; artist: string; album?: string; duration: number; cover?: string | null; explicit?: boolean }[];
}
interface CacheStats {
  cache: number;
  cacheSongs: number;
  downloads: number;
  downloadSongs: number;
  free: number;
  disk: number;
  settings: { maxCache: number; maxDownloads: number; downloadLiked: boolean };
}
type MemoryCard =
  | {
      kind: "page";
      title: string;
      sub?: string;
      label?: string;
      verified?: boolean;
      banner?: string | null;
      cover?: string | null;
      round?: boolean;
      color?: string;
      font?: string;
    }
  | { kind: "lyrics"; lines: string[]; title: string; artist: string; cover?: string | null; color?: string };
interface GlintBridge {
  store: { set(key: string, value: string): void; remove(key: string): void };
  sources: {
    search(q: string, source?: StreamSource | "all"): Promise<SearchAnswer>;
    page(id: string): Promise<RemotePage>;
    radio(id: string): Promise<RemoteTrack[]>;
    prefetch(id: string, query?: string): void;
    warm(id: string, query?: string): void;
    why(id: string): Promise<string | null>;
    track(id: string): Promise<RemoteTrack>;
    songVersion(title: string, artist: string, length: number, not: string): Promise<string | null>;
  };
  gate: {
    status(): Promise<GateStatus>;
    check(): Promise<GateStatus>;
    start(): Promise<void>;
    logout(): Promise<void>;
    invite(): Promise<void>;
    onStatus(cb: (s: GateStatus) => void): () => void;
  };
  imports: {
    link(input: string): Promise<Imported>;
    clipboard(): Promise<Imported>;
    file(): Promise<Imported | null>;
    onProgress(cb: (p: { done: number; total: number }) => void): () => void;
  };
  updates: {
    check(): Promise<AppUpdate | null>;
    install(url: string): Promise<void>;
    onProgress(cb: (p: { done: number; total: number }) => void): () => void;
  };
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
  onMaximized(cb: (v: boolean) => void): () => void;
  importMusic(mode: "files" | "folder"): Promise<ImportedTrack[]>;
  removeTracks(ids: string[]): Promise<void>;
  localLyrics(id: string): Promise<string | null>;
  geniusLyrics(title: string, artist: string): Promise<string | null>;
  saveImage(dataUrl: string): Promise<string>;
  exportCard(req: { card: MemoryCard; name: string; mode: "save" | "copy" }): Promise<{ ok: boolean; path?: string; copied?: boolean }>;
  revealFile(file: string): void;
  cache: {
    stats(): Promise<CacheStats>;
    set(patch: Partial<CacheStats["settings"]>): Promise<void>;
    clear(downloadsToo: boolean): Promise<void>;
    open(): void;
    offline(ids: string[]): void;
    remove(id: string): Promise<boolean>;
    has(ids: string[]): Promise<string[]>;
  };
  hotkeys: {
    set(on: boolean): void;
    onKey(cb: (action: "toggle" | "next" | "prev" | "louder" | "quieter" | "mute") => void): () => void;
  };
  fullscreen(): Promise<void>;
  appInfo(): Promise<{ version: string; build: number; runtime: string; webview: string; data: string }>;
  openDataFolder(): void;
  autostart(on?: boolean): Promise<{ on: boolean; available: boolean }>;
  share: {
    onOpen(cb: (e: { id: string; play: boolean }) => void): () => void;
  };
  onOpen(cb: (link: { id: string; position: number; along: boolean }) => void): () => void;
  youtube: {
    status(): Promise<YoutubeStatus>;
    signIn(): Promise<{ userCode: string; verificationUrl: string; expiresAt: number }>;
    cancel(): void;
    signOut(): void;
    quality(saver: boolean): void;
    onStatus(cb: (s: YoutubeStatus) => void): () => void;
  };
  discord: {
    setSong(
      song: {
        id?: string;
        title: string;
        artist: string;
        album?: string;
        cover?: string | null;
        duration: number;
        position: number;
        playing: boolean;
        url?: string;
        look?: import("./lib/settings").DiscordLook;
      } | null,
    ): void;
    setEnabled(on: boolean, accounts: string[] | null, reconnect?: boolean): void;
    status(): Promise<DiscordStatus>;
  };
  reveal(file: string): void;
  setThumbarIcons(icons: Record<string, string>): void;
  setThumbarState(state: { hasTrack: boolean; playing: boolean; canLike: boolean; liked: boolean }): void;
  onThumbarAction(cb: (a: "toggle" | "next" | "prev" | "like") => void): () => void;
  onImported(cb: (t: ImportedTrack[]) => void): () => void;
  onImportProgress(cb: (p: { done: number; total: number }) => void): () => void;
}
interface Window {
  glint?: GlintBridge;
}
