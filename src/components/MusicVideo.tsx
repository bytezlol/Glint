import { useCallback, useEffect, useRef, useState } from "react";
import { Captions, ChevronDown, ChevronUp, Clock3, Loader2, Maximize, Minimize, Minus, Music2, Pause, Play, Plus, RotateCcw, Volume2, VolumeX } from "lucide-react";
import clsx from "clsx";
import { activeLyric, lyricsOffset, setLyricsOffset, useLyrics } from "../lib/lyrics";
import { setVolume, switchToAudio, toggle, toggleMute, usePlayer, usePlayhead, watchVideo } from "../lib/player";
import { fmtTime, type Track } from "../lib/types";
import { hasVideo } from "../lib/video";
import { sources, toTrack, useQuery } from "../lib/sources";
import { useBlocked } from "../lib/blocked";
import { useIdle } from "../lib/visible";
import { VideoSurface } from "./VideoSurface";
import { Cover } from "./Cover";
import { Progress } from "./Progress";
import { Slider } from "./Slider";

const button = "focus-ring inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-semibold text-white/85 transition hover:bg-white/10 hover:text-white motion-safe:active:scale-95 [&_svg]:size-[17px]";

function VideoLyrics({ track, offset }: { track: Track; offset: number }) {
  const { id, lyrics, loading } = useLyrics(track, false);
  const lines = lyrics?.synced ? lyrics.lines : null;
  const index = usePlayhead((s) => lines ? activeLyric(lines, s.time - offset + 0.12) : -1);
  const local = track.kind === "local";
  const status = loading || id !== track.id ? "Finding lyrics…" : !lines ? "No synced lyrics available" : "";
  const text = lines?.[index]?.text;
  return (
    <div className={clsx("pointer-events-none flex shrink-0 items-center justify-center px-6 text-center", local ? "absolute inset-x-0 bottom-[8%]" : "h-[clamp(64px,9vh,112px)]")}>
      {status ? <span className="rounded-full bg-black/70 px-4 py-2 text-sm text-white/70">{status}</span> : text ? (
        <p key={index} className={clsx("video-line max-w-[90%] text-balance text-[clamp(18px,2vw,40px)] font-bold leading-tight tracking-tight text-white", local && "rounded-xl bg-black/65 px-5 py-2.5")}>
          {text}
        </p>
      ) : <Music2 aria-hidden className="size-5 text-white/45" />}
    </div>
  );
}

