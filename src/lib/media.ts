const SCHEME = "glint-media://";
const served = "__TAURI_INTERNALS__" in window;
const BASE = /Windows/.test(navigator.userAgent) ? "http://glint-media.localhost/" : "glint-media://localhost/";

export function media(url: string): string;
export function media(url: string | null | undefined): string | undefined;
export function media(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (!served || !url.startsWith(SCHEME)) return url;
  return BASE + url.slice(SCHEME.length);
}

const publicArt = /^https:\/\/(?:api\.somafm\.com|somafm\.com|lh3\.googleusercontent\.com|yt3\.googleusercontent\.com|yt3\.ggpht\.com|i\.ytimg\.com|i1\.sndcdn\.com)\//i;

export const canPreload = (url: string) => publicArt.test(url) || url.startsWith("glint-media://cover/");

export function artwork(url: string) {
  return served && publicArt.test(url) ? BASE + "artwork/" + encodeURIComponent(url) : media(url);
}
