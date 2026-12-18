import type { Track } from "./types";
import { phone } from "../platform/os";

export const youtubeId = (t: Track) => t.kind === "youtube" && /^yt:[\w-]{11}$/.test(t.id) ? t.id.slice(3) : null;

const videoTitle = /\b(?:official (?:music )?video|music video|official mv|mv|video oficial|videoclip oficial)\b/i;

export function hasVideo(t: Track) {
  if (t.kind === "local") return /\.(?:mp4|m4v|webm)$/i.test(t.path ?? "") || (!!t.musicVideo && t.src.startsWith("blob:"));
  return !!youtubeId(t) && (!!t.musicVideo || videoTitle.test(t.title));
}

export const canWatch = (t: Track) => !phone && (!!youtubeId(t) || hasVideo(t));

const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const artist = (t: Track) => normalize((t.artists?.[0]?.name || t.artist.split(",")[0]).replace(/(?:vevo| - topic)$/i, ""));
const title = (t: Track) => {
  const clean = normalize(t.title.replace(videoTitle, "").replace(/\b(?:4k|hd|remastered)\b/gi, ""));
  const prefix = artist(t) + " ";
  return clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
};

export function matchingVideo(t: Track, results: Track[]) {
  const name = title(t);
  const by = artist(t);
  if (!name || !by) return;
  return results.filter((v) =>
    hasVideo(v) && !!youtubeId(v) && artist(v) === by && title(v) === name &&
    (!t.duration || !v.duration || Math.abs(v.duration - t.duration) <= 90)
  ).sort((a, b) => Number(videoTitle.test(b.title)) - Number(videoTitle.test(a.title)) || Math.abs(a.duration - t.duration) - Math.abs(b.duration - t.duration))[0];
}

export interface VideoDriver {
  play(): void;
  pause(): void;
  volume(value: number): void;
  seek(value: number): void;
  stop(): void;
}

export function videoQuality(value: string) {
  const labels: Record<string, string> = { hd2160: "4K", hd1440: "1440p", hd1080: "1080p", hd720: "720p", large: "480p", medium: "360p", small: "240p" };
  return Object.hasOwn(labels, value) ? labels[value] : "Auto";
}
