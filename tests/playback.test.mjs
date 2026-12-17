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
const state = player.usePlayer.getState;
const song = (id, artist = id, title = id) => ({ id, artist, title, src: id, kind: "youtube", duration: 180 });
const ids = (tracks = state().queue) => tracks.map((t) => t.id);
const seed = song("seed");
const tick = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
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
