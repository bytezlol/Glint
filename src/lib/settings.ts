import { NO_TASTE, type Taste } from "./taste";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CollectionRef } from "./library";
import { DEFAULT_CUSTOM, type CustomTheme, type ThemeId } from "./themes";
import { phone } from "../platform/os";

export interface DiscordLook {
  status: "title" | "artist" | "app";
  timeline: boolean;
  artwork: boolean;
  badge: boolean;
  paused: boolean;
  playButton: boolean;
  getButton: boolean;
}

export const DISCORD_LOOK: DiscordLook = { status: "title", timeline: true, artwork: true, badge: true, paused: false, playButton: true, getButton: false };

export type Page = "home" | "search" | "party" | "library" | "liked" | "recent" | "local" | "cached" | "discover" | "radio" | "settings" | "profile" | "admin" | "artist-studio";

export type Route =
  | { page: Page }
  | { page: "item"; id: string; ref?: Omit<CollectionRef, "at"> }
  | { page: "playlist"; id: string }
  | { page: "album"; id: string }
  | { page: "user"; id: string }
  | { page: "artist"; id: string }
  | { page: "artist-release"; id: string }
  | { page: "mix"; id: string };

export type ProfileBlock = "now" | "tracks" | "saved" | "recent" | "artists" | "playlists";

export interface ProfileLayout {
  left: ProfileBlock[];
  right: ProfileBlock[];
  hidden: ProfileBlock[];
}

export const PROFILE_LAYOUT: ProfileLayout = { left: ["now", "tracks", "saved"], right: ["recent", "artists", "playlists"], hidden: [] };

interface Settings {
  route: Route;
  back: Route[];
  forward: Route[];
  onlineLyrics: boolean;
  view: "grid" | "list";
  searchSource: "all" | "youtube" | "soundcloud";

  doubleClick: "play" | "queue";
  startEmpty: boolean;

  welcome: boolean;
  openPlay: "last" | "new" | "off";
  taste: Taste;
  tasteAsked: boolean;
  discord: DiscordLook;
  ytAskSignIn: boolean;
  ytQuality: "high" | "saver";
  theme: ThemeId;
  snowfall: boolean | null;
  sidebar: boolean;
  sidebarHidden: string[];
  sidebarPinned: string[];
  sidebarPinnedOnly: boolean;
  hotkeys: boolean;
  profileLayout: ProfileLayout;
  profileSaved: string[];
  profilePinned: string[];
  signOutDownloads: "ask" | "keep" | "remove";
  hiddenSongs: string[];
  hiddenArtists: string[];
  waveStyle: string;
  nowPanel: boolean;
  custom: CustomTheme;

  openAtLogin: boolean;

  outputDevice: string;
  pauseOnDeviceChange: boolean;

  volumeStep: number;

  profileName: string;
  profileAvatar: string | null;
  set(
    patch: Partial<
      Pick<
        Settings,
        | "doubleClick"
        | "startEmpty"
        | "welcome"
        | "openPlay"
        | "taste"
        | "tasteAsked"
        | "discord"
        | "ytAskSignIn"
        | "ytQuality"
        | "theme"
        | "snowfall"
        | "sidebar"
        | "sidebarHidden"
        | "sidebarPinned"
        | "sidebarPinnedOnly"
        | "hotkeys"
        | "profileLayout"
        | "profileSaved"
        | "profilePinned"
        | "signOutDownloads"
        | "hiddenSongs"
        | "hiddenArtists"
        | "waveStyle"
        | "nowPanel"
        | "custom"
        | "openAtLogin"
        | "outputDevice"
        | "pauseOnDeviceChange"
        | "volumeStep"
        | "profileName"
        | "profileAvatar"
      >
    >,
  ): void;
  go(r: Route): void;

  setPage(p: Page): void;
  goBack(): void;
  goForward(): void;
  setView(v: "grid" | "list"): void;
  setOnlineLyrics(v: boolean): void;
  setSearchSource(v: Settings["searchSource"]): void;
}

