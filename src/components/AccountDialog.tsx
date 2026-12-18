import { AnimatePresence, motion } from "framer-motion";
import { Loader2, MailCheck, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { GlintMark } from "./Logo";
import { ApiError, emailTwoFactor, forgotPassword, login, register, resendConfirm, signInWith, verifyTwoFactor, type TwoFactor } from "../lib/account";

type Mode = "login" | "register" | "sent" | "forgot" | "code";

const useDialog = create<{ mode: Mode | null; email: string; twofa: TwoFactor | null; creds: { login: string; password: string } | null }>(() => ({
  mode: null,
  email: "",
  twofa: null,
  creds: null,
}));

export const openAccount = (mode: Mode = "login") => useDialog.setState({ mode });
const close = () => useDialog.setState({ mode: null, creds: null, twofa: null });

function continueLogin(twofa: TwoFactor | null) {
  if (twofa) useDialog.setState({ mode: "code", twofa, creds: null });
  else close();
}

async function finish(creds: { login: string; password: string }) {
  continueLogin(await login(creds.login, creds.password));
}

function Field({ label, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-left">
      <span className="mb-1.5 block text-[13px] font-bold text-white/70">{label}</span>
      <input
        {...rest}
        className="h-11 w-full rounded-xl bg-white/[0.07] px-3.5 text-[15px] outline-none ring-1 ring-inset ring-white/10 transition placeholder:text-white/30 focus:ring-white/40"
      />
    </label>
  );
}

function Resend({ login: who }: { login: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  return (
    <button
      type="button"
      disabled={state !== "idle"}
      onClick={async () => {
        setState("busy");
        await resendConfirm(who).catch(() => {});
        setState("sent");
      }}
      className="font-bold text-white underline-offset-4 hover:underline disabled:no-underline disabled:opacity-60"
    >
      {state === "sent" ? "Sent again" : state === "busy" ? "Sending…" : "Resend email"}
    </button>
  );
}

function Sent() {
  const email = useDialog((s) => s.email);
  const creds = useDialog((s) => s.creds);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!creds) return;
    let busy = false;
    const id = window.setInterval(() => {
      if (busy || document.hidden) return;
      busy = true;
      finish(creds)
        .catch(() => {})
        .finally(() => (busy = false));
    }, 4000);
    return () => window.clearInterval(id);
  }, [creds]);
  const confirmed = async () => {
    if (!creds) return openAccount("login");
    setChecking(true);
    await finish(creds).catch(() => openAccount("login"));
    setChecking(false);
  };
  return (
    <div className="relative mt-6">
      <p className="text-[15px] text-white/70">
        We sent a link to <b className="text-white">{email}</b>. Open it to confirm your account{creds ? ", you'll be signed in here right after." : ", then sign in here."}
      </p>
      {creds && (
        <p className="mt-3 flex items-center justify-center gap-2 text-[13px] text-white/45">
          <Loader2 className="size-3.5 animate-spin" /> Waiting for you to confirm
        </p>
      )}
      <button
        onClick={confirmed}
        disabled={checking}
        className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-bold text-black transition hover:scale-[1.02]"
      >
        I confirmed it, sign in
      </button>
      <p className="mt-4 text-sm text-white/55">
        No email? Check your spam folder or <Resend login={email} />
      </p>
    </div>
  );
}

function Forgot() {
  const [who, setWho] = useState(useDialog.getState().email);
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      await forgotPassword(who);
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setState("idle");
    }
  };

  if (state === "sent")
    return (
      <div className="relative mt-6">
        <p className="text-[15px] text-white/70">
          If <b className="text-white">{who}</b> has a Glint account, a reset link is on its way. It works for 1 hour.
        </p>
        <button
          onClick={() => openAccount("login")}
          className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-bold text-black transition hover:scale-[1.02]"
        >
          Back to sign in
        </button>
        <p className="mt-4 text-sm text-white/55">No email? Check your spam folder.</p>
      </div>
    );

  return (
    <form onSubmit={submit} className="relative mt-6 space-y-3.5">
      <Field label="Email or username" autoComplete="username" value={who} onChange={(e) => setWho(e.target.value)} autoFocus required />
      {error && <p className="rounded-xl bg-red-500/10 px-3.5 py-2.5 text-left text-sm font-medium text-red-300">{error}</p>}
      <button
        disabled={state === "busy"}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-bold text-black transition hover:scale-[1.02] disabled:opacity-60"
      >
        {state === "busy" && <Loader2 className="size-4 animate-spin" />}
        Send reset link
      </button>
      <p className="pt-1 text-sm text-white/55">
        Remembered it?{" "}
        <button type="button" onClick={() => openAccount("login")} className="font-bold text-white underline-offset-4 hover:underline">
          Sign in
        </button>
      </p>
    </form>
  );
}

