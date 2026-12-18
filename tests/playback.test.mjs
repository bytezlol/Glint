import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createServer } from "vite";

const storage = new Map();
const localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
Object.defineProperty(globalThis, "localStorage", { value: localStorage });
globalThis.window = Object.assign(new EventTarget(), { localStorage, setTimeout, clearTimeout });
globalThis.document = new EventTarget();
const audio = [];
globalThis.Audio = class extends EventTarget {
  currentTime = 0;
  duration = 180;
  constructor() {
    super();
    audio.push(this);
  }
  pause() { this.dispatchEvent(new Event("pause")); }
  load() { this.error = null; }
  async play() { this.dispatchEvent(new Event("playing")); }
};

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const load = (name) => vite.ssrLoadModule(`/src/lib/${name}.ts`);
const player = await load("player");
const { sources } = await load("sources");
const { rankAutoplay } = await load("autoplay");
const { useLibrary } = await load("library");
const { useStats } = await load("stats");
const { useSettings } = await load("settings");
const { useBlocked } = await load("blocked");
const discord = await load("discord");
const state = player.usePlayer.getState;
const song = (id, artist = id, title = id) => ({ id, artist, title, src: id, kind: "youtube", duration: 180 });
const ids = (tracks = state().queue) => tracks.map((t) => t.id);
const seed = song("seed");
const tick = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  delete window.glint;
  audio[0].error = null;
  audio[0].currentTime = 0;
  player.setAutoplay(false);
  for (const store of [player.usePlayer, useLibrary, useStats, useSettings, useBlocked]) store.setState(store.getInitialState(), true);
  storage.clear();
  sources.radio = async () => [];
  sources.search = async () => ({ tracks: [] });
});

test("a single search pick replaces the old queue and skips into its pending radio exactly once", async () => {
  const radio = Promise.withResolvers();
  const requests = [];
  sources.radio = (id) => {
    requests.push(id);
    return radio.promise;
  };
  player.usePlayer.setState({ queue: [song("old")], index: 0, shuffle: "smart", repeat: "one" });
  player.playSong(seed);
  const skip = player.next();
  assert.equal(state().repeat, "off");
  assert.equal(state().shuffle, "off");
  assert.deepEqual(ids(), ["seed"]);
  radio.resolve(["a", "b", "c", "d"].map((id) => song(id)));
  await skip;
  assert.deepEqual(requests, ["seed"]);
  assert.equal(state().current().id, "a");
  assert.ok(state().queue.slice(1).every((t) => t.recommended));
});

test("natural repeat survives, manual Next clears both modes and a queue jump clears repeat", async () => {
  player.setAutoplay(false);
  player.playTracks([seed, song("second")]);
  player.cycleRepeat();
  player.cycleRepeat();
  audio[0].currentTime = 180;
  audio[0].dispatchEvent(new Event("ended"));
  assert.equal(audio[0].currentTime, 0);
  assert.equal(state().repeat, "one");
  await player.next();
  assert.equal(state().current().id, "second");
  assert.equal(state().repeat, "off");
  player.cycleRepeat();
  audio[0].dispatchEvent(new Event("ended"));
  assert.equal(state().index, 0);
  assert.equal(state().repeat, "all");
  await player.next();
  assert.equal(state().repeat, "off");
  player.cycleRepeat();
  player.playAt(0);
  assert.equal(state().repeat, "off");
});

test("a late radio response cannot advance a different selection or override disabled autoplay", async () => {
  const old = Promise.withResolvers();
  const fresh = Promise.withResolvers();
  sources.radio = (id) => id === "seed" ? old.promise : fresh.promise;
  player.playSong(seed);
  const skip = player.next();
  player.playSong(song("other"));
  old.resolve([song("stale")]);
  await skip;
  assert.deepEqual(ids(), ["other"]);
  player.setAutoplay(false);
  fresh.resolve([song("disabled")]);
  await tick();
  assert.deepEqual(ids(), ["other"]);
});

test("Play next takes priority and a paused player stays paused while recommendations arrive", async () => {
  const radio = Promise.withResolvers();
  sources.radio = () => radio.promise;
  player.playSong(seed);
  const skip = player.next();
  player.playNext(song("manual"));
  player.pause();
  radio.resolve([song("a"), song("manual")]);
  await skip;
  assert.deepEqual(ids(), ["seed", "manual", "a"]);
  assert.equal(state().index, 0);
  assert.equal(state().playing, false);
});

