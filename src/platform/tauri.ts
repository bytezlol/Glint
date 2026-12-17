import { invoke } from "@tauri-apps/api/core";
import { listen, type EventCallback } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { writeImage } from "@tauri-apps/plugin-clipboard-manager";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { renderCard } from "../lib/cardRender";
import { os } from "./os";

export const inTauri = () => "__TAURI_INTERNALS__" in window;

function on<T>(event: string, cb: (payload: T) => void): () => void {
  let stop: (() => void) | null = null;
  let stopped = false;
  const handler: EventCallback<T> = (e) => cb(e.payload);
  void listen<T>(event, handler).then((un) => (stopped ? un() : (stop = un)));
  return () => {
    stopped = true;
    stop?.();
  };
}

const quiet = (p: Promise<unknown>) => void p.catch((e) => console.warn("[glint]", e));

const imported = new Set<(t: ImportedTrack[]) => void>();

function createBridge(): GlintBridge {
  const win = getCurrentWindow();
  return {
    store: {
      set: (key, value) => quiet(invoke("store_set", { key, value })),
      remove: (key) => quiet(invoke("store_remove", { key })),
    },
    sources: {
      search: (query, source) => invoke("sources_search", { query, source: source ?? "all" }),
      page: (id) => invoke("sources_page", { id }),
      radio: (id) => invoke("sources_radio", { id }),
      prefetch: (id, query) => quiet(invoke("sources_prefetch", { id, query })),
      warm: (id, query) => quiet(invoke("sources_warm", { id, query })),
      why: (id) => invoke("sources_why", { id }),
      track: (id) => invoke("sources_track", { id }),
      songVersion: (title, artist, length, not) => invoke("sources_song_version", { title, artist, length, not }),
    },
    gate: {
      status: () => invoke("gate_status"),
      check: () => invoke("gate_check"),
      start: () => invoke("gate_start"),
      logout: () => invoke("gate_logout"),
      invite: () => invoke("gate_invite"),
      onStatus: (cb) => on("gate:status", cb),
    },
    imports: {
      link: (input) => invoke("import_link", { input }),
      clipboard: () => invoke("import_clipboard"),
      file: () => invoke("import_file"),
      onProgress: (cb) => on("import:progress", cb),
    },
    updates: {
      check: () => invoke("update_check"),
      install: (url) => invoke("update_install", { url }),
      onProgress: (cb) => on("update:progress", cb),
    },
    minimize: () => quiet(win.minimize()),
    toggleMaximize: () => quiet(win.toggleMaximize()),
    close: () => quiet(win.close()),
    onMaximized: (cb) => {
      void win.isMaximized().then(cb);
      let stop: (() => void) | null = null;
      void win.onResized(() => void win.isMaximized().then(cb)).then((un) => (stop = un));
      return () => stop?.();
    },
    importMusic: (mode) => invoke("library_import", { mode }),
    removeTracks: (ids) => invoke("library_remove", { ids }),
    localLyrics: (id) => invoke("library_lyrics", { id }),
    geniusLyrics: (title, artist) => invoke("lyrics_genius", { title, artist }),
    saveImage: (dataUrl) => invoke("images_save", { dataUrl }),
    exportCard: async ({ card, name, mode }) => {
      const png = await renderCard(card);
      if (mode === "copy") {
        await writeImage(png);
        return { ok: true, copied: true };
      }
      const path = await invoke<string | null>("export_save_png", png, { headers: { "x-glint-name": encodeURIComponent(name) } });
      return path ? { ok: true, path } : { ok: false };
    },
    revealFile: (file) => quiet(revealItemInDir(file)),
    reveal: (file) => quiet(revealItemInDir(file)),
    cache: {
      stats: () => invoke("cache_stats"),
      set: (patch) => invoke("cache_set", { patch }),
      clear: (downloadsToo) => invoke("cache_clear", { downloadsToo }),
      open: () => quiet(invoke("cache_open")),
      offline: (ids) => quiet(invoke("cache_offline", { ids })),
      remove: (id) => invoke("cache_remove", { id }),
      has: (ids) => invoke("cache_has", { ids }),
    },
    hotkeys: {
      set: (on) => quiet(invoke("hotkeys_set", { on })),
      onKey: (cb) => on("hotkey", cb),
    },
    fullscreen: async () => {
      const w = getCurrentWindow();
      await w.setFullscreen(!(await w.isFullscreen()));
    },
    appInfo: () => invoke("app_info"),
    openDataFolder: () => quiet(invoke("app_open_data")),
    autostart: (on) => invoke("app_autostart", { on }),
    share: {
      onOpen: (cb) => on("glint:share", cb),
    },
    onOpen: (cb) => on("glint:open", cb),
    youtube: {
      status: () => invoke("youtube_status"),
      signIn: () => invoke("youtube_sign_in"),
      cancel: () => quiet(invoke("youtube_cancel")),
      signOut: () => quiet(invoke("youtube_sign_out")),
      quality: (saver) => quiet(invoke("youtube_quality", { saver })),
      onStatus: (cb) => on("youtube:status", cb),
    },
    discord: {
      setSong: (song) => quiet(invoke("discord_set_song", { song })),
      setEnabled: (on, accounts, reconnect = false) => quiet(invoke("discord_set_enabled", { on, accounts, reconnect })),
      status: () => invoke("discord_status"),
    },
    setThumbarIcons: (icons) => quiet(invoke("thumbar_icons", { icons })),
    setThumbarState: (state) => quiet(invoke("thumbar_state", { state })),
    onThumbarAction: (cb) => on("thumbar:action", cb),
    onImported: (cb) => {
      imported.add(cb);
      const stop = on<ImportedTrack[]>("library:imported", cb);
      return () => (imported.delete(cb), stop());
    },
    onImportProgress: (cb) => on("library:progress", cb),
  };
}

async function loadState(bridge: GlintBridge) {
  try {
    const file = await invoke<Record<string, string>>("store_load");
    const ls = window.localStorage;
    const first = !ls.getItem("glint:merged");
    const keys = new Set(Object.keys(file));
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k?.startsWith("glint") && k !== "glint:merged") keys.add(k);
    }
    for (const k of keys) {
      const saved = file[k];
      const here = ls.getItem(k);
      const keep = first ? (here != null && (saved == null || here.length > saved.length) ? here : saved) : (saved ?? here);
      if (keep == null) continue;
      if (keep !== here) ls.setItem(k, keep);
      if (keep !== saved) bridge.store.set(k, keep);
    }
    ls.setItem("glint:merged", "1");
  } catch (e) {
    console.error("[glint] loading saved state", e);
  }
}

function acceptDrops() {
  void getCurrentWebview().onDragDropEvent(async (e) => {
    if (e.payload.type !== "drop" || !e.payload.paths.length) return;
    const tracks = await invoke<ImportedTrack[]>("library_import_paths", { paths: e.payload.paths }).catch(() => []);
    if (tracks.length) imported.forEach((cb) => cb(tracks));
  });
}

export async function installBridge() {
  if (!inTauri()) return;
  const bridge = createBridge();
  window.glint = bridge;
  await loadState(bridge);
  acceptDrops();
  if (os !== "windows") dragRegions();
}

function dragRegions() {
  const win = getCurrentWindow();
  window.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.detail > 1 || !(e.target instanceof Element)) return;
    if (e.target.closest("button, a, input, textarea, select, [role=slider], [contenteditable]")) return;
    if (e.target.closest(".drag, .no-drag")?.classList.contains("drag")) quiet(win.startDragging());
  });
}

export function revealWindow() {
  if (inTauri()) quiet(invoke("app_ready"));
}
