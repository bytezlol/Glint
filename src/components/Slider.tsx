import { useRef, useState } from "react";
import clsx from "clsx";

export function Slider({ value, max, onChange, onCommit, className, disabled, fill, hint }: { value: number; max: number; onChange?(v: number): void; onCommit?(v: number): void; className?: string; disabled?: boolean;  fill?: string;  hint?(v: number): string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const pct = max > 0 ? ((drag ?? value) / max) * 100 : 0;
  const at = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.left) / r.width)) * max;
  };
  return (
    <div
      ref={ref}
      className={clsx("group relative flex h-4 cursor-pointer items-center", disabled && "pointer-events-none opacity-40", className)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = at(e.clientX);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerLeave={() => setHover(null)}
      onPointerMove={(e) => {
        if (hint) setHover(at(e.clientX));
        if (drag == null) return;
        const v = at(e.clientX);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerUp={(e) => {
        if (drag == null) return;
        onCommit?.(at(e.clientX));
        setDrag(null);
      }}
    >
      <div className="h-1 w-full overflow-hidden rounded-full bg-white/15 transition-all group-hover:h-1.5">
        <div className="h-full rounded-full bg-white" style={{ width: `${pct}%`, ...(fill ? { background: fill } : {}) }} />
      </div>
      <div className="absolute size-3 -translate-x-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover:opacity-100" style={{ left: `${pct}%` }} />
      {hint && hover != null && max > 0 && (
        <span className="pointer-events-none absolute bottom-5 -translate-x-1/2 rounded-md bg-popover px-2 py-1 text-[11px] font-semibold tabular-nums text-white shadow-lg" style={{ left: `${(hover / max) * 100}%` }}>
          {hint(hover)}
        </span>
      )}
    </div>
  );
}