function Form({ mode }: { mode: "login" | "register" }) {
  const [form, setForm] = useState({ login: "", email: "", handle: "", name: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<"google" | "discord" | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const stop = useDialog.subscribe((s) => {
      if (s.mode !== mode) pending.current?.abort();
    });
    return () => {
      stop();
      pending.current?.abort();
    };
  }, [mode]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({
      ...f,
      [k]:
        k === "handle"
          ? e.target.value
              .toLowerCase()
              .replace(/[^a-z0-9_]/g, "")
              .slice(0, 10)
          : e.target.value,
    }));
  const creating = mode === "register";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (creating) {
        const pending = await register({ email: form.email, handle: form.handle, name: form.name || form.handle, password: form.password });
        if (pending) return useDialog.setState({ mode: "sent", email: pending, creds: { login: form.email, password: form.password } });
      } else return await finish(form);
      close();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unverified") {
        return useDialog.setState({ mode: "sent", email: form.login, creds: { login: form.login, password: form.password } });
      }
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="relative mt-6 space-y-3.5">
      {creating ? (
        <>
          <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set("email")} autoFocus required />
          <Field
            label="Username"
            autoComplete="username"
            value={form.handle}
            onChange={set("handle")}
            placeholder="only small letters, numbers, . and _"
            maxLength={10}
            required
          />
          <Field label="Display name" value={form.name} onChange={set("name")} placeholder="Shown on your profile" maxLength={10} />
        </>
      ) : (
        <Field label="Email or username" autoComplete="username" value={form.login} onChange={set("login")} autoFocus required />
      )}
      <Field
        label="Password"
        type="password"
        autoComplete={creating ? "new-password" : "current-password"}
        value={form.password}
        onChange={set("password")}
        minLength={creating ? 8 : 1}
        required
      />
      {!creating && (
        <button
          type="button"
          onClick={() => useDialog.setState({ mode: "forgot", email: form.login })}
          className="block text-left text-[13px] font-bold text-white/55 underline-offset-4 hover:text-white hover:underline"
        >
          Forgot password?
        </button>
      )}
      {error && (
        <p className="rounded-xl bg-red-500/10 px-3.5 py-2.5 text-left text-sm font-medium text-red-300">
          {error}
        </p>
      )}
      <button
        disabled={busy || !!waiting}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-bold text-black transition hover:scale-[1.02] disabled:opacity-60"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {creating ? "Create account" : "Sign in"}
      </button>
      <div className="flex items-center gap-3 py-1 text-xs font-bold text-white/35">
        <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(["google", "discord"] as const).map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy || !!waiting}
            onClick={() => {
              const ctrl = new AbortController();
              pending.current = ctrl;
              setError(null);
              setWaiting(p);
              signInWith(p, ctrl.signal)
                .then(continueLogin, (e: Error) => { if (!ctrl.signal.aborted) setError(e.message); })
                .finally(() => {
                  pending.current = null;
                  setWaiting(null);
                });
            }}
            className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/[0.08] text-sm font-bold transition hover:bg-white/[0.14] disabled:opacity-60"
          >
            {waiting === p && <Loader2 className="size-4 animate-spin" />}
            {p === "google" ? "Google" : "Discord"}
          </button>
        ))}
      </div>
      <p className="pt-1 text-sm text-white/55">
        {creating ? "Already have an account? " : "New to Glint? "}
        <button type="button" onClick={() => openAccount(creating ? "login" : "register")} className="font-bold text-white underline-offset-4 hover:underline">
          {creating ? "Sign in" : "Create an account"}
        </button>
      </p>
    </form>
  );
}

