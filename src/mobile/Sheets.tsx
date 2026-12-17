import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import { Moon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { create } from "zustand";
import { Equalizer, SpeedPitch } from "../components/SoundPanel";
import { cancelSleep, sleepAtEnd, sleepIn, useSleep } from "./sleep";

type SheetName = "sound" | "sleep";

const useSheet = create<{ open: SheetName | null }>(() => ({ open: null }));
export const openSheet = (open: SheetName) => useSheet.setState({ open });
const closeSheet = () => useSheet.setState({ open: null });

function BottomSheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <motion.div className="fixed inset-0 z-[70]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-black/60" onClick={closeSheet} />
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 34, stiffness: 380 }}
        className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-3xl bg-popover px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2"
      >
        <motion.div
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.6 }}
          onDragEnd={(_, info) => (info.offset.y > 80 || info.velocity.y > 500) && closeSheet()}
          className="touch-none pb-3 pt-1"
        >
          <div className="mx-auto h-1 w-10 rounded-full bg-white/25" />
          <h2 className="mt-4 text-[20px] font-bold tracking-[-0.02em]">{title}</h2>
        </motion.div>
        {children}
      </motion.div>
    </motion.div>
  );
}

function SoundSheet() {
  const [tab, setTab] = useState<"eq" | "speed">("eq");
  return (
    <BottomSheet title="Sound">
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1">
        {(["eq", "speed"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx("h-9 rounded-lg text-[14px] font-semibold", tab === t ? "bg-white/[0.14] text-white" : "text-white/55")}>
            {t === "eq" ? "Equalizer" : "Speed & pitch"}
          </button>
        ))}
      </div>
      {tab === "eq" ? <Equalizer /> : <SpeedPitch />}
    </BottomSheet>
  );
}

const PRESETS = [5, 10, 15, 30, 45, 60];

function useCountdown(until: number | null) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [until]);
  if (!until) return null;
  const left = Math.max(0, Math.round((until - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}

function SleepSheet() {
  const { until, endOfTrack } = useSleep();
  const left = useCountdown(until);
  const [custom, setCustom] = useState(20);
  const pick = (run: () => void) => {
    run();
    closeSheet();
  };
  return (
    <BottomSheet title="Sleep timer">
      {(until || endOfTrack) && (
        <div className="mb-5 flex items-center gap-3 rounded-2xl bg-accent/15 p-4 ring-1 ring-inset ring-accent/30">
          <Moon className="size-5 text-accent" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold">{endOfTrack ? "Stops after this song" : `Stops in ${left}`}</p>
            <p className="text-[13px] text-white/55">Music pauses on its own</p>
          </div>
          <button onClick={cancelSleep} className="h-9 rounded-full bg-white/[0.1] px-4 text-[13px] font-bold">
            Turn off
          </button>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((m) => (
          <button key={m} onClick={() => pick(() => sleepIn(m))} className="h-14 rounded-2xl bg-white/[0.07] text-[15px] font-bold active:bg-white/[0.14]">
            {m === 60 ? "1 hour" : `${m} min`}
          </button>
        ))}
      </div>
      <button onClick={() => pick(sleepAtEnd)} className="mt-2 h-14 w-full rounded-2xl bg-white/[0.07] text-[15px] font-bold active:bg-white/[0.14]">
        End of this song
      </button>
      <div className="mt-6 rounded-2xl bg-white/[0.04] p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-[15px] font-bold">Custom</p>
          <p className="text-[22px] font-extrabold tabular-nums">
            {custom >= 60 ? `${Math.floor(custom / 60)} h ${custom % 60 ? `${custom % 60} min` : ""}` : `${custom} min`}
          </p>
        </div>
        <input type="range" min={1} max={180} value={custom} onChange={(e) => setCustom(Number(e.target.value))} className="mt-4 w-full accent-[var(--color-accent)]" aria-label="Minutes" />
        <button onClick={() => pick(() => sleepIn(custom))} className="mt-4 h-12 w-full rounded-full bg-white text-[15px] font-bold text-black">
          Start timer
        </button>
      </div>
    </BottomSheet>
  );
}

export function Sheets() {
  const open = useSheet((s) => s.open);
  return (
    <AnimatePresence>
      {open === "sound" && <SoundSheet key="sound" />}
      {open === "sleep" && <SleepSheet key="sleep" />}
    </AnimatePresence>
  );
}
