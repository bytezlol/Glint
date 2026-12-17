import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Play, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { useLibrary } from "../lib/library";
import { useSettings } from "../lib/settings";
import { playTracks, playerNotice } from "../lib/player";
import { buildWave, WAVE_DISCOVERY, waveStyles } from "../lib/wave";
import type { Discovery } from "../lib/taste";
import { WaveDots } from "./WaveDots";
import { SelectionHighlight } from "./Transitions";

function useStart() {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const songs = await buildWave();
      if (songs.length) playTracks(songs, 0, { shuffle: false, wave: true });
      else playerNotice("No new matches right now. Try another style or check your connection.");
    } catch (e) {
      playerNotice(e instanceof Error ? e.message : "Couldn’t load My Wave.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, start };
}

type Origin = { x: number; y: number };

function Tune({ origin, onClose }: { origin: Origin; onClose(): void }) {
  const counts = useLibrary((s) => s.counts);
  const playlists = useLibrary((s) => s.playlists);
  const liked = useLibrary((s) => s.liked);
  const styles = useMemo(waveStyles, [counts, playlists, liked]);
  const saved = useSettings((s) => s.waveStyle);
  const taste = useSettings((s) => s.taste);
  const set = useSettings((s) => s.set);
  const [style, setStyle] = useState(styles.some((s) => s.id === saved) ? saved : "auto");
  const [discovery, setDiscovery] = useState<Discovery>(taste.discovery);
  const { busy, start } = useStart();

  const play = async () => {
    set({ waveStyle: style, taste: { ...taste, discovery } });
    await start();
    onClose();
  };

  const chip = (id: string, label: string) => (
    <button
      key={id}
      onClick={() => setStyle(id)}
      aria-pressed={style === id}
      className={clsx(
        "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold transition",
        style === id ? "bg-white/15 text-white ring-1 ring-inset ring-white/15" : "bg-white/[0.06] text-white/70 hover:bg-white/[0.1] hover:text-white",
      )}
    >
      {style === id && <Check className="size-4" />}
      {label}
    </button>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[90] grid place-items-center bg-black/45"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <motion.div
        initial={{ ...origin, scale: 0.18, opacity: 0 }}
        animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={{ duration: 0.34, ease: [0.2, 0.82, 0.24, 1], opacity: { duration: 0.12 } }}
        exit={{ ...origin, scale: 0.25, opacity: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.75, 0.4] } }}
        role="dialog"
        aria-modal="true"
        aria-label="Configure My Wave"
        className="max-h-[90dvh] w-[min(440px,94vw)] overflow-y-auto rounded-3xl bg-popover p-6 shadow-2xl ring-1 ring-inset ring-white/[0.08]"
      >
        <div className="mb-5 flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold">Configure My Wave</h2>
            <p className="mt-1 text-sm text-white/50">Choose a style and how much new music to hear.</p>
          </div>
          <button autoFocus onClick={onClose} aria-label="Close" className="focus-ring grid size-8 place-items-center rounded-full text-white/50 hover:bg-white/[0.08] hover:text-white">
            <X className="size-4" />
          </button>
        </div>

        <p className="mb-2.5 text-sm font-bold">Style</p>
        <div className="flex flex-wrap gap-2">
          {chip("auto", "Auto")}
          {styles.map((s) => chip(s.id, s.label))}
        </div>
        {!styles.length && <p className="mt-2.5 text-sm text-white/45">Listen to a few more tracks and your styles will appear here.</p>}

        <p className="mb-2.5 mt-6 text-sm font-bold">Discovery</p>
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white/[0.04] p-1">
          {WAVE_DISCOVERY.map((d) => (
            <button
              key={d.id}
              onClick={() => setDiscovery(d.id)}
              aria-pressed={discovery === d.id}
              className={clsx("focus-ring relative isolate rounded-xl py-2 text-center transition-colors", discovery === d.id ? "text-white" : "text-white/55 hover:text-white")}
            >
              {discovery === d.id && <SelectionHighlight id="wave-discovery" />}
              <span className="block text-sm font-bold">{d.label}</span>
              <span className="block text-xs text-white/45">{d.hint}</span>
            </button>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2">
          <button onClick={onClose} className="h-12 rounded-2xl bg-white/[0.07] text-[15px] font-bold transition hover:bg-white/[0.12]">
            Cancel
          </button>
          <button
            onClick={() => void play()}
            disabled={busy}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-bold text-black transition hover:bg-white/90 disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4 fill-black" />}
            Play
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function MyWave() {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const light = useSettings((s) => s.theme === "white");
  const { busy, start } = useStart();
  return (
    <section className="@container relative mb-12 py-9 md:px-8" aria-label="My Wave">
      <div className="relative @3xl:static">
        <h2 className="text-[44px] font-black leading-[0.9] tracking-tight">
          My
          <br />
          <span className="text-[64px] text-accent">Wave</span>
        </h2>
        <WaveDots light={light} />
      </div>
      <p className="mt-3 max-w-sm text-sm text-white/55">Discover new songs based on your playlists, likes and listening history.</p>
      <div className="mt-5 flex gap-2">
        <button
          onClick={() => void start()}
          disabled={busy}
          className="focus-ring flex h-10 w-36 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-black transition hover:brightness-110 motion-safe:hover:scale-[1.025] motion-safe:active:scale-95 disabled:opacity-60"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4 fill-black" />}
          Play
        </button>
        <button
          ref={trigger}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setOrigin({ x: rect.left + rect.width / 2 - window.innerWidth / 2, y: rect.top + rect.height / 2 - window.innerHeight / 2 });
          }}
          aria-label="Configure My Wave"
          aria-expanded={!!origin}
          aria-haspopup="dialog"
          className="focus-ring grid size-10 place-items-center rounded-xl bg-white/[0.08] transition hover:bg-white/[0.14] motion-safe:active:scale-90"
        >
          <SlidersHorizontal className="size-4" />
        </button>
      </div>
      {createPortal(
        <AnimatePresence onExitComplete={() => trigger.current?.focus({ preventScroll: true })}>
          {origin && <Tune origin={origin} onClose={() => setOrigin(null)} />}
        </AnimatePresence>,
        document.body,
      )}
    </section>
  );
}
