import { ArtistLinks } from "./ArtistLinks";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Contrast, Copy, Film, Flag, ImageDown, Loader2, Music2, Pause, Play, SkipBack, SkipForward, Speech, Timer, Type } from "lucide-react";
import { openMenu, type MenuItem } from "./ContextMenu";
import { WindowControls } from "./TitleBar";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { mac } from "../platform/os";
import { Cover } from "./Cover";
import { Progress } from "./Progress";
import { getHeardTime, getLevels, next, prev, seek, setNowPlayingOpen, switchToAudio, toggle, usePlayer, watchVideo } from "../lib/player";
import { useIdle, useVisible } from "../lib/visible";
import { go } from "../lib/settings";
import { lyricsOffset, reportLyrics, setLyricsOffset, useLyrics, type Line, type ReportReason } from "../lib/lyrics";
import { useCoverColor } from "../lib/color";
import { fmtTime } from "../lib/types";
import { exportCard } from "../lib/cards";
import { hiRes } from "../lib/sources";
import { artwork } from "../lib/media";
import { canWatch, hasVideo } from "../lib/video";

export function NowPlaying() {
  const open = usePlayer((s) => s.nowPlayingOpen);
  const t = usePlayer((s) => s.current());
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setNowPlayingOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const visible = useVisible();
  return <AnimatePresence>{open && t && visible && <Inner key="np" />}</AnimatePresence>;
}

