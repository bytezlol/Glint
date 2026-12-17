import { AnimatePresence, motion } from "framer-motion";
import { Check, Code2, ExternalLink, Link2, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useShareDialog } from "../lib/share";

export function ShareDialog() {
  const open = useShareDialog((s) => s.open);
  const busy = useShareDialog((s) => s.busy);
  const [copied, setCopied] = useState<"link" | "embed" | null>(null);
  const close = () => useShareDialog.setState({ open: null });
  useEffect(() => setCopied(null), [open]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const copy = (what: "link" | "embed", text: string) => navigator.clipboard.writeText(text).then(() => setCopied(what));
  const iframe = open ? `<iframe src="${open.embed}" width="100%" height="352" frameborder="0" allow="autoplay; clipboard-write" loading="lazy"></iframe>` : "";

  return (
    <>
      {busy && (
        <div className="fixed bottom-28 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-xl bg-popover px-4 py-2.5 text-sm shadow-xl ring-1 ring-white/10">
          <Loader2 className="size-4 animate-spin" /> Making the link…
        </div>
      )}
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[60] grid place-items-center bg-black/60 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
              className="w-[560px] rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/70"
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold tracking-[-0.02em]">Share “{open.title}”</h2>
                  <p className="mt-0.5 text-xs text-white/45">Anyone with the link can open it, and it shows a preview card in Discord.</p>
                </div>
                <button
                  onClick={close}
                  aria-label="Close"
                  className="grid size-9 place-items-center rounded-xl text-white/60 hover:bg-white/[0.08] hover:text-white"
                >
                  <X className="size-4" />
                </button>
              </div>
              <iframe
                src={open.embed}
                title="Embed preview"
                className="h-[352px] w-full rounded-[14px] border-0 bg-white/[0.03]"
                allow="autoplay; clipboard-write"
              />
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Btn onClick={() => copy("link", open.url)} icon={copied === "link" ? <Check className="size-4" /> : <Link2 className="size-4" />} primary>
                  {copied === "link" ? "Copied" : "Copy link"}
                </Btn>
                <Btn onClick={() => copy("embed", iframe)} icon={copied === "embed" ? <Check className="size-4" /> : <Code2 className="size-4" />}>
                  {copied === "embed" ? "Copied" : "Copy embed"}
                </Btn>
                <Btn onClick={() => window.open(open.url, "_blank")} icon={<ExternalLink className="size-4" />}>
                  Open
                </Btn>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Btn({ onClick, icon, primary, children }: { onClick(): void; icon: React.ReactNode; primary?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={
        primary
          ? "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-black hover:bg-white/90"
          : "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/[0.08] text-sm font-semibold ring-1 ring-inset ring-white/10 hover:bg-white/[0.14]"
      }
    >
      {icon}
      {children}
    </button>
  );
}
