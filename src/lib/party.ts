import { create } from "zustand";
import { ApiError, ARTIST_API, json, partyEvents, syncRequest, useAccount } from "./account";
import { isBlocked } from "./blocked";
import { followParty, getRate, getTime, onTransportChange, playerNotice, stopFollowing, usePlayer } from "./player";
import type { Track } from "./types";

type Song = Pick<Track, "id" | "title" | "artist" | "album" | "cover" | "duration" | "explicit">;
interface Room {
  code: string;
  self: string;
  owner: string;
  revision: number;
  now: number;
  members: { id: string; name: string; handle: string }[];
  playback: { track: Song; position: number; rate: number; playing: boolean; at: number } | null;
}

type Action = "create" | "join" | "transfer" | "remove" | "leave" | "end" | "sync" | "playback";
export const useParty = create<{ room: Room | null; pending: boolean; error: string | null }>(() => ({
  room: null, pending: false, error: null,
}));
const current = () => useParty.getState().room;
const host = (r: Room) => r.owner === r.self;
let sequence = 0;
let heartbeat = 0;
let timer = 0;
let lastContact = 0;

export function shareable(t: Track) {
  return (t.kind === "youtube" && /^yt:[\w-]{11}$/.test(t.id))
    || (t.kind === "soundcloud" && /^sc:\d{1,20}$/.test(t.id))
    || (t.kind === "glint" && /^glint:[a-f0-9-]{36}$/.test(t.id));
}

function playback() {
  const { current, playing, buffering, duration } = usePlayer.getState();
  const t = current();
  if (!t || !shareable(t)) return null;
  const { id, title, album, artist, cover, explicit } = t;
  return {
    track: { id, title, album, artist, duration: duration || 0, explicit, cover: cover?.startsWith("https://") ? cover : null },
    position: getTime(), rate: getRate(), playing: playing && !buffering,
  };
}

function resolve(t: Song): Track {
  const glint = t.id.startsWith("glint:");
  return {
    ...t, kind: glint ? "glint" : t.id.startsWith("sc:") ? "soundcloud" : "youtube",
    albumArtist: t.artist, trackNo: null, genre: null, year: null, addedAt: Date.now(),
    src: glint ? ARTIST_API + "/artist-catalog/media/" + t.id.slice(6) : "glint-media://stream/" + encodeURIComponent(t.id),
  };
}

function reset(message?: string) {
  clearInterval(heartbeat);
  clearTimeout(timer);
  timer = 0;
  useParty.setState({ room: null, pending: false, error: null });
  stopFollowing();
  if (message) playerNotice(message);
}

function accept(room: Room, latency = 0) {
  const prev = current();
  if (prev && (room.self !== prev.self || room.revision < prev.revision)) return;
  lastContact = Date.now();
  useParty.setState({ room, error: null });
  if (!prev) {
    heartbeat = window.setInterval(() => {
      const r = current();
      if (Date.now() - lastContact > 40_000) return reset("Lost connection to the party.");
      if (r) void partyAction(host(r) ? "playback" : "sync");
    }, 8000);
  }
  if (host(room)) {
    if (prev && !host(prev)) {
      stopFollowing(true);
      playerNotice("You’re the host. Choose music for the party.");
      schedule();
    } else if (!prev) schedule();
    return;
  }
  if (prev && host(prev)) playerNotice("You’re now listening along.");
  const p = room.playback;
  if (!p || isBlocked(p.track.id)) return followParty(null);
  const track = resolve(p.track);
  if (!shareable(track)) return followParty(null);
  followParty({
    track, playing: p.playing, rate: p.rate, position: p.position,
    received: performance.now() - Math.max(0, room.now - p.at) - latency,
  });
}

export async function partyAction(action: Action, value?: string) {
  const room = current();
  const entering = action === "create" || action === "join";
  const background = action === "sync" || action === "playback";
  if (entering === !!room || (!background && useParty.getState().pending)) return;
  const token = useAccount.getState().token;
  if (!background) useParty.setState({ pending: true, error: null });
  const start = performance.now();
  try {
    const body = {
      code: room?.code ?? value, self: room?.self, target: room ? value : undefined,
      state: action === "playback" || action === "create" ? playback() : undefined,
      sequence: ++sequence,
    };
    const result = await syncRequest<Room>("/parties/" + action, { ...json("POST", body), signal: AbortSignal.timeout(7000) });
    if (useAccount.getState().token !== token || room?.self !== current()?.self) return;
    if (action === "leave" || action === "end") return reset();
    if (!result.members) throw new Error("Update Glint Server to enable parties.");
    accept(result, Math.min(500, (performance.now() - start) / 2));
  } catch (e) {
    if (useAccount.getState().token !== token || room?.self !== current()?.self) return;
    if (e instanceof ApiError && e.code === "PARTY_GONE") return reset(e.message);
    if (e instanceof ApiError && e.code === "HOST_ONLY" && action === "playback") return void partyAction("sync");
    if (action === "leave") return reset("Left locally. The server will disconnect you shortly.");
    useParty.setState({ error: background ? "Reconnecting to the party…" : e instanceof Error ? e.message : "Try again." });
  } finally {
    if (!background && token === useAccount.getState().token) useParty.setState({ pending: false });
  }
}

function schedule() {
  const r = current();
  if (!r || !host(r) || timer) return;
  timer = window.setTimeout(() => {
    timer = 0;
    const latest = current();
    if (latest && host(latest)) void partyAction("playback");
  }, 180);
}

partyEvents.addEventListener("state", (event) => {
  const data = (event as CustomEvent<Room & { ended?: string }>).detail;
  if (!current() || data.self !== current()?.self) return;
  if (data.ended) reset(data.ended);
  else accept(data);
});
useAccount.subscribe((s, prev) => {
  if (s.token !== prev.token) reset();
});
usePlayer.subscribe((s, prev) => {
  if (s.playing !== prev.playing || s.buffering !== prev.buffering || s.queue[s.index] !== prev.queue[prev.index]) schedule();
});
onTransportChange(schedule);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && current()) void partyAction("sync");
});