function Inner() {
  const t = usePlayer((s) => s.current())!;
  const findingVideo = usePlayer((s) => s.findingVideo);
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const duration = usePlayer((s) => s.duration);
  const color = useCoverColor(t.cover, t.album);
  const { lyrics, loading } = useLyrics(t);
  const glow = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const [view, setView] = useLyricsView();
  const [bw, setBw] = useStoredFlag("glint-lyrics-bw");
  const idle = useIdle(3000);
  const synced = !loading && lyrics?.synced ? lyrics : null;
  const stage = view !== "classic" && (loading || !!synced);
  const fade = clsx("transition-opacity duration-500", idle && "pointer-events-none opacity-0");

  const inClassic = (event: string) => {
    setView("classic");
    setTimeout(() => window.dispatchEvent(new Event(event)), 80);
  };
  const tool = (name: "timing" | "report") => window.dispatchEvent(new CustomEvent("glint-lyrics-tool", { detail: name }));
  const menu = (e: React.MouseEvent) => {
    const items: MenuItem[] = [];
    if (synced)
      items.push({
        label: "Lyrics style",
        icon: <Type />,
        sub: VIEWS.map((v) => ({ label: v.label, icon: view === v.id ? <Check /> : undefined, run: () => setView(v.id) })),
      });
    if (synced && view === "disc") items.push({ label: "Black & white with the beat", icon: bw ? <Check /> : <Contrast />, run: () => setBw(!bw) });
    if (synced) items.push({ divider: true });
    if (!loading && lyrics) {
      items.push({ label: "Lyrics timing", icon: <Timer />, run: () => tool("timing") });
      if (synced) items.push({ label: "Lyric card", icon: <ImageDown />, run: () => inClassic("glint-lyrics-pick") });
      items.push({ label: "Report lyrics", icon: <Flag />, run: () => tool("report") }, { divider: true });
    }
    items.push({ label: "Close", icon: <ChevronDown />, hint: "Esc", run: () => setNowPlayingOpen(false) });
    openMenu(e, items);
  };

  useEffect(() => {
    let raf = 0;
    let smooth = 0;
    let drawn = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const { bass } = getLevels();
      smooth += (bass - smooth) * 0.25;

      if (Math.abs(smooth - drawn) < 0.004) return;
      drawn = smooth;
      if (glow.current) {
        glow.current.style.opacity = String(0.45 + smooth * 0.55);
        glow.current.style.transform = `scale(${1 + smooth * 0.25})`;
      }
      if (art.current) art.current.style.transform = `scale(${1 + smooth * 0.025})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 40 }}
      transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}
      onContextMenu={menu}
      className={clsx("fixed inset-0 z-50 overflow-hidden bg-bg", idle && "cursor-none [&_*]:!cursor-none")}
    >
      {stage ? (
        <Stage view={view} lines={synced?.lines ?? []} shift={synced?.shift} t={t} playing={playing} bw={bw} />
      ) : (
        <>
          <div className="absolute inset-0 scale-125 opacity-60 blur-[90px]">
            <Cover src={t.cover} seed={t.album} className="size-full" rounded="" mark={false} />
          </div>
          <div
            ref={glow}
            className="absolute left-[8%] top-1/2 size-[46vw] -translate-y-1/2 rounded-full blur-[120px] transition-[background] will-change-transform"
            style={{ background: color }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-inverse/40 via-inverse/50 to-inverse/80" />

          <div className="relative grid h-full grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-12 px-16 pb-12 pt-16">
            <div className="flex flex-col justify-center">
              <div ref={art} className="w-full max-w-[440px] transition-transform duration-75">
                <Cover src={t.cover} seed={t.album} className="aspect-square w-full shadow-2xl shadow-black/60" rounded="rounded-3xl" />
              </div>
              <div className="mt-8 max-w-[440px]">
                <h2 className="truncate text-3xl font-bold tracking-tight">{t.title}</h2>
                <p className="mt-1 truncate text-white/60">
                  <ArtistLinks t={t} />
                  {t.album && t.album !== t.title ? (
                    t.albumId && (t.kind === "youtube" || t.kind === "soundcloud" || t.kind === "glint") ? (
                      <>
                        {" · "}
                        <span
                          role="link"
                          onClick={() => (setNowPlayingOpen(false), go({ page: t.kind === "glint" ? "artist-release" : "item", id: t.albumId! }))}
                          className="cursor-pointer hover:text-white hover:underline"
                        >
                          {t.album}
                        </span>
                      </>
                    ) : (
                      ` · ${t.album}`
                    )
                  ) : null}
                </p>
                <Progress duration={duration} className="mt-6 flex items-center gap-3 text-[11px] tabular-nums text-white/60" label="w-9" />
                <div className={"mt-4 flex items-center justify-center gap-4"}>
                  <button
                    onClick={prev}
                    className="grid size-11 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
                    aria-label="Previous"
                  >
                    <SkipBack className="size-5 fill-current" />
                  </button>
                  <button
                    onClick={toggle}
                    className="grid size-14 place-items-center rounded-full bg-white text-black transition hover:scale-105"
                    aria-label={playing ? "Pause" : "Play"}
                  >
                    {buffering ? (
                      <Loader2 className="size-5 animate-spin" />
                    ) : playing ? (
                      <Pause className="size-5 fill-black" />
                    ) : (
                      <Play className="ml-0.5 size-5 fill-black" />
                    )}
                  </button>
                  <button
                    onClick={() => next()}
                    className="grid size-11 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
                    aria-label="Next"
                  >
                    <SkipForward className="size-5 fill-current" />
                  </button>
                </div>
              </div>
            </div>

            <div className="relative min-h-0">
              {loading ? (
                <Center>
                  <Loader2 className="size-6 animate-spin text-white/50" />
                </Center>
              ) : lyrics?.synced ? (
                <>
                  <SyncedLyrics lines={lyrics.lines} trackId={t.id} shift={lyrics.shift} song={{ title: t.title, artist: t.artist, cover: t.cover, color }} />
                  {lyrics.estimated && (
                    <p className="pointer-events-none absolute left-0 top-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/25">
                      Timing estimated
                    </p>
                  )}
                </>
              ) : lyrics ? (
                <div className="h-full overflow-y-auto py-[20vh] text-2xl font-semibold leading-relaxed text-white/80">
                  {lyrics.text.split("\n").map((line, i) =>
                    /^\[.*\]$/.test(line.trim()) ? (
                      <p key={i} className="mt-6 text-xs font-bold uppercase tracking-[0.14em] text-white/35">
                        {line.trim().slice(1, -1)}
                      </p>
                    ) : (
                      <p key={i} className={line.trim() ? "" : "h-4"}>
                        {line}
                      </p>
                    ),
                  )}
                </div>
              ) : (
                <Center>
                  <p className="text-2xl font-semibold text-white/80">No lyrics for this one</p>
                  <p className="mt-2 text-sm text-white/50">Drop a matching .lrc file next to the song to add your own.</p>
                </Center>
              )}
            </div>
          </div>
        </>
      )}

      <div className={clsx("drag absolute inset-x-0 top-0 z-20 flex h-16 items-center justify-between px-5", mac && "pl-[84px]", fade)}>
        <button
          onClick={() => setNowPlayingOpen(false)}
          className="no-drag focus-ring grid size-10 place-items-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white"
          aria-label="Close now playing"
        >
          <ChevronDown className="size-5" />
        </button>
        {canWatch(t) && (
          <button onClick={() => findingVideo ? switchToAudio() : void watchVideo(t)} className="no-drag focus-ring ml-3 mr-auto inline-flex h-9 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-bold hover:bg-white/15">
            {findingVideo ? <Loader2 className="size-4 animate-spin" /> : <Film className="size-4" />}
            {findingVideo ? "Cancel video search" : hasVideo(t) ? "Watch video" : "Find music video"}
          </button>
        )}
        <WindowControls className="no-drag" />
      </div>
      {!loading && lyrics && <LyricsTools t={t} source={lyrics.source} onTapSync={() => inClassic("glint-lyrics-tapsync")} />}
    </motion.div>
  );
}

type View = "classic" | "disc" | "glow";

const VIEWS: { id: View; label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "disc", label: "Disc" },
  { id: "glow", label: "Glow" },
];

const VIEW_KEY = "glint-lyrics-view";

function useLyricsView() {
  const [view, setView] = useState<View>(() => VIEWS.find((v) => v.id === localStorage.getItem(VIEW_KEY))?.id ?? "classic");
  useEffect(() => localStorage.setItem(VIEW_KEY, view), [view]);
  return [view, setView] as const;
}

function useStoredFlag(key: string) {
  const [on, setOn] = useState(() => localStorage.getItem(key) === "1");
  useEffect(() => localStorage.setItem(key, on ? "1" : "0"), [key, on]);
  return [on, setOn] as const;
}

function useLineClock(lines: Line[], trackId: string, shift?: number) {
  const [offset, setOffset] = useState(() => lyricsOffset(trackId));
  const [active, setActive] = useState(-1);
  const shown = useMemo(() => prepare(lines, !!shift), [lines, shift]);
  const times = useMemo(() => shown.map((l) => l.time + offset), [shown, offset]);

  useEffect(() => {
    setOffset(lyricsOffset(trackId));
    const on = (e: Event) => (e as CustomEvent<string>).detail === trackId && setOffset(lyricsOffset(trackId));
    window.addEventListener("glint-lyrics-offset", on);
    return () => window.removeEventListener("glint-lyrics-offset", on);
  }, [trackId]);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const now = getHeardTime() + 0.15;
      let i = -1;
      for (let j = 0; j < times.length && times[j] <= now; j++) i = j;
      setActive((a) => (a === i ? a : i));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [times]);

  return { shown, times, active, offset };
}

function useRevealed(start: number, end: number, count: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!count) return setN(0);
    const span = Math.max(0.6, Math.min(end - start, count * 0.42) * 0.9);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const p = (getHeardTime() + 0.15 - start) / span;
      const next = Math.max(1, Math.min(count, Math.floor(p * count) + 1));
      setN((x) => (x === next ? x : next));
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [start, end, count]);
  return n;
}

function Stage({
  view,
  lines,
  shift,
  t,
  playing,
  bw,
}: {
  view: View;
  lines: Line[];
  shift?: number;
  t: { id: string; cover: string | null; album: string; title: string };
  playing: boolean;
  bw: boolean;
}) {
  const { shown, times, active } = useLineClock(lines, t.id, shift);
  const line = shown[active];
  const words =
    line && line.kind !== "music"
      ? line.text
          .replace(/^\((.*)\)$/, "$1")
          .split(/\s+/)
          .filter(Boolean)
      : [];
  const start = times[active] ?? 0;
  const n = useRevealed(start, times[active + 1] ?? start + 5, words.length);
  return view === "disc" ? (
    <DiscStage words={words.slice(0, n)} line={active} t={t} playing={playing} bw={bw} />
  ) : (
    <GlowStage word={words[n - 1]} at={active * 31 + n} />
  );
}

const SANS = 'Arial, "Helvetica Neue", Helvetica, sans-serif';
const SERIF = '"Times New Roman", Times, Georgia, serif';

const LIGHT = "radial-gradient(ellipse at center, #f6f6f6 0%, #e4e4e4 45%, #a8a8a8 100%)";
const BEAT_GAP = 2200;

function useBeatFlip(on: boolean, shake: React.RefObject<HTMLDivElement | null>) {
  const [light, setLight] = useState(false);
  useEffect(() => {
    if (!on) return setLight(false);
    let raf = 0;
    let avg = 0;
    let last = 0;
    let kick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const { bass } = getLevels();
      avg += (bass - avg) * 0.04;
      const hit = bass > 0.42 && bass > avg * 1.45;
      if (hit && now - last > BEAT_GAP) {
        last = now;
        setLight((l) => !l);
      }
      if (hit) kick = 1;
      kick = Math.max(0, kick - 0.12);
      if (shake.current) shake.current.style.transform = kick ? `translate(${(Math.random() - 0.5) * 6 * kick}px, ${(Math.random() - 0.5) * 6 * kick}px)` : "";
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (shake.current) shake.current.style.transform = "";
    };
  }, [on, shake]);
  return light;
}

function DiscStage({
  words,
  line,
  t,
  playing,
  bw,
}: {
  words: string[];
  line: number;
  t: { cover: string | null; album: string; title: string };
  playing: boolean;
  bw: boolean;
}) {
  const shake = useRef<HTMLDivElement>(null);
  const light = useBeatFlip(bw, shake);
  return (
    <div
      className="absolute inset-0 flex items-center justify-center gap-[5vw] px-[8vw]"
      style={{ background: light ? LIGHT : "#000", color: light ? "#111" : "#fff" }}
    >
      <div ref={shake} className="shrink-0">
        <MiniDisc cover={t.cover} playing={playing} gray={bw} />
      </div>
      <div className="w-[min(36vw,560px)]">
        <AnimatePresence mode="wait">
          <motion.p
            key={line}
            exit={{ opacity: 0, filter: "blur(6px)" }}
            transition={{ duration: 0.2 }}
            className="text-[clamp(28px,5.4vh,64px)] font-medium leading-[1.08] tracking-[-0.02em]"
            style={{ fontFamily: SANS }}
          >
            {words.map((w, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0, x: -10, filter: "blur(10px)" }}
                animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="mr-[0.32em] inline-block"
              >
                {w}
              </motion.span>
            ))}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}

const EDGE = "rgb(255 255 255 / 0.85)";
const SOFT = "rgb(255 255 255 / 0.35)";
const NOTCHES: [number, number, number, number][] = [
  [0.6, 31, 3.6, 9],
  [0.6, 60, 3.6, 9],
  [17, 0.6, 9, 3.4],
  [79, 0.6, 6, 3.4],
  [41, 96, 11, 3.4],
  [95.8, 17, 3.6, 7],
  [95.8, 46, 3.6, 8],
  [95.8, 77, 3.6, 7],
];
const TICKS = [45, 135, 225, 315].map((a) => [51 + 8.9 * Math.cos((a * Math.PI) / 180), 50 + 8.9 * Math.sin((a * Math.PI) / 180)]);

function MiniDisc({ cover, playing, gray }: { cover: string | null; playing: boolean; gray: boolean }) {
  const id = useId().replace(/:/g, "");
  const src = cover ? artwork(hiRes(cover) ?? cover) : null;
  return (
    <svg viewBox="0 0 100 100" className="size-[min(38vh,400px)] drop-shadow-[0_20px_40px_rgb(0_0_0/0.6)]">
      <defs>
        <clipPath id={`${id}d`}>
          <circle cx="51" cy="50" r="42" />
        </clipPath>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.06" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.75" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.1" />
        </linearGradient>
      </defs>

      <rect x="0.6" y="0.6" width="98.8" height="98.8" rx="2.4" fill={`url(#${id}p)`} stroke={EDGE} strokeWidth="0.7" />
      <rect x="4.6" y="4.6" width="90.8" height="90.8" rx="1.4" fill="#050505" fillOpacity="0.82" stroke={SOFT} strokeWidth="0.5" />
      <rect x="2.6" y="2.6" width="94.8" height="94.8" rx="1.8" fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="0.4" />
      {NOTCHES.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="0.5" fill="#000" fillOpacity="0.55" stroke={EDGE} strokeWidth="0.45" />
      ))}

      <g
        className="animate-[spin_5s_linear_infinite]"
        style={{ transformOrigin: "51px 50px", transformBox: "view-box", animationPlayState: playing ? "running" : "paused" }}
      >
        <circle cx="51" cy="50" r="42" fill="#d8d8d8" />
        {src && (
          <image
            href={src}
            x="9"
            y="8"
            width="84"
            height="84"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${id}d)`}
            style={gray ? { filter: "grayscale(1) contrast(1.15)" } : undefined}
          />
        )}
        <circle cx="51" cy="50" r="41.6" fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="0.8" />
        <circle cx="51" cy="50" r="16" fill="#0a0a0a" fillOpacity="0.74" stroke="rgb(255 255 255 / 0.8)" strokeWidth="0.6" />
        <circle cx="51" cy="50" r="14.4" fill="none" stroke={SOFT} strokeWidth="0.5" />
        <circle cx="51" cy="50" r="12.4" fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="1.8" />
        <circle cx="51" cy="50" r="10.2" fill="#000" fillOpacity="0.55" stroke="rgb(255 255 255 / 0.75)" strokeWidth="0.7" />
        <circle cx="51" cy="50" r="7.8" fill="none" stroke="rgb(255 255 255 / 0.4)" strokeWidth="0.4" />
        {TICKS.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="0.6" fill="rgb(255 255 255 / 0.55)" />
        ))}
        <circle cx="51" cy="50" r="5.8" fill="#030303" stroke="rgb(170 170 170 / 0.85)" strokeWidth="0.7" />
      </g>

      <circle cx="51" cy="50" r="42" fill={`url(#${id}g)`} pointerEvents="none" />
      <rect x="0.6" y="0.6" width="98.8" height="98.8" rx="2.4" fill={`url(#${id}g)`} pointerEvents="none" />
    </svg>
  );
}

const DUST = Array.from({ length: 48 }, (_, i) => ({
  x: (i * 53) % 100,
  y: (i * 29 + 7) % 100,
  size: 1 + (i % 3),
  opacity: 0.12 + ((i * 7) % 5) / 14,
  duration: 12 + ((i * 11) % 16),
  dx: ((i * 17) % 60) - 30,
  dy: ((i * 13) % 50) - 25,
}));

function spot(seed: number) {
  const r = (k: number) => {
    const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: 20 + r(1) * 60, y: 20 + r(2) * 58, rotate: (r(3) - 0.5) * 6 };
}

function GlowStage({ word, at }: { word?: string; at: number }) {
  const pos = spot(at);
  return (
    <div className="on-art absolute inset-0 overflow-hidden bg-black">
      {DUST.map((d, i) => (
        <span
          key={i}
          className="dust"
          style={{
            left: `${d.x}%`,
            top: `${d.y}%`,
            width: d.size,
            height: d.size,
            opacity: d.opacity,
            animationDuration: `${d.duration}s`,
            ["--dx" as string]: `${d.dx}px`,
            ["--dy" as string]: `${d.dy}px`,
          }}
        />
      ))}
      <AnimatePresence>
        {word && (
          <motion.p
            key={at}
            exit={{ opacity: 0, filter: "blur(10px)", scale: 1.05 }}
            transition={{ duration: 0.45 }}
            className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-[clamp(40px,10vh,120px)] tracking-[0.08em] text-white"
            style={{
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              rotate: pos.rotate,
              fontFamily: SERIF,
              textShadow: "0 0 10px rgb(255 255 255 / 0.85), 0 0 34px rgb(255 255 255 / 0.4)",
            }}
          >
            {[...word].map((c, i) => (
              <motion.span
                key={i}
                className="inline-block"
                initial={{ opacity: 0, y: -14, rotate: -14, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, rotate: 0, filter: "blur(0px)" }}
                transition={{ delay: i * 0.035, duration: 0.3 }}
              >
                {c}
              </motion.span>
            ))}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center text-center">{children}</div>;
}

type Shown = Line & { kind: "sung" | "music" | "spoken" };

function prepare(lines: Line[], intro = false): Shown[] {
  const out: Shown[] = [];
  const firstSung = lines.find((l) => l.text.trim());

  if (firstSung && firstSung.time > 4) out.push({ time: 0, text: intro ? "Intro" : "", kind: "music" });
  for (const l of lines) {
    const text = l.text.trim();
    const spoken = /^\(.*\)$/.test(text) || /^\[?(spoken|speaking|talking|intro speech)\b/i.test(text);
    out.push({ ...l, text, kind: !text ? "music" : spoken ? "spoken" : "sung" });
  }

  return out.filter((l, i) => !(l.kind === "music" && out[i - 1]?.kind === "music"));
}

function SyncedLyrics({
  lines,
  trackId,
  shift,
  song,
}: {
  lines: Line[];
  trackId: string;
  shift?: number;
  song: { title: string; artist: string; cover: string | null; color: string };
}) {
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [tapSync, setTapSync] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const userScroll = useRef(0);
  const { shown, active, offset } = useLineClock(lines, trackId, shift);

  useEffect(() => {
    const sync = () => setTapSync(true);
    const pick = () => (setPicking(true), setPicked([]));
    window.addEventListener("glint-lyrics-tapsync", sync);
    window.addEventListener("glint-lyrics-pick", pick);
    return () => {
      window.removeEventListener("glint-lyrics-tapsync", sync);
      window.removeEventListener("glint-lyrics-pick", pick);
    };
  }, []);

  useEffect(() => {
    if (Date.now() - userScroll.current < 3000) return;
    const el = refs.current[Math.max(0, active)];
    const b = box.current;
    if (el && b) b.scrollTo({ top: el.offsetTop - b.clientHeight * 0.38, behavior: "smooth" });
  }, [active]);

  return (
    <>
      {picking && (
        <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center">
          <div className="flex items-center gap-2 rounded-2xl bg-popover/95 p-2 pl-4 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
            <span className="mr-2 text-sm text-white/70">
              {picked.length ? `${picked.length} line${picked.length === 1 ? "" : "s"} picked` : "Click the lines for your card"}
            </span>
            {(["save", "copy"] as const).map((mode) => (
              <button
                key={mode}
                disabled={!picked.length}
                onClick={() => {
                  void exportCard(
                    {
                      kind: "lyrics",
                      lines: picked.map((i) => shown[i].text.replace(/^\((.*)\)$/, "$1")),
                      title: song.title,
                      artist: song.artist,
                      cover: song.cover ? (hiRes(song.cover) ?? song.cover) : null,
                      color: song.color,
                    },
                    `${song.title} lyrics`,
                    mode,
                  );
                  setPicking(false);
                }}
                className={clsx(
                  "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition disabled:opacity-40",
                  mode === "save" ? "bg-white text-black hover:bg-white/90" : "bg-white/10 hover:bg-white/15",
                )}
              >
                {mode === "save" ? <ImageDown className="size-4" /> : <Copy className="size-4" />}
                {mode === "save" ? "Save" : "Copy"}
              </button>
            ))}
            <button onClick={() => setPicking(false)} className="h-9 rounded-xl px-3 text-sm font-semibold text-white/60 hover:text-white">
              Cancel
            </button>
          </div>
        </div>
      )}
      {tapSync && (
        <div className="absolute inset-x-0 top-3 z-10 flex justify-center">
          <p className="flex items-center gap-3 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black shadow-xl">
            Click the line that's being sung right now
            <button onClick={() => setTapSync(false)} className="text-black/50 hover:text-black">
              Cancel
            </button>
          </p>
        </div>
      )}
      <div
        ref={box}
        onWheel={() => (userScroll.current = Date.now())}
        className="h-full overflow-y-auto py-[40vh] [mask-image:linear-gradient(transparent,black_18%,black_70%,transparent)] [&::-webkit-scrollbar]:hidden"
      >
        {shown.map((l, i) => (
          <button
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            onClick={() => {
              if (picking) {
                if (l.kind === "music") return;
                setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length >= 8 ? p : [...p, i].sort((a, b) => a - b)));
                return;
              }
              if (tapSync && l.kind !== "music") {
                setLyricsOffset(trackId, getHeardTime() - l.time);
                setTapSync(false);
              } else seek(Math.max(0, l.time + offset));
            }}
            className={clsx(
              "block w-full origin-left py-2.5 text-left leading-tight tracking-tight transition-all duration-500",
              l.kind === "spoken" ? "text-[26px] font-semibold italic" : "text-[34px] font-bold",
              i === active ? "scale-100 text-white" : "scale-[0.97] text-white/30 hover:text-white/60",
              tapSync && l.kind !== "music" && "hover:!text-white",
              picking && (picked.includes(i) ? "!scale-100 !text-white !blur-none rounded-xl bg-white/10 px-3" : "!blur-none hover:!text-white/70"),
              Math.abs(i - active) > 3 && i !== active && "blur-[1.5px]",
            )}
          >
            {l.kind === "music" ? (
              <span className="inline-flex items-center gap-4">
                <Music2 className={clsx("size-8 shrink-0", i === active && "animate-pulse")} strokeWidth={2.25} />
                {l.text && <span className="text-2xl font-semibold">{l.text}</span>}
              </span>
            ) : l.kind === "spoken" ? (
              <span className="inline-flex items-center gap-3">
                <Speech className="size-6 shrink-0 not-italic opacity-80" />
                {l.text.replace(/^\((.*)\)$/, "$1")}
              </span>
            ) : (
              l.text
            )}
          </button>
        ))}
      </div>
    </>
  );
}

function LyricsTools({ t, source, onTapSync }: { t: { id: string; title: string; artist: string }; source?: string; onTapSync(): void }) {
  const [open, setOpen] = useState<null | "timing" | "report">(null);
  const [offset, setOffset] = useState(() => lyricsOffset(t.id));
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    setOffset(lyricsOffset(t.id));
    setOpen(null);
  }, [t.id]);
  useEffect(() => {
    const on = (e: Event) => {
      const name = (e as CustomEvent<"timing" | "report">).detail;
      setOpen((o) => (o === name ? null : name));
      setOffset(lyricsOffset(t.id));
    };
    window.addEventListener("glint-lyrics-tool", on);
    return () => window.removeEventListener("glint-lyrics-tool", on);
  }, [t.id]);
  const nudge = (d: number) => {
    const v = Math.round((offset + d) * 10) / 10;
    setOffset(v);
    setLyricsOffset(t.id, v);
  };
  const send = () => {
    if (!reason) return;
    reportLyrics(t.id, source, reason, detail);
    setSent(true);
    setTimeout(() => {
      setSent(false);
      setReason(null);
      setDetail("");
      setOpen(reason === "out-of-sync" ? "timing" : null);
    }, 900);
  };
  return (
    <div className="absolute right-6 top-16 z-30 flex flex-col items-end gap-2">
      <AnimatePresence>
        {open === "timing" && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="w-72 rounded-2xl bg-popover/95 p-4 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
          >
            <p className="text-sm font-semibold">Lyrics timing</p>
            <p className="mt-0.5 text-xs text-white/50">Lines early or late? Nudge them, or click the line being sung.</p>
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => nudge(-0.5)}
                className="grid h-9 w-11 place-items-center rounded-lg bg-white/[0.08] text-sm font-semibold hover:bg-white/[0.14]"
              >
                −
              </button>
              <span className="flex-1 text-center text-sm font-semibold tabular-nums">
                {offset > 0 ? "+" : ""}
                {offset.toFixed(1)} s
              </span>
              <button
                onClick={() => nudge(0.5)}
                className="grid h-9 w-11 place-items-center rounded-lg bg-white/[0.08] text-sm font-semibold hover:bg-white/[0.14]"
              >
                +
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button onClick={() => (onTapSync(), setOpen(null))} className="h-9 rounded-lg bg-white text-xs font-semibold text-black hover:bg-white/90">
                Tap to sync
              </button>
              <button
                onClick={() => (setOffset(0), setLyricsOffset(t.id, 0))}
                className="h-9 rounded-lg bg-white/[0.08] text-xs font-semibold hover:bg-white/[0.14]"
              >
                Reset
              </button>
            </div>
          </motion.div>
        )}
        {open === "report" && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="w-[380px] rounded-3xl bg-popover/95 p-5 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
          >
            <p className="text-lg font-bold">Report lyrics</p>
            <p className="mt-0.5 truncate text-sm text-white/45">
              {t.title} · {t.artist}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  ["wrong-song", "Wrong song"],
                  ["wrong-words", "Wrong words"],
                  ["out-of-sync", "Out of sync"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => setReason(v)}
                  className={clsx(
                    "h-10 rounded-xl px-4 text-sm font-semibold transition",
                    reason === v ? "bg-white text-black" : "bg-white/[0.08] text-white/85 hover:bg-white/[0.14]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Add a detail (optional)"
              maxLength={300}
              className="mt-4 h-11 w-full rounded-xl bg-white/[0.06] px-4 text-sm outline-none ring-1 ring-inset ring-white/10 placeholder:text-white/35 focus:ring-white/25"
            />
            <button
              disabled={!reason || sent}
              onClick={send}
              className="mt-4 h-12 w-full rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-white/90 disabled:bg-white/20 disabled:text-white/50"
            >
              {sent ? "Thanks, got it" : "Send report"}
            </button>
            <p className="mt-2 text-center text-[11px] text-white/35">Wrong song / words: Glint tries another version. Out of sync: opens the timing.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
