import { create } from "zustand";
import { songRadio } from "./autoplay";
import { wanted } from "./hidden";
import type { Track } from "./types";
import { recommend, rememberPlayed, smartOrder } from "./smart";
import { useLibrary } from "./library";
import { isStreamed, sources, streamQuery, toTrack } from "./sources";
import { canWatch, hasVideo, matchingVideo, type VideoDriver } from "./video";
import { createSpatial, type Spatial } from "./spatial";
import { createEffects, applySpeed, onTrackChange, useFx } from "./effects";
import { useSettings } from "./settings";
import { media } from "./media";
import { openYoutubeSignIn, useYoutube } from "../components/YoutubeSignIn";
import { allowed, isBlocked } from "./blocked";
import { buildWave } from "./wave";
import { recording } from "./taste";
import { phone } from "../platform/os";

type Repeat = "off" | "all" | "one";
export type ShuffleMode = "off" | "on" | "smart";

interface PlayerState {
  queue: Track[];
  wave: boolean;
  index: number;
  playing: boolean;
  buffering: boolean;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: ShuffleMode;
  repeat: Repeat;

  spatial: boolean;
  error: string | null;

  notice: string | null;
  nowPlayingOpen: boolean;
  video: Track | null;
  findingVideo: boolean;
  current(): Track | null;
}

export const usePlayer = create<PlayerState>()((_set, get) => ({
  queue: [],
  wave: false,
  index: -1,
  playing: false,
  buffering: false,
  duration: 0,
  volume: Number(localStorage.getItem("glint-volume") ?? 0.8),
  muted: false,
  shuffle: (localStorage.getItem("glint-shuffle") as ShuffleMode) ?? "off",
  repeat: "off",
  spatial: localStorage.getItem("glint-3d") === "1",
  error: null,
  notice: null,
  nowPlayingOpen: false,
  video: null,
  findingVideo: false,
  current: () => get().queue[get().index] ?? null,
}));

const set = usePlayer.setState;
const get = usePlayer.getState;

export const usePlayhead = create<{ time: number }>(() => ({ time: 0 }));
const setTime = (time: number) => usePlayhead.setState({ time });

const local = new Audio();
local.crossOrigin = "anonymous";
local.preload = "auto";
const stream = new Audio();
stream.preload = "none";
const els = [local, stream];
const el = () => (get().current()?.kind === "radio" ? stream : local);

let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let freq: Uint8Array<ArrayBuffer> | null = null;
let space: Spatial | null = null;
const shaped = () => {
  const s = useFx.getState();
  return s.eqOn || s.reverb || s.pitch !== 0;
};

if (phone) {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  useFx.subscribe(() => {
    if (!shaped() || ctx || get().current()?.kind === "radio") return;
    ensureGraph();
    if (get().playing) play();
  });
}