test("likes, playlists and qualified listens boost related artists, quick starts do not", () => {
  const remote = { a: song("a", "Liked"), b: song("b", "Saved"), c: song("c", "Heard"), d: song("d", "Skipped") };
  useLibrary.setState({ remote, liked: ["a"], playlists: [{ trackIds: ["b"] }], counts: { d: 5 } });
  useStats.setState({ years: { [new Date().getFullYear()]: { tracks: { c: { plays: 4 }, d: { plays: 0 } } } } });
  const candidates = [song("unknown"), song("skip", "Skipped"), song("like", "Liked"), song("save", "Saved"), song("play", "Heard")];
  assert.deepEqual(new Set(ids(rankAutoplay(seed, candidates, [seed])).slice(0, 3)), new Set(["like", "save", "play"]));
  useSettings.setState({ taste: { ...useSettings.getState().taste, discovery: "new" } });
  assert.equal(rankAutoplay(seed, candidates.slice().reverse(), [seed])[0].id, "skip");
});

test("radio filters hidden, blocked, duplicate and unwanted versions, spaces artists and cools recent plays", () => {
  useSettings.setState({ hiddenArtists: ["hidden"], hiddenSongs: ["hide"], taste: { ...useSettings.getState().taste, versions: ["slowed"] } });
  useBlocked.setState({ ids: new Set(["blocked"]) });
  useLibrary.setState({ history: [{ id: "heard" }], remote: { heard: song("heard") } });
  const picks = rankAutoplay(seed, [
    song("heard"), song("hide"), song("h", "Hidden"), song("blocked"), song("alternate", "Seed", "Seed (Audio)"),
    song("no", "Others", "Song (Remix)"), song("a", "A"), song("a", "Different"), song("b", "A"), song("c", "A"), song("d", "D"),
  ], [seed]);
  assert.deepEqual(ids(picks), ["a", "d", "b", "heard"]);
});

test("an empty SoundCloud radio falls back to songs by the same artist only", async () => {
  sources.radio = async () => { throw new Error("unavailable"); };
  sources.search = async (name, source) => ({ tracks: [song("wrong"), { ...song("match", name), source }] });
  player.playSong({ ...seed, kind: "soundcloud" });
  await tick();
  assert.deepEqual(ids(), ["seed", "match"]);
  assert.equal(state().queue[1].kind, "soundcloud");
});

test("refills stay anchored to the search pick and favor songs related to both tracks", async () => {
  const first = Array.from({ length: 8 }, (_, i) => song(`r${i}`));
  const requests = [];
  sources.radio = async (id) => {
    requests.push(id);
    if (requests.length === 1) return first;
    return [song(id === "seed" ? "original" : "current"), song("both"), first[0]];
  };
  player.playSong(seed);
  await tick();
  for (let i = 0; i < 6; i++) await player.next();
  await tick();
  assert.deepEqual(requests, ["seed", "seed", "r5"]);
  assert.deepEqual(ids().slice(9), ["both", "original", "current"]);
});

test("an explicit playlist plays in order and autoplay off stops at the end", async () => {
  let requests = 0;
  sources.radio = async () => { requests++; return [song("unexpected")]; };
  player.setAutoplay(false);
  player.playTracks([seed, song("second"), song("last")]);
  await player.next(true);
  assert.equal(state().current().id, "second");
  await player.next(true);
  await player.next(true);
  assert.equal(state().current().id, "last");
  assert.equal(state().playing, false);
  assert.equal(requests, 0);
});

const streamed = (id) => ({ ...song(id), src: `glint-media://stream/${encodeURIComponent(id)}` });
const failed = async () => {
  audio[0].dispatchEvent(new Event("error"));
  await tick();
};

