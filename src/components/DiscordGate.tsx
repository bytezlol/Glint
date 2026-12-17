import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { GlintMark } from "./Logo";

const INVITE = "discord.gg/useglint";
const SKIPPED = "glint-discord-skipped";

function DiscordLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="currentColor" d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export function DiscordGate() {
  const gate = window.glint?.gate;
  const [status, setStatus] = useState<GateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!gate) return;
    void gate.status().then(setStatus);
    return gate.onStatus((s) => {
      if (!s.authorized && !s.verified) setSkipped(true);
      setStatus(s);
      setBusy(false);
    });
  }, []);

  const check = async () => {
    if (!gate) return;
    setBusy(true);
    setError(null);
    try {
      setStatus(await gate.check());
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  const [skipped, setSkipped] = useState(() => localStorage.getItem(SKIPPED) === "1");
  const skip = () => (localStorage.setItem(SKIPPED, "1"), setSkipped(true));
  const open = !!status && !status.verified && !skipped;
  return (
    <AnimatePresence>
      {open && (
        <motion.div key="gate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.5 } }} className="drag fixed inset-0 z-[120] grid place-items-center bg-bg">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(88,101,242,0.22),transparent)]" />
          <div className="no-drag relative w-[440px] text-center">
            <GlintMark className="mx-auto size-12" />
            <h1 className="mt-6 text-3xl font-bold tracking-[-0.03em]">Join the Glint community</h1>
            <p className="mt-3 text-sm text-white/55">Join {INVITE} for updates and new features first, then connect your Discord so Glint can check.</p>
            <ol className="mt-8 space-y-3 text-left">
              <li>
                <button onClick={() => void gate?.invite()} className="flex h-14 w-full items-center gap-4 rounded-2xl bg-white/[0.05] px-4 text-left ring-1 ring-inset ring-white/[0.08] transition hover:bg-white/[0.09]">
                  <span className="grid size-7 place-items-center rounded-full bg-white/10 text-xs font-bold">1</span>
                  <span className="flex-1 text-sm font-semibold">Join {INVITE}</span>
                  <DiscordLogo className="size-5 text-[#5865F2]" />
                </button>
              </li>
              <li>
                <button
                  onClick={() => (setBusy(true), setError(null), void gate?.start().catch((e) => (setBusy(false), setError(String(e)))))}
                  className="flex h-14 w-full items-center gap-4 rounded-2xl on-art bg-[#5865F2] px-4 text-left font-semibold transition hover:brightness-110"
                >
                  <span className="grid size-7 place-items-center rounded-full bg-white/20 text-xs font-bold">2</span>
                  <span className="flex-1 text-sm">{status.authorized ? `Connected${status.user ? ` as ${status.user}` : ""}` : "Connect Discord"}</span>
                  {busy ? <Loader2 className="size-5 animate-spin" /> : status.authorized ? <Check className="size-5" /> : <DiscordLogo className="size-5" />}
                </button>
              </li>
            </ol>
            {status.authorized && (
              <>
                <p className="mt-5 text-sm text-white/55">You're not in the server yet.</p>
                <button onClick={() => void check()} className="mt-3 h-11 w-full rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-white/90">I joined, check again</button>
              </>
            )}
            {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
            <button onClick={skip} className="mt-6 text-sm font-semibold text-white/45 transition hover:text-white">I don't have Discord, skip</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