function ensureGraph() {
  if (ctx || (phone && !shaped())) return;
  try {
    ctx = new AudioContext();
    const src = ctx.createMediaElementSource(local);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    freq = new Uint8Array(analyser.frequencyBinCount);
    space = createSpatial(ctx);
    space.set(get().spatial);

    const fx = createEffects(ctx, local);
    src.connect(fx.input);
    fx.output.connect(space.input);
    void setOutputDevice(useSettings.getState().outputDevice);
    space.output.connect(analyser).connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

export function getLevels() {
  const s = get();
  if (!s.playing) return { bass: 0, energy: 0 };
  if (s.current()?.kind === "radio" || !analyser || !freq) {
    const t = performance.now() / 1000;
    const v = 0.35 + 0.15 * Math.sin(t * 2.1) * Math.sin(t * 0.7);
    return { bass: v, energy: v * 0.8 };
  }
  analyser.getByteFrequencyData(freq);
  let b = 0;
  for (let i = 0; i < 8; i++) b += freq[i];
  let e = 0;
  for (let i = 0; i < freq.length; i++) e += freq[i];
  return { bass: b / (8 * 255), energy: e / (freq.length * 255) };
}

export const getTime = () => get().video ? usePlayhead.getState().time : resumeAt || el().currentTime;

export const getRate = () => get().video ? 1 : el().playbackRate;

interface PartySong {
  track: Track;
  playing: boolean;
  position: number;
  rate: number;
  received: number;
}

let previous: (Pick<PlayerState, "queue" | "index" | "shuffle" | "repeat" | "wave"> & { time: number }) | null = null;
let following: PartySong | null = null;
let locallyPaused = false;

export function playerNotice(notice: string) {
  set({ notice });
  setTimeout(() => get().notice === notice && set({ notice: null }), 3500);
}

function listener() {
  if (!previous) return false;
  playerNotice("The party host chooses the music. Leave the party to play your own queue.");
  return true;
}

function alignParty() {
  if (!following || !previous || local.readyState < 1) return;
  const { position, rate, received, playing } = following;
  const target = position + (playing ? (performance.now() - received) * rate / 1000 : 0);
  if (local.playbackRate !== rate) local.playbackRate = rate;
  if (Math.abs(local.currentTime - target) > (playing ? 0.75 : 0.1))
    local.currentTime = Math.min(target, local.duration || target);
}
local.addEventListener("loadedmetadata", alignParty);
local.addEventListener("playing", alignParty);
local.addEventListener("ratechange", alignParty);
export function onTransportChange(fn: () => void) {
  local.addEventListener("seeked", fn);
  local.addEventListener("ratechange", fn);
}

export function followParty(song: PartySong | null) {
  const { queue, index, shuffle, repeat, wave } = get();
  const entering = !previous;
  previous ??= { queue, index, shuffle, repeat, wave, time: getTime() };
  const changed = entering || song?.track.id !== following?.track.id;
  following = song;
  if (changed) {
    detachVideo();
    for (const a of els) a.pause();
    waitingForSignIn = null;
    set({ wave: false, queue: song ? [song.track] : [], index: song ? 0 : -1, shuffle: "off", repeat: "off",
      duration: 0, buffering: false, playing: false, error: null });
    setTime(0);
    if (!song) return;
    load(false);
    local.preload = "auto";
  }
  if (!song) return;
  alignParty();
  if (!song.playing || locallyPaused) {
    local.pause();
    set({ buffering: false });
  } else if (local.paused && !local.error) {
    startAudio();
  }
}

export function stopFollowing(promoted = false) {
  if (!previous) return;
  const { time, ...saved } = previous;
  previous = following = null;
  locallyPaused = false;
  if (promoted) {
    applySpeed(local);
    set({ queue: [...get().queue] });
    void autoplayFill();
    return;
  }
  local.pause();
  set({ ...saved, playing: false, buffering: false, error: null, duration: 0 });
  load(false);
  if (saved.index >= 0 && saved.queue[saved.index]?.kind !== "radio") local.currentTime = time;
  setTime(time);
}

export function getHeardTime() {
  if (get().video) return getTime();
  const a = el();
  const lag = ctx && a === local ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0;
  return Math.max(0, a.currentTime - Math.min(lag, 0.5) * a.playbackRate);
}

function applyVolume() {
  const { volume, muted } = get();
  videoDriver?.volume(muted ? 0 : volume * volume);
  for (const a of els) a.volume = muted ? 0 : volume * volume;
}
let videoDriver: VideoDriver | null = null;
let videoRequest = 0;
applyVolume();

let hiddenSaved = 0;
let failedInRow = 0;
let playRequested = false;
let recorded = false;
let recovering = false;
let resumeAt = 0;
let automatic = false;

function detachVideo() {
  videoRequest++;
  const driver = videoDriver;
  videoDriver = null;
  driver?.stop();
  if (get().video || get().findingVideo) set({ video: null, findingVideo: false });
}

export async function watchVideo(track: Track) {
  if (!canWatch(track) || listener() || isBlocked(track.id)) return;
  if (get().video?.id === track.id) return;
  const ticket = ++videoRequest;
  let video: Track | undefined = track;
  if (!hasVideo(track)) {
    set({ findingVideo: true });
    try {
      const results = await sources.search(`${track.artist} ${track.title} official music video`, "youtube");
      video = matchingVideo(track, allowed(results.tracks.map(toTrack)));
    } catch {
      video = undefined;
    }
    if (ticket !== videoRequest) return;
    set({ findingVideo: false });
    if (!video) return playerNotice("No matching music video found. Try the Videos tab in Search.");
    if (get().video?.id === video.id) return;
  }
  const same = get().current()?.id === track.id;
  const time = same ? getTime() : 0;
  const playing = !same || get().playing || playRequested || !!get().error;
  if (!same) {
    set({ queue: [track], index: 0, wave: false, repeat: "off" });
    load(false);
  } else detachVideo();
  transport++;
  waitingForSignIn = null;
  playRequested = playing;
  resumeAt = 0;
  set({ video, nowPlayingOpen: false, playing: false, buffering: playing, error: null, notice: null, duration: video.duration || track.duration });
  el().pause();
  setTime(time);
  if (playing) {
    smartFill();
    autoplayFill();
  }
}

export function switchToAudio() {
  if (!get().video) {
    detachVideo();
    return;
  }
  const time = getTime();
  const playing = playRequested;
  const audio = el();
  detachVideo();
  transport++;
  const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : get().current()?.duration || 0;
  const position = duration && time >= duration ? 0 : time;
  if (audio.error) audio.load();
  if (audio.readyState >= 1) audio.currentTime = position;
  else resumeAt = position;
  setTime(position);
  set({ duration, playing: false, buffering: playing });
  if (playing) play();
  else syncPosition("paused");
}

export function connectVideo(driver: VideoDriver) {
  videoDriver = driver;
  const { muted, volume } = get();
  return {
    time: getTime(),
    playing: playRequested,
    volume: muted ? 0 : volume * volume,
    disconnect() {
      if (videoDriver !== driver) return;
      videoDriver = null;
      driver.stop();
    },
    progress(time: number, duration: number) {
      if (videoDriver !== driver) return;
      if (Number.isFinite(duration) && duration > 0 && duration !== get().duration) set({ duration });
      if (Number.isFinite(time) && time >= 0) setTime(time);
    },
    volumeChange(percent: number, muted: boolean) {
      if (videoDriver !== driver || !Number.isFinite(percent) || percent < 0 || percent > 100 || typeof muted !== "boolean") return;
      const prev = get();
      const sameLevel = Math.max(1, Math.round(prev.volume ** 2 * 100)) === percent && prev.volume > 0;
      const volume = muted || sameLevel ? prev.volume : Math.sqrt(percent / 100);
      if (prev.volume === volume && (prev.muted === muted || volume === 0)) return;
      set({ volume, muted });
      if (volume !== prev.volume) localStorage.setItem("glint-volume", String(volume));
      for (const a of els) a.volume = muted ? 0 : volume ** 2;
    },
    state(state: number) {
      if (videoDriver !== driver) return;
      if (state === 3) set({ buffering: true });
      if (state === 1 || state === 2) {
        playRequested = state === 1;
        set({ playing: playRequested, buffering: false });
        if (playRequested) {
          failedInRow = 0;
          recordPlaying();
          autoplayFill();
        }
        syncPosition(playRequested ? "playing" : "paused");
      }
      if (state === 0) {
        playRequested = false;
        set({ playing: false, buffering: false });
        if (get().repeat === "one") {
          seek(0);
          play();
        } else void next(true);
      }
    },
    fail(message: string) {
      if (videoDriver !== driver) return;
      switchToAudio();
      playerNotice(message);
    },
  };
}

useSettings.subscribe((s, prev) => {
  if (s.route !== prev.route && (get().video || get().findingVideo)) switchToAudio();
});

function recordPlaying() {
  const t = get().current();
  if (!previous && !recorded && t && t.kind !== "radio") {
    recorded = true;
    rememberPlayed(t.id);
    useLibrary.getState().recordPlay(t);
    prefetchNext();
  }
}

function streamUrl(t: Track, retry?: "recovery" | "restart") {
  if (!isStreamed(t) || !t.src.startsWith("glint-media://stream/")) return media(t.src);
  return media(`${t.src.split("?")[0]}?${streamQuery(t)}${retry ? `&${retry}=1` : ""}`);
}

async function playbackError(a: HTMLAudioElement, truncated = false) {
  const t = get().current();
  set({ playing: false, buffering: false });
  if (previous || !t || !isStreamed(t) || !window.glint?.sources) {
    set({ error: `Couldn't play “${t?.title ?? "this song"}”.` });
    return;
  }
  const ticket = ++transport;
  const active = () => !previous && !get().video && ticket === transport && get().current()?.id === t.id && playRequested;
  const why = await window.glint.sources.why(t.id).catch(() => null);
  if (!active()) return;
  const offline = navigator.onLine === false;
  const transient = why && /reach|network|connection|timed out|refused|could not play/i.test(why);
  const retry = !why || transient || truncated || (!recorded && !automatic && !/sign in/i.test(why));
  if (!offline && !recovering && retry && t.src.startsWith("glint-media://stream/")) {
    recovering = true;
    resumeAt = recorded ? a.currentTime : resumeAt;
    set({ buffering: true, error: null });
    a.src = streamUrl(t, why && !truncated ? "restart" : "recovery");
    applySpeed(a);
    startAudio();
    return;
  }
  if (!offline && !automatic && why && /sign in/i.test(why) && useSettings.getState().ytAskSignIn && useYoutube.getState().status.state !== "signed-in") {
    waitingForSignIn = t.id;
    set({ error: null, notice: `Sign in with YouTube to play “${t.title}”.` });
    openYoutubeSignIn();
    return;
  }
  const reason = offline ? "You're offline." : why ?? "No playable backup was found.";
  if (!offline && (automatic || recorded) && ++failedInRow < 3) {
    if (get().index + 1 >= get().queue.length) {
      set({ buffering: true });
      await (get().shuffle === "smart" ? smartFill() : autoplayFill());
      if (!active()) return;
    }
    if (get().index + 1 < get().queue.length) {
      playerNotice(`Skipped “${t.title}”. ${reason}`);
      return next(true);
    }
  }
  playRequested = false;
  set({ error: `Playback stopped. ${reason} Press play to retry.`, notice: null, buffering: false });
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) setTime(getTime());
});

