import { AnimatePresence, motion } from "framer-motion";
import { Download } from "lucide-react";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import { openYoutubeSignIn } from "./YoutubeSignIn";

export function Toasts() {
  const job = useLibrary((s) => s.importing);
  const error = usePlayer((s) => s.error);
  const notice = usePlayer((s) => s.notice);
  return (
    <div className="pointer-events-none absolute right-5 top-[72px] z-[55] flex w-80 flex-col gap-2">
      <AnimatePresence initial={false}>
        {job && (
          <Toast key="import" title="Importing music" sub={`${job.done} of ${job.total} files`} progress={job.total ? job.done / job.total : 0} />
        )}
        {error && <Toast key="err" title="Playback problem" sub={error} />}
        {notice && <Toast key="notice" title={notice.startsWith("Skipped") ? "Song skipped" : "Glint"} sub={notice} action={/Sign in/i.test(notice) ? { label: "Sign in", run: openYoutubeSignIn } : undefined} />}
      </AnimatePresence>
    </div>
  );
}

function Toast({ title, sub, progress, action }: { title: string; sub: string; progress?: number; action?: { label: string; run(): void } }) {
  return (
    <motion.div layout initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} className="pointer-events-auto rounded-2xl border border-line-strong bg-surface/85 p-4 shadow-xl shadow-black/40 backdrop-blur-xl">
      <div className="flex items-start gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.07]">
          <Download className="size-4 text-white/80" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="text-xs text-muted">{sub}</p>
          {action && (
            <button onClick={action.run} className="mt-2.5 h-8 rounded-lg bg-white px-3 text-xs font-semibold text-black hover:bg-white/90">
              {action.label}
            </button>
          )}
          {progress != null && (
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.08]">
              <motion.div className="h-full rounded-full bg-white" animate={{ width: `${progress * 100}%` }} />
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
