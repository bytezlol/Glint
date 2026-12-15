import { AnimatePresence, motion } from "framer-motion";
import { Trash2 } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";

interface Ask {
  title: string;
  body?: string;
  action?: string;
  danger?: boolean;
  resolve(ok: boolean): void;
}

const useConfirm = create<{ ask: Ask | null }>()(() => ({ ask: null }));

export function askConfirm(opts: Omit<Ask, "resolve">): Promise<boolean> {
  useConfirm.getState().ask?.resolve(false);
  return new Promise((resolve) => useConfirm.setState({ ask: { ...opts, resolve } }));
}

function answer(ok: boolean) {
  const ask = useConfirm.getState().ask;
  useConfirm.setState({ ask: null });
  ask?.resolve(ok);
}

export function ConfirmDialog() {
  const ask = useConfirm((s) => s.ask);

  useEffect(() => {
    if (!ask) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") answer(false);
      if (e.key === "Enter") answer(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ask]);

  return (
    <AnimatePresence>
      {ask && (
        <motion.div
          className="fixed inset-0 z-[90] grid place-items-center bg-black/60"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ type: "spring", bounce: 0.25, duration: 0.4 }}
            className="w-[min(400px,94vw)] rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/70"
          >
            {ask.danger && (
              <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-red-500/15 text-red-400">
                <Trash2 className="size-5" />
              </span>
            )}
            <h2 className="text-lg font-bold tracking-[-0.02em]">{ask.title}</h2>
            {ask.body && <p className="mt-1.5 text-sm leading-relaxed text-white/55">{ask.body}</p>}
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button onClick={() => answer(false)} className="h-11 rounded-xl bg-white/[0.08] text-sm font-semibold ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.14]">
                Cancel
              </button>
              <button
                autoFocus
                onClick={() => answer(true)}
                className={
                  ask.danger
                    ? "h-11 rounded-xl bg-red-500 text-sm font-semibold text-white transition hover:bg-red-500/90"
                    : "h-11 rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-white/90"
                }
              >
                {ask.action ?? "OK"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