for (const a of els) {
  a.addEventListener("loadedmetadata", () => {
    if (get().video || a !== el() || !resumeAt) return;
    if (resumeAt < a.duration - 1) a.currentTime = resumeAt;
    resumeAt = 0;
  });
  a.addEventListener("timeupdate", () => {
    if (get().video || a !== el() || resumeAt) return;
    if (get().playing && a.currentTime >= 3) failedInRow = 0;

    if (document.hidden) {
      if (!previous && Math.floor(a.currentTime / 10) !== Math.floor(hiddenSaved / 10))
        localStorage.setItem("glint-queue-time", String(Math.round((hiddenSaved = a.currentTime))));
      return;
    }
    setTime(a.currentTime);
  });
  a.addEventListener("durationchange", () => {
    if (get().video || a !== el()) return;
    set({ duration: isFinite(a.duration) ? a.duration : 0 });
    syncPosition();
  });
  a.addEventListener("playing", () => {
    if (get().video) return a.pause();
    if (a !== el()) return;
    set({ playing: true, buffering: false, error: null });
    recordPlaying();
    syncPosition("playing");
  });
  a.addEventListener("pause", () => {
    if (get().video || a !== el()) return;
    set({ playing: false });
    syncPosition("paused");
  });
  a.addEventListener("seeked", () => !get().video && a === el() && syncPosition());
  a.addEventListener("waiting", () => !get().video && a === el() && set({ buffering: true }));
  a.addEventListener("error", () => {
    if (!get().video && a === el() && (playRequested || previous)) void playbackError(a);
  });
  a.addEventListener("ended", () => {
    if (get().video || a !== el() || previous || !playRequested || a.error) return;
    const t = get().current();
    if (t && isStreamed(t) && t.src.startsWith("glint-media://stream/") &&
        (!recorded || (t.duration > 45 && a.duration > 0 && a.duration < t.duration * 0.8))) {
      return void playbackError(a, true);
    }
    failedInRow = 0;
    if (get().repeat === "one") {
      a.currentTime = 0;
      a.play();
    } else next(true);
  });
}

