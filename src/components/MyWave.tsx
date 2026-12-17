import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Play, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { useLibrary } from "../lib/library";
import { useSettings } from "../lib/settings";
import { playTracks, playerNotice } from "../lib/player";
import { buildWave, WAVE_DISCOVERY, waveStyles } from "../lib/wave";
import type { Discovery } from "../lib/taste";
import { WaveDots } from "./WaveDots";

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

function Tune({ onClose }: { onClose(): void }) {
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
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] grid place-items-center bg-black/60" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        initial={{ scale: 0.96, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.96, y: 8 }}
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
          <button onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full text-white/50 hover:bg-white/[0.08] hover:text-white">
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
              className={clsx("rounded-xl py-2 text-center transition", discovery === d.id ? "bg-white/[0.1] text-white" : "text-white/55 hover:text-white")}
            >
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
  const [tuning, setTuning] = useState(false);
  const light = useSettings((s) => s.theme === "white");
  const { busy, start } = useStart();
  return (
    <section className="wave-banner relative isolate mb-12 overflow-hidden rounded-3xl px-8 py-9 ring-1 ring-inset ring-white/[0.07]">
      <WaveDots light={light} />
      <h2 className="wave-heading text-[42px] font-extrabold leading-[1.03] tracking-[-0.06em]">
        My
        <br />
        <span className="text-[70px]">Wave</span>
      </h2>
      <div className="mt-7 flex gap-2">
        <button
          onClick={() => void start()}
          disabled={busy}
          className="focus-ring flex h-10 w-36 items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold text-black transition hover:bg-white/90 disabled:opacity-60"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4 fill-black" />}
          Play
        </button>
        <button
          onClick={() => setTuning(true)}
          aria-label="Configure My Wave"
          className="focus-ring grid h-10 w-14 place-items-center rounded-xl bg-white/[0.11] transition hover:bg-white/[0.18]"
        >
          <SlidersHorizontal className="size-4" />
        </button>
      </div>
      {createPortal(<AnimatePresence>{tuning && <Tune onClose={() => setTuning(false)} />}</AnimatePresence>, document.body)}
    </section>
  );
}
