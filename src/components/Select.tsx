import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

export function Select<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange(v: T): void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <div ref={box} className={clsx("relative", className)}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          "flex h-9 w-full max-w-72 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold transition",
          open ? "bg-white/[0.14]" : "bg-white/[0.08] hover:bg-white/[0.12]",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">{current?.label}</span>
        <ChevronDown className={clsx("size-4 shrink-0 text-white/60 transition", open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-11 z-50 max-h-72 w-72 origin-top-right overflow-y-auto rounded-2xl bg-popover p-1.5 shadow-2xl ring-1 ring-inset ring-white/[0.08]"
          >
            {options.map((o) => (
              <button
                key={o.value}
                onClick={() => (onChange(o.value), setOpen(false))}
                className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition hover:bg-white/[0.08]"
              >
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.value === value && <Check className="size-4 shrink-0 text-accent" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