let waitingForSignIn: string | null = null;

useYoutube.subscribe(({ status }) => {
  if (status.state !== "signed-in" || !waitingForSignIn) return;
  const id = waitingForSignIn;
  waitingForSignIn = null;
  if (get().current()?.id !== id) return;
  set({ notice: null });
  load();
});

let transport = 0;
export const playbackRevision = () => transport;
let autoplaying: Promise<void> | undefined;

function load(autoplay = true, auto = false) {
  detachVideo();
  transport++;
  playRequested = autoplay;
  recorded = false;
  automatic = auto;
  recovering = false;
  resumeAt = 0;
  waitingForSignIn = null;
  autoplaying = undefined;
  const t = get().current();
  for (const a of els) a.pause();
  if (!t) return;
  const a = el();
  if (a === local) a.preload = autoplay || previous ? "auto" : isStreamed(t) ? "none" : "metadata";
  const src = streamUrl(t);
  if (a.src !== src) a.src = src;
  else if (a.error) a.load();
  else if (t.kind !== "radio") a.currentTime = 0;
  if (!previous) onTrackChange();
  applySpeed(a);
  setTime(0);
  set({ duration: t.duration, error: null, buffering: autoplay });
  if (autoplay) startAudio();
  updateMediaSession();
  if (!autoplay) return;
  smartFill();
  autoplayFill();
}

