import { openMenu } from "./ContextMenu";
import { trackMenu } from "../lib/menus";
import { ArtistLinks } from "./ArtistLinks";
import { Film, ListMusic, Music2, Orbit, PanelRight, SlidersHorizontal, Loader2, Maximize2, Mic2, Radio, Volume1, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Cover } from "./Cover";
import { SoundPanel } from "./SoundPanel";
import { useFx } from "../lib/effects";
import { GlintMark } from "./Logo";
import { Slider } from "./Slider";
import { Progress } from "./Progress";
import { Popover } from "./Popover";
import { TrackPlayCover } from "./TrackList";
import {
  cycleRepeat,
  next,
  playAt,
  prev,
  removeFromQueue,
  seek,
  setNowPlayingOpen,
  setVolume,
  switchToAudio,
  toggle,
  toggleMute,
  toggleShuffle,
  toggleSpatial,
  usePlayer,
  watchVideo,
} from "../lib/player";
import { fmtTime } from "../lib/types";
import { useSettings } from "../lib/settings";
import { useCoverColor } from "../lib/color";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, ShuffleIcon } from "./PlayerIcons";
import { SaveButton } from "./SaveSheet";
import { canWatch, hasVideo } from "../lib/video";

export function PlayerBar() {
  const t = usePlayer((s) => s.current());
  const video = usePlayer((s) => s.video);
  const findingVideo = usePlayer((s) => s.findingVideo);
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const spatial = usePlayer((s) => s.spatial);
  const nowPanel = useSettings((s) => s.nowPanel);
  const setSettings = useSettings((s) => s.set);
  const [queueOpen, setQueueOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);

  useEffect(() => {
    const toggleQueue = () => setQueueOpen((o) => !o);
    window.addEventListener("glint-toggle-queue", toggleQueue);
    return () => window.removeEventListener("glint-toggle-queue", toggleQueue);
  }, []);

  const page = useSettings((st) => st.route.page);
  const fxActive = useFx((s) => s.eqOn || s.reverb || s.speed !== 1 || s.pitch !== 0);
  const color = useCoverColor(t?.cover, t?.album || t?.title);
  if (!t) return null;
  const radio = t.kind === "radio";
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div className="relative z-30">
      <div className="relative grid h-[76px] grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-6 border-t border-line bg-inverse px-3 pr-4">
        <div className="flex min-w-0 items-center gap-3" onContextMenu={(e) => t.kind !== "radio" && openMenu(e, trackMenu(t))}>
          <button onClick={() => setNowPlayingOpen(true)} className="focus-ring group relative shrink-0 rounded-xl" aria-label="Open now playing">
            <Cover src={t.cover} seed={t.album || t.title} className="size-12" rounded="rounded-lg" />
            <span className="absolute inset-0 grid place-items-center rounded-xl bg-black/50 opacity-0 transition group-hover:opacity-100">
              <Maximize2 className="size-4" />
            </span>
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold hover:underline">{t.title}</p>
            <p className="flex items-center gap-1.5 truncate text-xs text-white/60">
              {t.explicit && <span className="grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-white/25 text-[9px] font-bold text-black">E</span>}
              <ArtistLinks t={t} />
            </p>
          </div>
          {!radio && <SaveButton track={t} className="ml-1.5 p-1" />}
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <Ctl
              label={shuffle === "smart" ? "Smart shuffle (click to turn off)" : shuffle === "on" ? "Shuffle (click for smart shuffle)" : "Shuffle"}
              on={shuffle !== "off"}
              onClick={toggleShuffle}
              disabled={radio}
            >
              <ShuffleIcon className="size-[17px]" />
              {shuffle === "smart" && <GlintMark className="absolute -right-0.5 top-0 size-2.5 text-white" />}
            </Ctl>
            <Ctl label="Previous" onClick={prev}>
              <PrevIcon className="size-4" />
            </Ctl>
            <button
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
              className="focus-ring mx-1 grid size-9 place-items-center rounded-full bg-white text-black transition hover:scale-105 active:scale-95"
            >
              {buffering ? <Loader2 className="size-4 animate-spin" /> : playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
            </button>
            <Ctl label="Next" onClick={() => next()}>
              <NextIcon className="size-4" />
            </Ctl>
            <Ctl label={`Repeat: ${repeat}`} on={repeat !== "off"} onClick={cycleRepeat} disabled={radio}>
              <RepeatIcon className="size-[17px]" one={repeat === "one"} />
            </Ctl>
          </div>
          {radio ? (
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              <span className="size-1.5 rounded-full bg-red-400" /> Live
            </p>
          ) : (
            <Progress
              duration={duration}
              className="flex w-full max-w-[640px] items-center gap-2 text-[11px] tabular-nums text-white/60"
              label="w-10"
              hint={fmtTime}
              fill={`linear-gradient(90deg, color-mix(in oklab, ${color} 70%, var(--color-white)), var(--color-white))`}
            />
          )}
        </div>

        <div className="flex items-center justify-end gap-1">
          {canWatch(t) && (
            <Ctl label={video ? "Switch to audio" : findingVideo ? "Cancel video search" : hasVideo(t) ? "Watch video" : "Find music video"}
              on={!!video} onClick={() => video || findingVideo ? switchToAudio() : void watchVideo(t)}>
              {findingVideo ? <Loader2 className="size-4 animate-spin" /> : video ? <Music2 className="size-4" /> : <Film className="size-[17px]" />}
            </Ctl>
          )}
          {!video && (
            <>
              <div className="relative" data-sound-toggle>
                <Ctl label="Sound: equalizer, speed & pitch" on={soundOpen || fxActive} onClick={() => setSoundOpen((o) => !o)}>
                  <SlidersHorizontal className="size-4" />
                </Ctl>
                <SoundPanel open={soundOpen} onClose={() => setSoundOpen(false)} />
              </div>
              <Ctl label={spatial ? "3D audio on (best with headphones)" : "3D audio"} on={spatial} onClick={toggleSpatial} disabled={radio}>
                <Orbit className="size-4" />
              </Ctl>
              <Ctl label="Lyrics" onClick={() => setNowPlayingOpen(true)} disabled={radio}>
                {radio ? <Radio className="size-4" /> : <Mic2 className="size-4" />}
              </Ctl>
              {PANEL_PAGES.includes(page) && (
                <Ctl label="Now playing view" on={nowPanel} onClick={() => setSettings({ nowPanel: !nowPanel })}>
                  <PanelRight className="size-4" />
                </Ctl>
              )}
            </>
          )}
          <div className="relative">
            <Ctl label="Queue" on={queueOpen} onClick={() => setQueueOpen((o) => !o)}>
              <ListMusic className="size-4" />
            </Ctl>
            <Queue open={queueOpen} onClose={() => setQueueOpen(false)} />
          </div>
          <Ctl label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
            <VolIcon className="size-4" />
          </Ctl>
          <Slider value={muted ? 0 : volume} max={1} onChange={setVolume} className="w-24" />
        </div>
      </div>
    </div>
  );
}