function Code() {
  const twofa = useDialog((s) => s.twofa);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mailed, setMailed] = useState(false);
  if (!twofa) return null;
  const app = twofa.methods.includes("app");
  const email = twofa.methods.includes("email");
  const hint = app
    ? "Enter the 6-digit code from your authenticator app."
    : email
      ? `Enter the code we emailed to ${twofa.email ?? "you"}.`
      : "Enter one of your backup codes.";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyTwoFactor(twofa.ticket, code);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const mail = () =>
    emailTwoFactor(twofa.ticket).then(
      () => setMailed(true),
      (e: Error) => setError(e.message),
    );

  return (
    <form onSubmit={submit} className="relative mt-6 space-y-3.5">
      <p className="text-sm text-white/55">{hint}</p>
      <Field
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={(e) => setCode(e.target.value.slice(0, 32))}
        autoFocus
        required
      />
      {error && <p className="rounded-xl bg-red-500/10 px-3.5 py-2.5 text-left text-sm font-medium text-red-300">{error}</p>}
      <button
        disabled={busy || !code.trim()}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-bold text-black transition hover:scale-[1.02] disabled:opacity-60"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        Verify
      </button>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px] font-bold text-white/55">
        {email && (
          <button type="button" onClick={mail} disabled={mailed} className="underline-offset-4 hover:text-white hover:underline disabled:opacity-60">
            {mailed ? "Code sent" : app ? "Email me a code" : "Send a new code"}
          </button>
        )}
        <button type="button" onClick={() => openAccount("login")} className="underline-offset-4 hover:text-white hover:underline">
          Back
        </button>
      </div>
    </form>
  );
}

export function AccountDialog() {
  const mode = useDialog((s) => s.mode);
  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/60 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", bounce: 0.28, duration: 0.55 }}
            className="relative max-h-[calc(100dvh-32px)] w-[min(420px,calc(100vw-32px))] overflow-y-auto rounded-3xl border border-white/10 bg-surface/95 p-8 text-center shadow-2xl shadow-black/70"
          >
            <div className="pointer-events-none absolute -top-24 left-1/2 size-72 -translate-x-1/2 rounded-full bg-white/[0.07] blur-3xl" />
            <button
              onClick={close}
              aria-label="Close"
              className="absolute right-4 top-4 grid size-8 place-items-center rounded-lg text-white/50 transition hover:bg-white/[0.08] hover:text-white"
            >
              <X className="size-4" />
            </button>
            {mode === "code" ? (
              <>
                <span className="relative mx-auto grid size-16 place-items-center rounded-full bg-accent text-black">
                  <ShieldCheck className="size-7" />
                </span>
                <h2 className="relative mt-4 text-2xl font-bold tracking-[-0.02em]">Two-factor sign-in</h2>
                <Code />
              </>
            ) : mode === "sent" ? (
              <>
                <span className="relative mx-auto grid size-16 place-items-center rounded-full bg-accent text-black">
                  <MailCheck className="size-7" />
                </span>
                <h2 className="relative mt-4 text-2xl font-bold tracking-[-0.02em]">Check your email</h2>
                <Sent />
              </>
            ) : mode === "forgot" ? (
              <>
                <GlintMark className="relative mx-auto size-14 text-white" />
                <h2 className="relative mt-4 text-2xl font-bold tracking-[-0.02em]">Reset your password</h2>
                <p className="relative mt-1.5 text-sm text-white/55">We'll email you a link to pick a new one.</p>
                <Forgot />
              </>
            ) : (
              <>
                <GlintMark className="relative mx-auto size-14 text-white" />
                <h2 className="relative mt-4 text-2xl font-bold tracking-[-0.02em]">
                  {mode === "register" ? "Create your Glint account" : "Sign in to Glint"}
                </h2>
                <p className="relative mt-1.5 text-sm text-white/55">{mode === "register" ? "Get a profile people can find and follow." : "Welcome back."}</p>
                <Form key={mode} mode={mode} />
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