function autoplayFill() {
  const { queue, index, shuffle, wave } = get();
  const seed = queue[index];
  if (previous || !seed || !isStreamed(seed) || shuffle === "smart" || !autoplayOn()) return;
  if (queue.length - index - 1 > 2) return;
  if (autoplaying) return autoplaying;
  const pending = (wave ? buildWave(queue) : songRadio(queue, index))
    .then((songs) => {
      const st = get();
      if (pending !== autoplaying || previous || !autoplayOn() || st.shuffle === "smart" || st.wave !== wave || st.current()?.id !== seed.id) return;
      let picks = allowed(songs).filter(wanted);
      if (st.queue !== queue) {
        const ids = new Set(st.queue.map((t) => t.id));
        const recordings = new Set(st.queue.map(recording));
        picks = picks.filter((t) => !ids.has(t.id) && !recordings.has(recording(t)));
      }
      if (!picks.length) return;
      set({ queue: [...st.queue, ...picks] });
      if (st.playing) prefetchNext();
    })
    .catch(() => {})
    .finally(() => {
      if (pending === autoplaying) autoplaying = undefined;
    });
  autoplaying = pending;
  return pending;
}

const autoplayOn = () => localStorage.getItem("glint-autoplay") !== "0";
export function setAutoplay(on: boolean) {
  localStorage.setItem("glint-autoplay", on ? "1" : "0");
  if (on) autoplayFill();
  else autoplaying = undefined;
}
export const getAutoplay = autoplayOn;

export function playSong(t: Track) {
  playTracks([t], 0, { shuffle: false });
}

function prefetchNext() {
  const { queue, index } = get();

  const upcoming = queue.slice(index + 1, index + 3).filter(isStreamed);
  const download = phone && useSettings.getState().ytQuality === "saver" ? 0 : 1;
  upcoming.forEach((n, i) => (i < download ? sources.prefetch(n) : sources.warm(n)));
}

export function play() {
  if (get().video) {
    transport++;
    playRequested = true;
    videoDriver?.play();
    return;
  }
  if (previous) {
    locallyPaused = false;
    if (!following?.playing) return playerNotice("Waiting for the party host to play.");
    alignParty();
  }
  if (!previous && (el().error || get().error)) {
    failedInRow = 0;
    set({ notice: null });
    return load();
  }
  transport++;
  playRequested = true;
  if (el() === local) local.preload = "auto";
  if (!recorded) set({ buffering: true });
  startAudio();
}