const same = (a: Route, b: Route) => a.page === b.page && ("id" in a ? a.id : "") === ("id" in b ? b.id : "");

export const useSettings = create<Settings>()(
  persist(
    (set, get) => ({
      route: { page: "home" },
      back: [],
      forward: [],
      onlineLyrics: true,
      view: "grid",
      searchSource: "all",
      doubleClick: "play",
      startEmpty: false,
      welcome: true,
      openPlay: "off",
      taste: NO_TASTE,
      tasteAsked: false,
      discord: DISCORD_LOOK,
      ytAskSignIn: true,
      ytQuality: phone ? "saver" : "high",
      theme: "amoled",
      snowfall: null,
      sidebar: import.meta.env.VITE_GLINT_PREVIEW === "1",
      sidebarHidden: [],
      sidebarPinned: [],
      sidebarPinnedOnly: false,
      hotkeys: true,
      profileLayout: PROFILE_LAYOUT,
      profileSaved: [],
      profilePinned: [],
      signOutDownloads: "ask",
      hiddenSongs: [],
      hiddenArtists: [],
      waveStyle: "auto",
      nowPanel: true,
      custom: DEFAULT_CUSTOM,
      openAtLogin: true,
      outputDevice: "",
      pauseOnDeviceChange: true,
      volumeStep: 0.05,
      profileName: "",
      profileAvatar: null,
      set: (patch) => set(patch),
      go: (route) => {
        const cur = get().route;
        if (same(cur, route)) return;
        set({ route, back: [...get().back, cur].slice(-50), forward: [] });
      },
      setPage: (page) => get().go({ page }),
      goBack: () => {
        const { back, route, forward } = get();
        const prev = back[back.length - 1];
        if (prev) set({ route: prev, back: back.slice(0, -1), forward: [route, ...forward] });
      },
      goForward: () => {
        const { back, route, forward } = get();
        const nxt = forward[0];
        if (nxt) set({ route: nxt, back: [...back, route], forward: forward.slice(1) });
      },
      setView: (view) => set({ view }),
      setOnlineLyrics: (onlineLyrics) => set({ onlineLyrics }),
      setSearchSource: (searchSource) => set({ searchSource }),
    }),
    {
      name: "glint-settings",
      partialize: (s) => ({
        onlineLyrics: s.onlineLyrics,
        view: s.view,
        searchSource: s.searchSource,
        doubleClick: s.doubleClick,
        startEmpty: s.startEmpty,
        welcome: s.welcome,
        openPlay: s.openPlay,
        taste: s.taste,
        tasteAsked: s.tasteAsked,
        discord: s.discord,
        ytAskSignIn: s.ytAskSignIn,
        ytQuality: s.ytQuality,
        theme: s.theme,
        snowfall: s.snowfall,
        sidebar: s.sidebar,
        sidebarHidden: s.sidebarHidden,
        sidebarPinned: s.sidebarPinned,
        sidebarPinnedOnly: s.sidebarPinnedOnly,
        hotkeys: s.hotkeys,
        profileLayout: s.profileLayout,
        profileSaved: s.profileSaved,
        profilePinned: s.profilePinned,
        signOutDownloads: s.signOutDownloads,
        hiddenSongs: s.hiddenSongs,
        hiddenArtists: s.hiddenArtists,
        waveStyle: s.waveStyle,
        nowPanel: s.nowPanel,
        custom: s.custom,
        openAtLogin: s.openAtLogin,
        outputDevice: s.outputDevice,
        pauseOnDeviceChange: s.pauseOnDeviceChange,
        volumeStep: s.volumeStep,
        profileName: s.profileName,
        profileAvatar: s.profileAvatar,
      }),
    },
  ),
);

export const go = (r: Route) => useSettings.getState().go(r);