test("a cold first play retries in place without prefetching or consuming the queue", async (t) => {
  const pending = [];
  window.glint = { sources: {
    why: async () => "Network timed out",
    prefetch: (id) => pending.push("download " + id),
    warm: (id) => pending.push("prepare " + id),
  } };
  const play = t.mock.method(audio[0], "play", async () => {});
  player.setAutoplay(false);
  player.playTracks([streamed("sc:1"), streamed("sc:2"), streamed("sc:3")]);
  await failed();
  assert.match(audio[0].src, /restart=1/);
  assert.equal(state().index, 0);
  await failed();
  assert.match(state().error, /retry/);
  assert.equal(state().index, 0);
  assert.deepEqual(pending, []);
  assert.deepEqual(useLibrary.getState().history, []);
  play.mock.restore();
  player.play();
  assert.deepEqual(pending, ["download sc:2", "prepare sc:3"]);
  assert.equal(state().current().id, "sc:1");
  assert.equal(state().playing, true);
});

test("a short preview ending retries the full recording before advancing", async (t) => {
  player.setAutoplay(false);
  window.glint = { sources: { why: async () => null, prefetch() {} } };
  t.after(() => { audio[0].duration = 180; });
  player.playTracks([streamed("sc:4"), streamed("sc:5")]);
  audio[0].currentTime = audio[0].duration = 30;
  audio[0].dispatchEvent(new Event("ended"));
  await tick();
  assert.equal(state().index, 0);
  assert.match(audio[0].src, /recovery=1/);
  audio[0].duration = 180;
  audio[0].dispatchEvent(new Event("loadedmetadata"));
  audio[0].dispatchEvent(new Event("ended"));
  assert.equal(state().index, 1);
});

test("an autoplay permission error waits for Play on the same song", async (t) => {
  player.setAutoplay(false);
  t.mock.method(audio[0], "play", async () => { throw new DOMException("User action required", "NotAllowedError"); });
  player.playTracks([streamed("sc:4"), streamed("sc:5")]);
  await tick();
  assert.equal(state().index, 0);
  assert.equal(state().buffering, false);
  assert.match(state().error, /Press Play/);
});

test("Home has playable artists without any setup, history or artist lookup", async () => {
  const { homeArtists } = await load("artists");
  const artists = homeArtists([], []);
  assert.ok(artists.length >= 5);
  assert.ok(artists.every((a) => /^UC[\w-]{22}$/.test(a.id) && a.cover && a.title && a.type === "artist"));
  const picks = homeArtists([{ name: artists[3].title }], [artists[0].title.toLowerCase()]);
  assert.equal(picks[0].id, artists[3].id);
  assert.ok(!picks.some((a) => a.id === artists[0].id));
  assert.equal(new Set(ids(picks)).size, picks.length);
});

test("Radio renders cached stations on first paint and requests medium artwork", async (t) => {
  const { fetchStations, useStations } = await load("radio");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const channels = [{ title: "Test Station", id: "test", genre: "indie", largeimage: "medium", xlimage: "huge" }];
  t.mock.method(globalThis, "fetch", async () => Response.json({ channels }));
  const stations = await fetchStations();
  assert.equal(stations[0].image, "medium");
  localStorage.setItem("glint-q:radio:somafm:stations", JSON.stringify(stations));
  const view = () => useStations().stations?.[0]?.title ?? "Loading";
  assert.equal(renderToStaticMarkup(createElement(view)), "Test Station");
});