function startAudio() {
  const t = get().current();
  if (!t) return;
  if (t.kind !== "radio") {
    ensureGraph();
    ctx?.resume();
  }
  const ticket = transport;
  const a = el();
  a.play().catch((e: unknown) => {
    if (ticket !== transport || a !== el() || !playRequested) return;
    if (e instanceof Error && e.name === "AbortError") return;
    if (e instanceof Error && e.name === "NotAllowedError") {
      playRequested = false;
      set({ playing: false, buffering: false, error: "Press Play to start listening." });
      return;
    }
    if (!a.error) void playbackError(a);
  });
}

export function pause() {
  transport++;
  playRequested = false;
  waitingForSignIn = null;
  set({ buffering: false });
  if (get().video) {
    set({ playing: false });
    videoDriver?.pause();
    return;
  }
  if (previous) locallyPaused = true;
  el().pause();
}

export function toggle() {
  if (get().playing || (get().video && playRequested)) pause();
  else if (!get().current() && !previous) playSomething();
  else play();
}

export function playSomething() {
  const lib = useLibrary.getState();
  const index = new Map([...Object.values(lib.remote), ...lib.tracks].map((t) => [t.id, t]));
  const pick = (ids: string[]) => ids.map((id) => index.get(id)).filter((t): t is Track => !!t);
  const recent = pick(lib.history.map((h) => h.id)).slice(0, 50);
  const list = recent.length ? recent : pick(lib.liked).length ? pick(lib.liked) : lib.tracks;
  if (list.length) playTracks(list, 0, { shuffle: !recent.length });
}

export function playTracks(list: Track[], start = 0, opts: { shuffle?: boolean; wave?: boolean } = {}) {
  if (listener()) return;
  const tracks = allowed(list);
  if (tracks !== list) start = Math.max(0, tracks.indexOf(list[start]));
  if (!tracks.length) return;
  failedInRow = 0;
  const cur = get().shuffle;
  const mode: ShuffleMode = opts.shuffle === false ? "off" : opts.shuffle ? (cur === "smart" ? "smart" : "on") : cur;
  const first = opts.shuffle ? tracks[Math.floor(Math.random() * tracks.length)] : tracks[start];
  let queue = [...tracks];
  let index = start;
  if (mode === "smart") {
    queue = smartOrder(first, tracks);
    index = 0;
  } else if (mode === "on") {
    queue = [first, ...shuffled(tracks.filter((t) => t !== first))];
    index = 0;
  }
  setShuffle(mode);
  set({ queue, index, wave: !!opts.wave });
  load();
}

function setShuffle(shuffle: ShuffleMode) {
  set({ shuffle });
  localStorage.setItem("glint-shuffle", shuffle);
}

let filling: Promise<void> | null = null;

function smartFill(): Promise<void> {
  filling ??= doSmartFill().finally(() => (filling = null));
  return filling;
}

async function doSmartFill() {
  const { shuffle, queue, index } = get();
  const seed = queue[index];
  if (shuffle !== "smart" || !seed || seed.kind === "radio") return;
  const upcoming = queue.slice(index + 1);
  const need = upcoming.length < 3 ? 4 : upcoming.slice(0, 4).some((t) => t.recommended) ? 0 : 1;
  if (!need) return;
  {
    const recs = await recommend(seed, new Set(queue.map((t) => t.id)), need);
    const st = get();
    if (st.shuffle !== "smart" || st.queue[st.index]?.id !== seed.id || !recs.length) return;
    const q = [...st.queue];
    if (need > 1) q.push(...recs);
    else q.splice(st.index + 3, 0, recs[0]);
    set({ queue: q });
  }
}

const shuffled = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export function playAt(index: number) {
  if (listener()) return;
  if (!get().queue[index]) return;
  failedInRow = 0;
  set({ index, repeat: index === get().index ? get().repeat : "off" });
  load();
}

