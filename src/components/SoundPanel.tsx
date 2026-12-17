import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { BANDS, bandLabel, PRESETS, useFx } from "../lib/effects";
import { askConfirm } from "./ConfirmDialog";

type EqTab = "enhance" | "genres" | "accents" | "mine";
const SPEEDS = [0.8, 0.9, 1, 1.15, 1.25, 1.35];

export function SoundPanel({ open, onClose }: { open: boolean; onClose(): void }) {
  const [tab, setTab] = useState<"eq" | "speed">("eq");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-sound-toggle]") && onClose();
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={box}
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.15 }}
          className="absolute bottom-12 right-0 z-50 w-[330px] origin-bottom-right rounded-3xl border border-white/10 bg-popover/97 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl"
        >
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.05] p-1">
            {(["eq", "speed"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={clsx("h-8 rounded-lg text-[13px] font-semibold transition", tab === t ? "bg-white/[0.12] text-white" : "text-white/50 hover:text-white")}>
                {t === "eq" ? "Equalizer" : "Speed & pitch"}
              </button>
            ))}
          </div>
          {tab === "eq" ? <Equalizer /> : <SpeedPitch />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Equalizer() {
  const fx = useFx();
  const [tab, setTab] = useState<EqTab>("enhance");
  const list = tab === "mine" ? fx.mine : PRESETS[tab];
  const pick = (name: string, gains: number[]) => useFx.setState({ eqOn: true, preset: name, gains: [...gains] });
  const setBand = (i: number, v: number) => useFx.setState((s) => ({ eqOn: true, preset: null, gains: s.gains.map((g, j) => (j === i ? v : g)) }));
  const saveMine = () => {
    const name = prompt("Name this sound", `My sound ${fx.mine.length + 1}`)?.trim();
    if (name) useFx.setState((s) => ({ mine: [...s.mine.filter((m) => m.name !== name), { name, gains: [...s.gains] }], preset: name }));
  };

  return (
    <div>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-base font-bold">Equalizer</p>
          <p className="text-xs text-white/45">Shape the sound band by band</p>
        </div>
        <Toggle on={fx.eqOn} onChange={(v) => useFx.setState({ eqOn: v })} />
      </div>

      <div className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-white/[0.04] p-1">
        {(["enhance", "genres", "accents", "mine"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx("h-8 rounded-lg text-[13px] font-semibold capitalize transition", tab === t ? "bg-white/[0.12] text-white" : "text-white/45 hover:text-white")}>
            {t}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {list.map((p) => (
          <button
            key={p.name}
            onClick={() => pick(p.name, p.gains)}
            onContextMenu={(e) => {
              if (tab !== "mine") return;
              e.preventDefault();
              void askConfirm({ title: `Delete “${p.name}”?`, body: "This can't be undone.", action: "Delete", danger: true }).then((ok) => ok && useFx.setState((s) => ({ mine: s.mine.filter((m) => m.name !== p.name) })));
            }}
            className={clsx("h-9 truncate rounded-lg px-2 text-[13px] font-semibold transition", fx.eqOn && fx.preset === p.name ? "bg-white text-black" : "bg-white/[0.06] text-white/85 hover:bg-white/[0.12]")}
          >
            {p.name}
          </button>
        ))}
        {tab === "mine" && (
          <button onClick={saveMine} className="h-9 rounded-lg border border-dashed border-white/20 text-[13px] font-semibold text-white/60 hover:border-white/40 hover:text-white">
            + Save current
          </button>
        )}
      </div>
      {tab === "mine" && fx.mine.length === 0 && <p className="mt-2 text-[11px] text-white/35">Move the bands, then save it here. Right-click one to delete it.</p>}

      <div className={clsx("mt-5 grid grid-cols-10 gap-1 transition", !fx.eqOn && "opacity-40")}>
        {BANDS.map((f, i) => (
          <div key={f} className="flex flex-col items-center gap-2">
            <span className="text-[11px] font-semibold tabular-nums text-white/60">{fx.gains[i] > 0 ? "+" : ""}{Math.round(fx.gains[i])}</span>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={fx.gains[i]}
              onChange={(e) => setBand(i, Number(e.target.value))}
              onDoubleClick={() => setBand(i, 0)}
              aria-label={`${bandLabel(f)} Hz`}
              className="eq-slider h-32 w-5"
            />
            <span className="text-[10px] text-white/40">{bandLabel(f)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SpeedPitch() {
  const fx = useFx();
  const setSpeed = (v: number) => useFx.setState({ speed: Math.round(Math.max(0.5, Math.min(2, v)) * 100) / 100 });
  const setPitch = (v: number) => useFx.setState({ pitch: Math.round(Math.max(-12, Math.min(12, v)) * 10) / 10 });

  const heardPitch = fx.link ? 12 * Math.log2(fx.speed) + fx.pitch : fx.pitch;
  return (
    <div>
      <div className="grid grid-cols-6 gap-1 rounded-xl bg-white/[0.04] p-1">
        {SPEEDS.map((s) => (
          <button key={s} onClick={() => setSpeed(s)} className={clsx("h-8 rounded-lg text-[12px] font-bold transition", Math.abs(fx.speed - s) < 0.001 ? "bg-white/[0.14] text-white" : "text-white/50 hover:text-white")}>
            x{s.toFixed(s === 1 ? 1 : s * 100 % 10 ? 2 : 1)}
          </button>
        ))}
      </div>

      <p className="mt-5 text-sm font-bold">Speed</p>
      <Ruler value={fx.speed} min={0.5} max={2} perPx={0.004} onChange={setSpeed} />
      <Stepper onMinus={() => setSpeed(fx.speed - 0.05)} onPlus={() => setSpeed(fx.speed + 0.05)} onReset={() => setSpeed(1)}>
        x{fx.speed.toFixed(2)}
      </Stepper>

      <p className="mt-5 text-sm font-bold">Pitch</p>
      <Ruler value={fx.pitch} min={-12} max={12} perPx={0.04} onChange={setPitch} />
      <Stepper onMinus={() => setPitch(fx.pitch - 0.5)} onPlus={() => setPitch(fx.pitch + 0.5)} onReset={() => setPitch(0)}>
        {heardPitch > 0 ? "+" : ""}
        {heardPitch.toFixed(1)} st
      </Stepper>

      <div className="mt-5 space-y-4">
        <Row title="Link speed to pitch" hint="Vinyl & tape style: speed alters pitch">
          <Toggle on={fx.link} onChange={(v) => useFx.setState({ link: v })} />
        </Row>
        <Row title="Keep across tracks" hint="Keeps settings active for upcoming tracks">
          <Toggle on={fx.keep} onChange={(v) => useFx.setState({ keep: v })} />
        </Row>
        <Row title={<span className="inline-flex items-center gap-1.5">Reverb <Sparkles className="size-3.5" /></span>} hint="Atmospheric space & ambient depth">
          <Toggle on={fx.reverb} onChange={(v) => useFx.setState({ reverb: v })} />
        </Row>
      </div>
    </div>
  );
}

function Ruler({ value, min, max, perPx, onChange }: { value: number; min: number; max: number; perPx: number; onChange(v: number): void }) {
  const drag = useRef<{ x: number; v: number } | null>(null);
  const shift = ((value - min) / perPx) % 12;
  return (
    <div
      className="relative mt-2 h-10 cursor-ew-resize touch-none select-none overflow-hidden"
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, v: value };
      }}
      onPointerMove={(e) => drag.current && onChange(Math.max(min, Math.min(max, drag.current.v - (e.clientX - drag.current.x) * perPx)))}
      onPointerUp={() => (drag.current = null)}
      onDoubleClick={() => onChange(min < 0 ? 0 : 1)}
    >
      <div
        className="absolute inset-x-0 bottom-0 h-7 [mask-image:linear-gradient(90deg,transparent,black_20%,black_80%,transparent)]"
        style={{
          backgroundImage: "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.35) 0 2px, transparent 2px 12px)",
          backgroundPositionX: `${-shift}px`,
          backgroundSize: "100% 100%",
        }}
      />
      <div className="absolute bottom-0 left-1/2 h-7 w-[3px] -translate-x-1/2 rounded bg-white" />
      <div className="absolute left-1/2 top-0 -translate-x-1/2 border-x-[7px] border-t-[9px] border-x-transparent border-t-white/70" />
    </div>
  );
}

function Stepper({ onMinus, onPlus, onReset, children }: { onMinus(): void; onPlus(): void; onReset(): void; children: ReactNode }) {
  return (
    <div className="mt-2 flex items-center justify-between">
      <button onClick={onMinus} aria-label="Less" className="grid size-9 place-items-center rounded-lg bg-white/[0.08] hover:bg-white/[0.14]">
        <Minus className="size-4" />
      </button>
      <button onClick={onReset} title="Reset" className="h-9 min-w-24 rounded-lg bg-white/[0.06] px-3 text-sm font-bold tabular-nums hover:bg-white/[0.1]">
        {children}
      </button>
      <button onClick={onPlus} aria-label="More" className="grid size-9 place-items-center rounded-lg bg-white/[0.08] hover:bg-white/[0.14]">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function Row({ title, hint, children }: { title: ReactNode; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex-1">
        <p className="text-sm font-bold">{title}</p>
        <p className="text-xs text-white/45">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange(v: boolean): void }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => onChange(!on)} className={clsx("relative h-7 w-12 shrink-0 rounded-full transition", on ? "bg-white" : "bg-white/15")}>
      <span className={clsx("absolute top-1 size-5 rounded-full transition-all", on ? "left-6 bg-inverse" : "left-1 bg-white/70")} />
    </button>
  );
}