test("artwork prepares two images at a time, skips duplicates and pauses when hidden", async (t) => {
  const { preloadArtwork, artworkReady, artworkDecoded } = await load("artwork");
  const requests = [];
  const idle = [];
  window.requestIdleCallback = (fn) => idle.push(fn);
  globalThis.Image = class {
    naturalWidth = 1024;
    naturalHeight = 1024;
    decode() {
      const { promise, resolve, reject } = Promise.withResolvers();
      requests.push({ src: this.src, priority: this.fetchPriority, resolve, reject });
      return promise;
    }
  };
  t.after(() => {
    delete window.requestIdleCallback;
    delete globalThis.Image;
    delete document.hidden;
  });
  const urls = Array.from({ length: 6 }, (_, i) => `https://api.somafm.com/logos/${i}.png`);
  document.hidden = true;
  preloadArtwork([null, "https://example.com/image.jpg", urls[0], ...urls]);
  assert.equal(idle.length, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  idle.shift()();
  assert.deepEqual(requests.map((r) => r.src), urls.slice(0, 2));
  assert.ok(requests.every((r) => r.priority === "low"));
  preloadArtwork([urls[0], urls[4]], true);
  requests[0].resolve();
  await tick();
  idle.shift()();
  assert.equal(requests[2].src, urls[4]);
  assert.equal(artworkReady(urls[0]), true);
  requests[1].reject(new Error("Unavailable"));
  requests[2].resolve();
  await tick();
  assert.equal(artworkReady(urls[1]), false);
  preloadArtwork([urls[0], urls[1]]);
  while (idle.length) {
    idle.shift()();
    requests.forEach((request) => request.resolve());
    await tick();
  }
  assert.equal(requests.length, 7);
  assert.ok(urls.every(artworkReady));
  assert.equal(urls.filter(artworkDecoded).length, 4);
});

test("prefetch and playback keep the same matching details even when the catalog is unavailable", async () => {
  const calls = [];
  window.glint = { sources: { prefetch: (...args) => calls.push(args) } };
  player.setAutoplay(false);
  const track = { ...streamed("sc:123"), title: "Test? & ++", artists: [{ name: "Artist / 音楽" }] };
  player.playTracks([seed, track]);
  assert.equal(calls[0][0], track.id);
  const query = new URLSearchParams(calls[0][1]);
  assert.equal(query.get("artist"), track.artists[0].name);
  assert.equal(query.get("title"), track.title);
  assert.equal(query.get("duration"), "180");
  await player.next();
  assert.equal(audio[0].src, track.src + "?" + calls[0][1]);
});

test("a decoder error retries the track once and resumes at its previous position", async () => {
  window.glint = { sources: { why: async () => null, prefetch() {} } };
  player.setAutoplay(false);
  player.playTracks([streamed("sc:1"), streamed("sc:2")]);
  audio[0].currentTime = 32;
  await failed();
  assert.equal(state().index, 0);
  assert.match(audio[0].src, /recovery=1/);
  audio[0].currentTime = 0;
  audio[0].dispatchEvent(new Event("loadedmetadata"));
  assert.equal(audio[0].currentTime, 32);
  await failed();
  assert.equal(state().index, 1);
  assert.doesNotMatch(audio[0].src, /recovery/);
});

test("a failed final track waits for pending radio and skips just the unavailable recording", async () => {
  window.glint = { sources: { why: async () => "Unavailable", prefetch() {} } };
  const radio = Promise.withResolvers();
  sources.radio = () => radio.promise;
  player.playSong(seed);
  await failed();
  assert.equal(state().buffering, true);
  radio.resolve([song("next")]);
  await tick();
  assert.equal(state().current().id, "next");
  assert.equal(state().playing, true);
});

test("pausing or choosing another song cancels a late playback failure", async () => {
  const reason = Promise.withResolvers();
  window.glint = { sources: { why: () => reason.promise, prefetch() {} } };
  player.setAutoplay(false);
  player.playTracks([seed, song("skip")]);
  await failed();
  player.pause();
  reason.resolve("Unavailable");
  await tick();
  assert.equal(state().index, 0);
  assert.equal(state().playing, false);
  player.play();
  audio[0].dispatchEvent(new Event("error"));
  player.playSong(song("picked"));
  await tick();
  assert.equal(state().current().id, "picked");
  assert.equal(state().error, null);
});

test("consecutive failures stop before draining the queue and Play retries in place", async () => {
  window.glint = { sources: { why: async () => "Unavailable", prefetch() {}, warm() {} } };
  player.setAutoplay(false);
  player.playTracks([seed, song("a"), song("b"), song("c"), song("d")]);
  for (let i = 0; i < 3; i++) await failed();
  assert.equal(state().index, 2);
  assert.match(state().error, /retry/);
  assert.equal(state().playing, false);
  audio[0].error = { code: 4 };
  player.play();
  assert.equal(state().current().id, "b");
  assert.equal(state().playing, true);
  assert.equal(state().error, null);
});

test("radio checks the other catalog when the seed provider also fails artist search", async () => {
  sources.search = async (name, source) => {
    if (source === "youtube") throw Error("offline");
    return { tracks: [{ ...song("sc:7", name), source }] };
  };
  player.playSong(seed);
  await tick();
  assert.deepEqual(ids(), ["seed", "sc:7"]);
});

test("Discord selection survives refresh and sign-out clears sharing until accounts are selected again", async () => {
  const calls = [];
  window.glint = {
    gate: { logout: async () => calls.push("logout") },
    discord: { setEnabled: (...args) => calls.push(args), setSong() {} },
  };
  assert.equal(discord.discordAccounts(), null);
  discord.selectDiscordAccounts(["first", "second", "first"]);
  discord.refreshDiscord();
  assert.deepEqual(calls.pop(), [true, ["first", "second"], true]);
  discord.selectDiscordAccounts(["second"]);
  assert.deepEqual(calls.pop(), [true, ["second"]]);
  await discord.signOutDiscord();
  assert.deepEqual(calls.slice(-2), ["logout", [false, []]]);
  assert.equal(discord.discordOn(), false);
  assert.deepEqual(discord.discordAccounts(), []);
  assert.equal(localStorage.getItem("glint-discord-unlinked"), "1");
  discord.setDiscordOn(true);
  assert.deepEqual(calls.pop(), [true, []]);
});

test("numbered playlist defaults, private sidebar pins and shortcut preferences survive updates", async () => {
  const { playlistArt } = await load("collectionArt");
  const { sidebarPin } = await vite.ssrLoadModule("/src/lib/menus.tsx");
  const custom = "https://example.com/art.png";
  assert.equal(playlistArt(custom), custom);
  assert.match(playlistArt(null), /playlist\.svg|data:image\/svg/);
  const lib = useLibrary.getState();
  const id = lib.createPlaylist("");
  lib.createPlaylist("");
  assert.deepEqual(useLibrary.getState().playlists.map((p) => p.name), ["My Playlist #1", "My Playlist #2"]);
  lib.updatePlaylist(id, { private: true });
  useSettings.getState().set({ sidebarHidden: ["local", id], sidebarPinnedOnly: true });
  sidebarPin(id).run();
  const saved = JSON.parse(localStorage.getItem("glint-settings")).state;
  assert.ok(saved.sidebarPinnedOnly);
  assert.deepEqual(saved.sidebarHidden, ["local"]);
  assert.deepEqual(saved.sidebarPinned, [id]);
  assert.deepEqual(saved.profilePinned, []);
  assert.ok(useLibrary.getState().playlists[0].private);
  sidebarPin(id).run();
  assert.deepEqual(useSettings.getState().sidebarPinned, []);
  sidebarPin(id).run();
  lib.removePlaylist(id);
  assert.deepEqual(useSettings.getState().sidebarPinned, []);
});

test("theme reveals use the click or keyboard origin, and the last selection wins", async (t) => {
  const { selectTheme } = await load("themeTransition");
  const vars = new Map();
  const transitions = [];
  const root = document.documentElement = {
    dataset: {},
    style: { setProperty: (k, v) => vars.set(k, v), removeProperty: (k) => vars.delete(k) },
  };
  window.innerWidth = 1000;
  window.innerHeight = 800;
  window.matchMedia = () => ({ matches: false });
  document.startViewTransition = (update) => {
    const { promise: finished, resolve } = Promise.withResolvers();
    const transition = { update, ready: Promise.resolve(), finished, skipTransition: resolve };
    transitions.push(transition);
    return transition;
  };
  t.after(() => {
    delete document.startViewTransition;
    delete document.documentElement;
    delete window.innerWidth;
    delete window.innerHeight;
    delete window.matchMedia;
  });
  const currentTarget = { getBoundingClientRect: () => ({ left: 20, top: 50, width: 80, height: 60 }) };
  const click = { currentTarget, detail: 1, clientX: 100, clientY: 620 };
  selectTheme("white", click);
  transitions[0].update();
  assert.equal(useSettings.getState().theme, "white");
  assert.equal(vars.get("--theme-origin"), "100px 620px");
  assert.ok(parseFloat(vars.get("--theme-radius")) >= Math.hypot(900, 620));
  selectTheme("sunset", click);
  selectTheme("ocean", { currentTarget, detail: 0 });
  transitions[2].update();
  transitions[1].update();
  await tick();
  assert.equal(useSettings.getState().theme, "ocean");
  assert.equal(vars.get("--theme-origin"), "60px 80px");
  assert.equal(root.dataset.themeReveal, "");
  transitions[2].skipTransition();
  await tick();
  assert.equal(root.dataset.themeReveal, undefined);
  assert.equal(vars.size, 0);
  window.matchMedia = () => ({ matches: true });
  selectTheme("rose", click);
  assert.equal(useSettings.getState().theme, "rose");
  assert.equal(transitions.length, 3);
  delete document.startViewTransition;
  selectTheme("glint", click);
  assert.equal(useSettings.getState().theme, "glint");
});

test("My Wave responds to time and audio levels within the canvas", async () => {
  const { drawWaveDots } = await vite.ssrLoadModule("/src/components/WaveDots.tsx");
  const frame = (time, bass, energy) => {
    const points = [];
    drawWaveDots({
      clearRect() {}, beginPath() {}, moveTo() {}, fill() {},
      arc(x, y, radius) {
        assert.ok(radius > 0 && x > radius && x + radius < 480 && y > radius && y + radius < 252);
        points.push(radius);
      },
    }, time, bass, energy);
    return points;
  };
  const start = frame(0);
  assert.ok(start.length > 1000);
  assert.notDeepEqual(frame(1.5), start);
  assert.notDeepEqual(frame(0, 1, 0), start);
  assert.notDeepEqual(frame(0, 0, 1), start);
  for (let t = 0; t < 10; t += 0.5) frame(t, 1, 1);
});

const movie = { ...streamed("yt:abcdefghijk"), title: "Daybreak (Official Video)", artist: "Example", musicVideo: true };

function videoSession() {
  const calls = [];
  const session = player.connectVideo({
    play: () => calls.push("play"),
    pause: () => calls.push("pause"),
    stop: () => calls.push("stop"),
    seek: (time) => calls.push(["seek", time]),
    volume: (level) => calls.push(["volume", level]),
  });
  return { calls, session };
}

test("Discord account login asks for the second factor and stops polling after cancellation", async (t) => {
  const { signInWith, useAccount } = await load("account");
  const opened = [];
  window.open = (url) => opened.push(new URL(url));
  t.after(() => { delete window.open; });
  const twofa = { ticket: "sample", methods: ["app"], email: null };
  const poll = t.mock.method(globalThis, "fetch", async () => Response.json({ twofa }));
  const result = await signInWith("discord", new AbortController().signal);
  assert.deepEqual(result, twofa);
  assert.equal(useAccount.getState().token, null);
  assert.equal(opened[0].pathname, "/auth/oauth/discord");
  const [url, options] = poll.mock.calls[0].arguments;
  assert.equal(new URL(url).pathname, "/auth/oauth/poll");
  assert.deepEqual(JSON.parse(options.body), { nonce: opened[0].searchParams.get("nonce"), twofa: true });
  const cancelled = new AbortController();
  const waiting = signInWith("discord", cancelled.signal);
  await tick();
  cancelled.abort();
  await assert.rejects(waiting, { name: "AbortError" });
  assert.equal(poll.mock.callCount(), 1);
});

test("video matching prefers the official version and rejects wrong artists, remixes and invalid IDs", async () => {
  const { matchingVideo, hasVideo, videoQuality } = await load("video");
  const original = { ...streamed("yt:12345678901"), title: "Daybreak", artist: "Example" };
  const wrong = [{ ...movie, artist: "Another" }, { ...movie, title: "Daybreak (Remix)" }, { ...movie, id: "yt:bad" }, { ...movie, duration: 360 }];
  assert.equal(matchingVideo(original, wrong), undefined);
  assert.equal(matchingVideo(original, [...wrong, { ...original, musicVideo: true }, movie]), movie);
  assert.ok(hasVideo({ ...movie, musicVideo: undefined }));
  assert.ok(hasVideo({ kind: "local", path: "C:/Music/Daybreak.MP4" }));
  assert.ok(!hasVideo({ ...movie, kind: "soundcloud" }));
  assert.equal(videoQuality("hd2160"), "4K");
  assert.equal(videoQuality("highres"), "Auto");
});

test("audio and video share position, controls and queue without double counting a play", async () => {
  const audioTrack = audio[0];
  audioTrack.readyState = 4;
  player.playTracks([movie, seed], 0);
  audioTrack.currentTime = 31;
  await player.watchVideo(movie);
  const { calls, session } = videoSession();
  assert.equal(session.time, 31);
  assert.equal(session.playing, true);
  session.state(1);
  session.progress(36, 185);
  audioTrack.dispatchEvent(new Event("pause"));
  audioTrack.dispatchEvent(new Event("timeupdate"));
  audioTrack.dispatchEvent(new Event("ended"));
  assert.equal(state().playing, true);
  assert.equal(state().duration, 185);
  assert.equal(player.getTime(), 36);
  player.seek(80);
  player.setVolume(0.5);
  session.volumeChange(36, false);
  assert.equal(state().volume, 0.6);
  session.volumeChange(36, true);
  assert.equal(state().muted, true);
  player.pause();
  session.state(2);
  assert.deepEqual(calls, [["seek", 80], ["volume", 0.25], "pause"]);
  player.switchToAudio();
  session.disconnect();
  assert.equal(calls.filter((s) => s === "stop").length, 1);
  assert.equal(state().video, null);
  assert.equal(state().playing, false);
  assert.equal(audioTrack.currentTime, 80);
  session.volumeChange(100, false);
  assert.equal(audioTrack.volume, 0);
  player.toggleMute();
  assert.equal(audioTrack.volume, 0.36);
  assert.deepEqual(ids(), [movie.id, seed.id]);
  player.play();
  assert.equal(useLibrary.getState().history.filter((h) => h.id === movie.id).length, 1);
  delete audioTrack.readyState;
});

test("switching songs cancels pending video lookups and ignores old video events", async () => {
  const pending = Promise.withResolvers();
  sources.search = () => pending.promise;
  const original = { ...streamed("yt:12345678901"), title: "Daybreak", artist: "Example" };
  player.playSong(original);
  const search = player.watchVideo(original);
  assert.ok(state().findingVideo);
  player.playTracks([movie, seed]);
  pending.resolve({ tracks: [{ ...movie, source: "youtube" }] });
  await search;
  assert.equal(state().findingVideo, false);
  assert.equal(state().video, null);
  await player.watchVideo(movie);
  const { session } = videoSession();
  session.state(1);
  session.state(0);
  await tick();
  session.state(2);
  session.progress(400, 900);
  session.fail("Stale");
  assert.equal(state().video, null);
  assert.equal(state().current().id, seed.id);
  assert.ok(state().playing);
  assert.equal(state().notice, null);
  assert.equal(state().duration, 180);
});

test("a failed video returns to audio at the last video position", async () => {
  await player.watchVideo(movie);
  const { session } = videoSession();
  session.state(1);
  session.progress(49, 180);
  session.fail("Video unavailable");
  audio[0].dispatchEvent(new Event("loadedmetadata"));
  assert.equal(state().notice, "Video unavailable");
  assert.equal(state().video, null);
  assert.equal(player.getTime(), 49);
  assert.equal(state().current().id, movie.id);
  assert.equal(state().playing, true);
});

test("lyric overlay respects timestamp boundaries, blanks and backward seeks", async () => {
  const { activeLyric, parseLrc } = await load("lyrics");
  const lines = parseLrc("[00:02.30]One\n[00:04.00]\n[00:05.00]Two");
  assert.equal(activeLyric(lines, 1), -1);
  assert.equal(activeLyric(lines, 5), 2);
  assert.equal(activeLyric(lines, 4), 1);
  assert.equal(activeLyric(lines, 2.3), 0);
  assert.equal(activeLyric([], 5), -1);
});

test("a paused startup keeps its position and waits for Play to fetch audio", async () => {
  const queue = [streamed("sc:8"), streamed("sc:9")];
  localStorage.setItem("glint-queue", JSON.stringify({ queue, index: 0 }));
  localStorage.setItem("glint-queue-time", "65");
  const index = audio.length;
  const restored = await vite.ssrLoadModule("/src/lib/player.ts?restored");
  const el = audio[index];
  assert.equal(el.preload, "none");
  assert.equal(restored.usePlayer.getState().playing, false);
  el.dispatchEvent(new Event("timeupdate"));
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(localStorage.getItem("glint-queue-time"), "65");
  restored.play();
  assert.equal(el.preload, "auto");
  el.dispatchEvent(new Event("loadedmetadata"));
  assert.equal(el.currentTime, 65);
});