export async function next(auto = false) {
  if (previous) {
    if (!auto) listener();
    return;
  }
  const { index, queue, shuffle } = get();
  if (!queue.length) return playSomething();
  if (!auto) failedInRow = 0;
  if (!auto && get().repeat !== "off") set({ repeat: "off" });
  if (index + 1 >= queue.length) {
    const ticket = ++transport;
    const pending = shuffle === "smart" && queue[index]?.kind !== "radio" ? smartFill() : autoplayFill();
    if (pending) await pending;
    if (previous || ticket !== transport) return;
  }
  const st = get();
  if (st.index + 1 < st.queue.length) set({ index: st.index + 1 });
  else if (st.repeat === "all" || (!auto && st.queue.length > 1)) set({ index: 0 });
  else {
    if (!auto) pause();
    playRequested = false;
    set({ playing: false });
    return;
  }
  load(true, auto);
}

export function prev() {
  if (listener()) return;
  if (!get().queue.length) return playSomething();
  if (getTime() > 3 && get().current()?.kind !== "radio") {
    seek(0);
    return;
  }
  const { index, queue } = get();
  playAt(index > 0 ? index - 1 : queue.length - 1);
}

export function seek(t: number) {
  if (listener() || !Number.isFinite(t)) return;
  if (get().video) {
    transport++;
    const time = Math.max(0, Math.min(t, get().duration || t));
    setTime(time);
    videoDriver?.seek(time);
    syncPosition();
    return;
  }
  const a = el();
  if (!isFinite(a.duration)) {
    resumeAt = Math.max(0, Math.min(t, get().duration || t));
    setTime(resumeAt);
    return;
  }
  transport++;
  a.currentTime = Math.max(0, Math.min(t, a.duration));
  setTime(a.currentTime);
}

export function setVolume(v: number) {
  set({ volume: Math.max(0, Math.min(1, v)), muted: false });
  localStorage.setItem("glint-volume", String(get().volume));
  applyVolume();
}

export function toggleMute() {
  set({ muted: !get().muted });
  applyVolume();
}

export function toggleShuffle() {
  if (listener()) return;
  const { shuffle, queue, index } = get();
  const next: ShuffleMode = shuffle === "off" ? "on" : shuffle === "on" && !get().wave ? "smart" : "off";
  setShuffle(next);
  const cur = queue[index];
  if (!cur) return;
  const mine = queue.filter((t, i) => i !== index && (get().wave || !t.recommended));
  if (next === "on") set({ queue: [cur, ...shuffled(mine)], index: 0 });
  else if (next === "smart") {
    set({ queue: smartOrder(cur, mine), index: 0 });
    smartFill();
  } else set({ queue: [...queue.slice(0, index + 1), ...queue.slice(index + 1).filter((t) => get().wave || !t.recommended)] });
}

export function cycleRepeat() {
  if (listener()) return;
  const order: Repeat[] = ["off", "all", "one"];
  set({ repeat: order[(order.indexOf(get().repeat) + 1) % 3] });
}

export function playNext(t: Track) {
  if (listener()) return;
  if (isBlocked(t.id)) return;
  const { queue, index } = get();
  if (index < 0) return playTracks([t]);
  const q = [...queue];
  q.splice(index + 1, 0, t);
  set({ queue: q });
}

export function addToQueue(t: Track) {
  if (listener()) return;
  if (isBlocked(t.id)) return;
  if (get().index < 0) return playTracks([t]);
  set({ queue: [...get().queue, t] });
}

export function removeFromQueue(i: number) {
  if (listener()) return;
  const { queue, index } = get();
  if (i === index) return;
  set({ queue: queue.filter((_, j) => j !== i), index: i < index ? index - 1 : index });
}

const SAVE_KEY = "glint-queue";

