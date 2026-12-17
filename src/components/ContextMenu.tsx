import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { phone } from "../platform/os";

export interface MenuItem {
  label?: string;
  icon?: ReactNode;

  hint?: string;
  danger?: boolean;
  run?(): void;
  sub?: MenuItem[];

  divider?: boolean;
}

const useMenu = create<{ at: { x: number; y: number } | null; items: MenuItem[] }>(() => ({ at: null, items: [] }));

let last = { x: 0, y: 0 };

export function openMenu(e: React.MouseEvent | MouseEvent, items: MenuItem[]) {
  e.preventDefault();
  e.stopPropagation();
  last = { x: e.clientX, y: e.clientY };
  useMenu.setState({ at: last, items });
}

export const menuPoint = () => last;
const closeMenu = () => useMenu.setState({ at: null });

function List({ items, x, y, nested }: { items: MenuItem[]; x: number; y: number; nested?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [open, setOpen] = useState<number | null>(null);
  const [subAt, setSubAt] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let nx = x;
    let ny = y;

    if (nx + r.width > window.innerWidth - 8) nx = nested ? x - r.width - 248 : window.innerWidth - r.width - 8;
    if (ny + r.height > window.innerHeight - 8) ny = Math.max(8, window.innerHeight - r.height - 8);
    setPos({ x: Math.max(8, nx), y: ny });
  }, [x, y, nested]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.1 }}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-[80] w-60 origin-top-left rounded-xl border border-white/10 bg-popover/98 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, i) =>
        it.divider ? (
          <div key={i} className="mx-2 my-1 h-px bg-white/[0.08]" />
        ) : (
          <button
            key={i}
            onMouseEnter={(e) => {
              setOpen(it.sub ? i : null);
              if (it.sub) {
                const r = e.currentTarget.getBoundingClientRect();
                setSubAt({ x: r.right + 4, y: r.top - 6 });
              }
            }}
            onClick={() => {
              if (it.sub) return;
              closeMenu();
              it.run?.();
            }}
            className={clsx(
              "flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition",
              open === i ? "bg-white/[0.08]" : "hover:bg-white/[0.08]",
              it.danger ? "text-red-300" : "text-white/90",
            )}
          >
            <span className="grid size-4 shrink-0 place-items-center text-white/80 [&>svg]:size-4">{it.icon}</span>
            <span className="flex-1 truncate">{it.label}</span>
            {it.hint && <span className="text-xs text-white/35">{it.hint}</span>}
            {it.sub && <ChevronRight className="size-4 text-white/60" />}
          </button>
        ),
      )}

      {open !== null && subAt && items[open]?.sub && createPortal(<List items={items[open].sub!} x={subAt.x} y={subAt.y} nested />, document.body)}
    </motion.div>
  );
}

function Sheet({ items }: { items: MenuItem[] }) {
  const [trail, setTrail] = useState<MenuItem[]>([]);
  const shown = trail.length ? trail[trail.length - 1].sub! : items;
  return (
    <motion.div className="fixed inset-0 z-[80]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onContextMenu={(e) => e.preventDefault()}>
      <div className="absolute inset-0 bg-black/60" onClick={closeMenu} />
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 34, stiffness: 380 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => (info.offset.y > 90 || info.velocity.y > 500) && closeMenu()}
        className="absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-3xl bg-popover px-2 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-2"
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/25" />
        {trail.length > 0 && (
          <button onClick={() => setTrail(trail.slice(0, -1))} className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-bold">
            <ChevronLeft className="size-5" />
            {trail[trail.length - 1].label}
          </button>
        )}
        {shown.map((it, i) =>
          it.divider ? (
            <div key={i} className="mx-3 my-1 h-px bg-white/[0.08]" />
          ) : (
            <button
              key={i}
              onClick={() => {
                if (it.sub) return setTrail([...trail, it]);
                closeMenu();
                it.run?.();
              }}
              className={clsx("flex h-[52px] w-full items-center gap-4 rounded-xl px-3 text-left text-[16px] active:bg-white/[0.08]", it.danger ? "text-red-300" : "text-white")}
            >
              <span className="grid size-5 shrink-0 place-items-center text-white/80 [&>svg]:size-5">{it.icon}</span>
              <span className="flex-1 truncate">{it.label}</span>
              {it.sub && <ChevronRight className="size-5 text-white/50" />}
            </button>
          ),
        )}
      </motion.div>
    </motion.div>
  );
}

export function ContextMenu() {
  const at = useMenu((s) => s.at);
  const items = useMenu((s) => s.items);
  useEffect(() => {
    if (!at || phone) return;
    const close = (e: Event) => {
      if (e.type === "keydown") {
        const key = (e as KeyboardEvent).key;

        const hit = items.find((it) => it.hint && it.hint.toLowerCase() === key.toLowerCase() && it.run);
        if (hit) {
          e.preventDefault();
          closeMenu();
          hit.run!();
          return;
        }
        if (key !== "Escape") return;
      }
      if (e.type === "mousedown" && (e.target as HTMLElement).closest?.(".fixed.z-\\[80\\]")) return;
      closeMenu();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    window.addEventListener("wheel", close, { passive: true });
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("wheel", close);
    };
  }, [at, items]);
  if (phone) return <AnimatePresence>{at && <Sheet key={`${at.x},${at.y}`} items={items} />}</AnimatePresence>;
  return <AnimatePresence>{at && <List key={`${at.x},${at.y}`} items={items} x={at.x} y={at.y} />}</AnimatePresence>;
}
