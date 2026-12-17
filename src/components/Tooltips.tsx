import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

type Tip = { text: string; x: number; y: number; below: boolean };

const DELAY = 550;

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let timer = 0;
    let target: HTMLElement | null = null;

    const hide = () => {
      clearTimeout(timer);
      target = null;
      setTip(null);
    };

    const over = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>("[title],[data-tip]") ?? null;
      const title = el?.getAttribute("title");
      if (el && title) {
        el.dataset.tip = title;
        el.removeAttribute("title");
      }
      if (el === target) return;
      hide();
      const text = el?.dataset.tip;
      if (!el || !text) return;
      target = el;
      timer = window.setTimeout(() => {
        if (!target?.isConnected) return;
        const r = target.getBoundingClientRect();
        const below = r.top < 56;
        const x = Math.min(window.innerWidth - 80, Math.max(80, r.left + r.width / 2));
        setTip({ text: target.dataset.tip ?? text, x, y: below ? r.bottom + 8 : r.top - 8, below });
      }, DELAY);
    };

    const out = (e: PointerEvent) => !e.relatedTarget && hide();

    window.addEventListener("pointerover", over);
    window.addEventListener("pointerout", out);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("wheel", hide, { passive: true });
    window.addEventListener("keydown", hide);
    window.addEventListener("blur", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerout", out);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("wheel", hide);
      window.removeEventListener("keydown", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);

  return (
    <AnimatePresence>
      {tip && (
        <motion.div
          key={`${tip.x},${tip.y}`}
          role="tooltip"
          initial={{ opacity: 0, y: tip.below ? -4 : 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          style={{ left: tip.x, top: tip.y }}
          className="pointer-events-none fixed z-[90]"
        >
          <div className={tip.below ? "-translate-x-1/2" : "-translate-x-1/2 -translate-y-full"}>
            <p className="max-w-64 whitespace-nowrap rounded-lg bg-popover px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl shadow-black/50 ring-1 ring-white/10">{tip.text}</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