const TIME_KEY = "glint-queue-time";
let saveTimer = 0;
const saveTime = () => !previous && get().index >= 0 && localStorage.setItem(TIME_KEY, String(Math.round(getTime())));
usePlayhead.subscribe((s, prev) => {
  if (!previous && Math.floor(s.time / 10) !== Math.floor(prev.time / 10)) localStorage.setItem(TIME_KEY, String(Math.round(s.time)));
});
window.addEventListener("pagehide", saveTime);
window.addEventListener("beforeunload", saveTime);
usePlayer.subscribe((s, prev) => {
  if (s.playing !== prev.playing && !s.playing) saveTime();
  if (s.queue === prev.queue && s.index === prev.index) return;
  clearTimeout(saveTimer);
  if (previous) return;
  saveTimer = window.setTimeout(() => {
    const queue = s.queue.filter((t) => !t.ephemeral && t.kind !== "radio" && !t.src.startsWith("blob:"));
    const cur = s.queue[s.index];
    const index = cur ? queue.indexOf(cur) : -1;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ wave: s.wave, queue: queue.slice(Math.max(0, index - 50), index + 150), index: Math.min(index, 50), time: 0 }));
    saveTime();
  }, 500);
});

function restoreQueue() {
  if (useSettings.getState().startEmpty) return;
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as { wave?: boolean; queue: Track[]; index: number; time: number } | null;
    if (!saved?.queue?.length || saved.index < 0 || !saved.queue[saved.index]) return;
    set({ queue: saved.queue, index: saved.index, wave: !!saved.wave });
    load(false);
    const at = Number(localStorage.getItem(TIME_KEY)) || saved.time;
    resumeAt = at > 0 && Number.isFinite(at) ? at : 0;
    setTime(resumeAt);
  } catch {}
}
restoreQueue();

export function toggleSpatial() {
  const on = !get().spatial;
  set({ spatial: on });
  localStorage.setItem("glint-3d", on ? "1" : "0");
  if (on) {
    ensureGraph();
    ctx?.resume();
  }
  space?.set(on);
}

export async function setOutputDevice(id: string) {
  type Sink = { setSinkId?(id: string): Promise<void> };
  for (const target of [ctx as unknown as Sink | null, local as unknown as Sink, stream as unknown as Sink]) {
    try {
      await target?.setSinkId?.(id);
    } catch {}
  }
}

let outputs = "";
navigator.mediaDevices?.enumerateDevices().then(
  (d) =>
    (outputs = d
      .filter((x) => x.kind === "audiooutput")
      .map((x) => x.deviceId)
      .join()),
);
navigator.mediaDevices?.addEventListener?.("devicechange", async () => {
  const now = (await navigator.mediaDevices.enumerateDevices())
    .filter((x) => x.kind === "audiooutput")
    .map((x) => x.deviceId)
    .join();
  if (now !== outputs && useSettings.getState().pauseOnDeviceChange && get().playing) pause();
  outputs = now;
});

export const setNowPlayingOpen = (nowPlayingOpen: boolean) => {
  if (nowPlayingOpen && (get().video || get().findingVideo)) switchToAudio();
  set({ nowPlayingOpen });
};

export function patchCurrent(patch: Partial<Track>) {
  const { queue, index } = get();
  if (!queue[index]) return;
  const q = [...queue];
  q[index] = { ...q[index], ...patch };
  set({ queue: q });
  updateMediaSession();
}

function syncPosition(state?: MediaSessionPlaybackState) {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  if (state) ms.playbackState = state;
  const a = el();
  const duration = get().video ? get().duration : a.duration;
  if (!isFinite(duration) || duration <= 0) return;
  ms.setPositionState?.({ duration, playbackRate: getRate() || 1, position: Math.min(Math.max(getTime(), 0), duration) });
}

function updateMediaSession() {
  const t = get().current();
  if (!("mediaSession" in navigator) || !t) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    album: t.album,
    artwork: t.cover && !t.cover.startsWith("glint-media") ? [{ src: t.cover, sizes: "512x512" }] : [],
  });
}
if ("mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler("play", play);
  ms.setActionHandler("pause", pause);
  ms.setActionHandler("nexttrack", () => next());
  ms.setActionHandler("previoustrack", prev);
  ms.setActionHandler("seekto", (d) => d.seekTime != null && seek(d.seekTime));
}

export function showDevicePicker() {
  (el() as HTMLAudioElement & { webkitShowPlaybackTargetPicker?: () => void }).webkitShowPlaybackTargetPicker?.();
}