function VideoControls() {
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  return (
    <div className="flex h-14 shrink-0 items-center gap-4 px-6">
      <button className={button} aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
        {buffering ? <Loader2 className="animate-spin" /> : playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
      </button>
      <Progress duration={duration} label="w-12" className="flex flex-1 items-center gap-3 text-xs tabular-nums text-white/75" hint={fmtTime} />
      <button className={button} aria-label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>{muted ? <VolumeX /> : <Volume2 />}</button>
      <Slider className="w-24" value={muted ? 0 : volume} max={1} onChange={setVolume} />
    </div>
  );
}

export function VideoCards({ tracks, grid = false }: { tracks: Track[]; grid?: boolean }) {
  return (
    <div className={clsx("grid gap-4 pb-2", grid ? "grid-cols-[repeat(auto-fill,minmax(210px,1fr))]" : "grid-flow-col auto-cols-[clamp(178px,16vw,280px)] overflow-x-auto")}>
      {tracks.map((t) => (
        <button key={t.id} title={t.title} aria-label={`Watch ${t.title} by ${t.artist}`} onClick={() => void watchVideo(t)}
          className="focus-ring group min-w-0 text-left">
          <div className="on-art relative aspect-video overflow-hidden rounded-xl bg-white/[0.05]">
            <Cover src={t.cover} className="size-full motion-safe:transition-transform motion-safe:group-hover:scale-105" rounded="" />
            <span className="absolute inset-0 grid place-items-center bg-black/10 transition-colors group-hover:bg-black/35">
              <Play className="size-7 fill-current drop-shadow-lg transition-transform motion-safe:group-hover:scale-110" />
            </span>
            {!!t.duration && <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums">{fmtTime(t.duration)}</span>}
          </div>
          <p className="mt-2 truncate text-sm font-bold">{t.title}</p>
          <p className="truncate text-xs text-white/55">{t.artist}</p>
        </button>
      ))}
    </div>
  );
}

function RelatedVideos({ track }: { track: Track }) {
  const blocked = useBlocked((s) => s.ids);
  const query = `${track.artist} official music video`;
  const result = useQuery(`search:youtube:${query}`, () => sources.search(query, "youtube"));
  const videos = (result.data?.tracks ?? []).map(toTrack).filter((t) => t.id !== track.id && !blocked.has(t.id) && hasVideo(t));
  if (!videos.length) return <p className="py-4 text-sm text-white/55">{result.loading ? "Finding videos…" : "No related videos found."}</p>;
  return <VideoCards tracks={videos.slice(0, 12)} />;
}

export function MusicVideo({ track }: { track: Track }) {
  const root = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);
  const [lyrics, setLyrics] = useState(() => localStorage.getItem("glint-video-lyrics") === "1");
  const [timing, setTiming] = useState(false);
  const [offset, setOffset] = useState(() => lyricsOffset(track.id));
  const [related, setRelated] = useState(false);
  const [quality, setQuality] = useState("Auto");
  const [loaded, setLoaded] = useState(false);
  const ready = useCallback(() => setLoaded(true), []);
  const local = track.kind === "local";
  const immersive = full && local;
  const playing = usePlayer((s) => s.playing);
  const idle = useIdle(2500, immersive && playing);
  const hide = immersive && idle && playing && !timing;
  const fade = clsx("motion-safe:transition-opacity", hide && "pointer-events-none opacity-0");
  const changeOffset = (value: number) => {
    const next = Math.round(value * 10) / 10;
    setLyricsOffset(track.id, next);
    setOffset(next);
  };
  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen().catch(() => window.glint?.fullscreen());
  }, []);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === root.current);
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      if (e.key.toLowerCase() === "f") fullscreen();
      if (e.key === "Escape" && !document.fullscreenElement) switchToAudio();
    };
    document.addEventListener("fullscreenchange", update);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      window.removeEventListener("keydown", key);
    };
  }, [fullscreen]);
  return (
    <section ref={root} aria-label="Music video" className={clsx("on-art absolute inset-0 z-30 flex min-h-0 flex-col overflow-hidden bg-black", hide && "cursor-none [&_*]:!cursor-none")}>
      <header className={clsx("flex h-[60px] shrink-0 items-center gap-1 px-5", immersive && "absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/90 to-black/40", fade)}>
        <div className="mr-auto min-w-0 pr-5">
          <h1 className="truncate text-base font-extrabold tracking-tight">{track.title}</h1>
          <p className="truncate text-xs font-medium text-white/55">{track.artist}</p>
        </div>
        {loaded ? (
          <span className="mr-3 rounded-md border border-white/20 px-1.5 py-0.5 text-[11px] font-bold text-white/75" title={local ? "Source resolution" : "Change quality in YouTube player settings"}>{quality}</span>
        ) : <Loader2 aria-label="Loading video" className="mr-3 size-4 animate-spin text-white/60" />}
        <button className={button} onClick={switchToAudio}><Music2 /> Switch to audio</button>
        <span className="mx-1 h-4 w-px bg-white/15" />
        <button className={clsx(button, lyrics && "bg-white/15 text-white")} title="Toggle synced lyrics" aria-pressed={lyrics}
          onClick={() => {
            localStorage.setItem("glint-video-lyrics", lyrics ? "0" : "1");
            setLyrics(!lyrics);
            setTiming(false);
          }}>
          <Captions /> Lyrics
        </button>
        {lyrics && <button className={button} title="Lyrics timing" aria-label="Lyrics timing" aria-expanded={timing} onClick={() => setTiming(!timing)}><Clock3 /></button>}
        <button className={button} aria-label={full ? "Exit fullscreen" : "Fullscreen with lyrics"} title={full ? "Exit fullscreen" : "Fullscreen with lyrics"} onClick={fullscreen}>
          {full ? <Minimize /> : <Maximize />}
        </button>
      </header>
      {timing && (
        <div className={clsx("flex shrink-0 items-center justify-end gap-1 px-5 pb-2 text-xs", immersive && "absolute right-0 top-[60px] z-10 rounded-bl-2xl bg-black/70 pt-2")}>
          <span className="mr-2 text-white/60">Lyrics timing</span>
          <button className={button} aria-label="Lyrics 0.5 seconds earlier" onClick={() => changeOffset(offset - 0.5)}><Minus /></button>
          <output className="w-14 text-center font-bold tabular-nums">{offset > 0 ? "+" : ""}{offset.toFixed(1)} s</output>
          <button className={button} aria-label="Lyrics 0.5 seconds later" onClick={() => changeOffset(offset + 0.5)}><Plus /></button>
          <button className={button} aria-label="Reset lyrics timing" onClick={() => changeOffset(0)}><RotateCcw /></button>
        </div>
      )}
      <div className="relative min-h-[200px] flex-1">
        <VideoSurface track={track} quality={setQuality} ready={ready} />
        {lyrics && local && <VideoLyrics track={track} offset={offset} />}
      </div>
      {lyrics && !local && <VideoLyrics track={track} offset={offset} />}
      {!full && !local && (
        <div className="max-h-[28%] shrink-0 overflow-y-auto px-6">
          <button aria-expanded={related} onClick={() => setRelated(!related)} className="flex h-10 items-center gap-2 text-sm font-bold text-white/80 hover:text-white">
            Related music videos {related ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </button>
          {related && <RelatedVideos track={track} />}
        </div>
      )}
      {immersive && (
        <div className={clsx("absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent pt-3", fade)}>
          <VideoControls />
        </div>
      )}
    </section>
  );
}
