import { report, useAccount } from "./account";
import { reportArtistListen } from "./artistCatalog";
import { discordAccounts } from "./discord";
import { useLibrary } from "./library";
import { usePlayer, usePlayhead } from "./player";
import { monthStats, recentPlays, trackIndex } from "./profileStats";
import { useSettings, type ProfileBlock } from "./settings";
import type { Track } from "./types";

const MIN_PLAY = 30;
const https = (u: string | null | undefined) => (u && u.startsWith("https://") ? u : null);

let heard = { id: "", secs: 0, last: 0, sent: false };

function sendPlay(t: Track, secs: number) {
  if (t.kind === "glint" && useAccount.getState().token) void reportArtistListen(t.id, secs).catch(() => {});
  void report("/me/plays", "POST", { id: t.id, title: t.title, artist: t.artist, cover: https(t.cover), seconds: Math.round(secs) });
}

function sendNow() {
  const { playing, duration } = usePlayer.getState();
  const t = usePlayer.getState().current();
  void report(
    "/me/now",
    "PUT",
    t
      ? { title: t.title, artist: t.artist, cover: https(t.cover), duration: duration || t.duration, position: usePlayhead.getState().time, paused: !playing }
      : {},
  );
}

function sendProfile() {
  const lib = useLibrary.getState();
  const byId = trackIndex(lib);
  const stats = monthStats(lib, byId);
  const song = (t: Track) => ({ title: t.title, artist: t.artist, cover: https(t.cover) });
  const { profileLayout, profileSaved, profilePinned } = useSettings.getState();
  const off = new Set(profileLayout?.hidden ?? []);
  const show = <T,>(block: ProfileBlock, list: T[]) => (off.has(block) ? [] : list);
  const picked = profileSaved.map((id) => lib.saved.find((r) => r.id === id)).filter((r) => !!r);
  const pinned = profilePinned.map((id) => lib.playlists.find((p) => p.id === id)).filter((p) => !!p);
  void report("/me/profile", "PUT", {
    secs: Math.round(stats.secs),
    monthly: stats.monthly,
    tracks: show("tracks", stats.tracks.map(song)),
    artists: show("artists", stats.artists.map((a) => ({ name: a.name, cover: https(a.cover) }))),
    recent: show("recent", recentPlays(lib.history, byId).map(({ t, at }) => ({ ...song(t), at }))),
    saved: show("saved", picked.length ? picked : lib.saved.slice(0, 4)).map((r) => ({ title: r.title, cover: https(r.cover), round: r.type === "artist" })),
    playlists: show("playlists", [...pinned, ...lib.playlists.filter((p) => !pinned.includes(p))])
      .filter((p) => !p.private)
      .slice(0, 12)
      .map((p) => ({
        id: p.id,
        name: p.name,
        count: p.trackIds.length,
        cover: https(p.cover) ?? https(p.trackIds.map((id) => byId.get(id)?.cover).find((c) => https(c))),
        tracks: p.trackIds
          .map((id) => byId.get(id))
          .filter((t): t is Track => !!t && t.kind !== "local" && t.kind !== "radio")
          .slice(0, 300)
          .map((t) => ({ id: t.id, kind: t.kind, title: t.title, artist: t.artist, album: t.album, duration: t.duration, cover: https(t.cover), explicit: t.explicit })),
      })),
  });
}

function track(time: number) {
  const t = usePlayer.getState().current();
  if (!t || t.kind === "radio") return;
  if (heard.id !== t.id) heard = { id: t.id, secs: 0, last: time, sent: false };
  const step = time - heard.last;
  heard.last = time;
  if (step > 0 && step < 2 && usePlayer.getState().playing) heard.secs += step;
  if (!heard.sent && heard.secs >= Math.min(MIN_PLAY, (t.duration || MIN_PLAY) / 2)) {
    heard.sent = true;
    sendPlay(t, heard.secs);
  }
}

let nowTimer = 0;
const nowSoon = () => {
  clearTimeout(nowTimer);
  nowTimer = window.setTimeout(sendNow, 800);
};

let discordToken: string | null = null;
let discordId: string | null = null;

const sendDiscord = () => {
  if (localStorage.getItem("glint-discord-unlinked") === "1") return;
  if (discordToken) void report("/me/discord", "POST", { token: discordToken });
  else if (discordId && discordAccounts() === null) void report("/me/discord", "POST", { id: discordId });
};

async function detectDiscord() {
  if (discordToken || discordAccounts() !== null || localStorage.getItem("glint-discord-unlinked") === "1") return;
  const linked = await window.glint?.gate?.status().catch(() => null);
  if (linked?.verified || linked?.authorized) return;
  const status = await window.glint?.discord?.status().catch(() => null);
  if (status?.state !== "connected" || !status.id || status.accounts?.length > 1) {
    if (window.glint?.discord) window.setTimeout(detectDiscord, 20_000);
    return;
  }
  discordId = status.id;
  sendDiscord();
}

let profileTimer = 0;
const profileSoon = () => {
  clearTimeout(profileTimer);
  profileTimer = window.setTimeout(sendProfile, 4000);
};

export function initSync() {
  usePlayhead.subscribe((s) => track(s.time));
  usePlayer.subscribe((s, prev) => {
    if (s.current()?.id !== prev.current()?.id || s.playing !== prev.playing) nowSoon();
  });
  usePlayhead.subscribe((s, prev) => Math.abs(s.time - prev.time) > 3 && nowSoon());
  useLibrary.subscribe(
    (s, prev) =>
      (s.playlists !== prev.playlists || s.history !== prev.history || s.plays !== prev.plays || s.saved !== prev.saved || s.counts !== prev.counts) &&
      profileSoon(),
  );
  useSettings.subscribe(
    (s, prev) => (s.profileLayout !== prev.profileLayout || s.profileSaved !== prev.profileSaved || s.profilePinned !== prev.profilePinned) && profileSoon(),
  );
  useAccount.subscribe((s, prev) => {
    if (s.token === prev.token) return;
    heard = { id: "", secs: 0, last: 0, sent: false };
    if (!s.token) return;
    sendProfile();
    sendNow();
    sendDiscord();
  });
  void detectDiscord();
  window.glint?.gate?.onStatus((s) => {
    if (!s.authorized) {
      discordToken = discordId = null;
      localStorage.setItem("glint-discord-unlinked", "1");
      return;
    }
    if (!s.token) return;
    localStorage.removeItem("glint-discord-unlinked");
    discordToken = s.token;
    sendDiscord();
  });
  window.setInterval(() => usePlayer.getState().playing && sendNow(), 60_000);
  window.addEventListener("beforeunload", () => report("/me/now", "PUT", {}));
  if (useAccount.getState().token) profileSoon();
}