export const PANEL_PAGES = ["playlist", "liked", "mix", "item", "album", "recent", "library", "local", "cached"];

function Queue({ open, onClose }: { open: boolean; onClose(): void }) {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const shuffle = usePlayer((s) => s.shuffle);
  return (
    <Popover open={open} onClose={onClose} className="!bottom-12 !top-auto w-96 origin-bottom-right">
      <div className="flex items-center justify-between px-2 pb-2 pt-1">
        <p className="text-xs font-semibold text-muted">Up next · {Math.max(0, queue.length - index - 1)}</p>
        {shuffle === "smart" && (
          <p className="flex items-center gap-1 text-[11px] font-semibold text-white/80">
            <GlintMark className="size-3" /> Smart shuffle
          </p>
        )}
      </div>
      <div className="max-h-96 overflow-y-auto">
        {queue.map((q, i) => (
          <div
            key={`${q.id}-${i}`}
            className={clsx(
              "group flex items-center gap-3 rounded-xl px-2 py-1.5",
              i === index ? "bg-white/[0.07]" : "hover:bg-white/[0.04]",
              i < index && "opacity-45",
            )}
          >
            <button onClick={() => playAt(i)} className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left">
              <TrackPlayCover t={q} className="size-9" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{q.title}</span>
                <span className="flex items-center gap-1 truncate text-xs text-muted">
                  {q.recommended && <GlintMark className="size-3 shrink-0 text-white/80" />}
                  <span className="truncate">{q.recommended ? `Recommended · ${q.artist}` : q.artist}</span>
                </span>
              </span>
            </button>
            {i !== index && (
              <button
                onClick={() => removeFromQueue(i)}
                aria-label="Remove from queue"
                className="rounded-md p-1 text-faint opacity-0 transition hover:text-white group-hover:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </Popover>
  );
}

function Ctl({ label, onClick, on, disabled, children }: { label: string; onClick(): void; on?: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={clsx(
        "focus-ring relative grid size-8 place-items-center transition hover:scale-105 disabled:pointer-events-none disabled:opacity-30",
        on ? "text-white" : "text-white/65 hover:text-white",
      )}
    >
      {children}
      {on && <span className="absolute -bottom-1 size-1 rounded-full bg-white" />}
    </button>
  );
}
