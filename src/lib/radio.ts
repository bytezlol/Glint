import { useEffect } from "react";
import type { Track } from "./types";
import { patchCurrent, usePlayer } from "./player";
import { useQuery } from "./sources";

export interface Station {
  id: string;
  title: string;
  description: string;
  genre: string;
  dj: string;
  image: string;
  listeners: number;
  lastPlaying: string;
}

export function fetchStations(): Promise<Station[]> {
  return fetch("https://api.somafm.com/channels.json", { signal: AbortSignal.timeout(10000) })
    .then((r) => {
      if (!r.ok) throw new Error("Radio directory unavailable");
      return r.json();
    })
    .then((j: { channels: Record<string, string>[] }) =>
      j.channels
        .filter((c) => !/holiday|news|spoken/.test(c.genre) && c.id !== "scanner")
        .map((c) => ({
          id: c.id, title: c.title, description: c.description, genre: c.genre.split("|")[0], dj: c.dj,
          image: c.largeimage || c.image || c.xlimage, listeners: Number(c.listeners) || 0, lastPlaying: c.lastPlaying ?? "",
        }))
        .sort((a, b) => b.listeners - a.listeners),
    )
    .then((stations) => {
      if (!stations.length) throw new Error("Radio directory is empty");
      return stations;
    });
}

export function useStations(enabled = true) {
  const { data: stations, error } = useQuery(enabled ? "radio:somafm:stations" : null, fetchStations, 5 * 60_000);
  return { stations, error: !!error };
}

export function stationTrack(s: Station): Track {
  return {
    id: `radio-${s.id}`, kind: "radio", title: s.title, artist: `${s.genre} radio`, album: s.title, albumArtist: "SomaFM",
    duration: 0, trackNo: null, year: null, genre: s.genre, cover: s.image, src: `https://ice1.somafm.com/${s.id}-128-mp3`, addedAt: 0,
  };
}

export interface Song { title: string; artist: string; album: string; date: number }

export async function fetchSongs(id: string): Promise<Song[]> {
  const r = await fetch(`https://api.somafm.com/songs/${id}.json`);
  const j = (await r.json()) as { songs: { title: string; artist: string; album: string; date: string }[] };
  return j.songs.map((s) => ({ ...s, date: Number(s.date) * 1000 }));
}

export function useRadioNowPlaying() {
  const cur = usePlayer((s) => s.current());
  const stationId = cur?.kind === "radio" ? cur.id.slice(6) : null;
  useEffect(() => {
    if (!stationId) return;
    let alive = true;
    const station = cur!.album;
    const tick = () =>
      fetchSongs(stationId)
        .then((songs) => {
          const s = songs[0];
          if (alive && s) patchCurrent({ title: s.title, artist: `${s.artist} · ${station}` });
        })
        .catch(() => {});
    tick();
    const t = setInterval(tick, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };

  }, [stationId]);
}
