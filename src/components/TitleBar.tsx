import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  ChevronLeft,
  Copy,
  Disc3,
  LogIn,
  LogOut,
  Plus,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  ShieldCheck,
  Square,
  User,
  X,
} from "lucide-react";
import { openMenu, type MenuItem } from "./ContextMenu";
import { logout, MAX_ACCOUNTS, switchAccount, useAccount, type SavedAccount } from "../lib/account";
import { useParty } from "../lib/party";
import { openAccount } from "./AccountDialog";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Logo } from "./Logo";
import { SearchBox } from "./SearchBox";
import { useSettings, type Page } from "../lib/settings";
import { media } from "../lib/media";
import { switchToAudio, usePlayer } from "../lib/player";
import { ALT, mac } from "../platform/os";

const NAV: { page: Page; label: string }[] = [
  { page: "home", label: "Home" },
  { page: "search", label: "Search" },
  { page: "library", label: "Library" },
  { page: "discover", label: "Discover" },
  { page: "radio", label: "Radio" },
  { page: "party", label: "Party" },
];

export function TitleBar() {
  const route = useSettings((s) => s.route);
  const canBack = useSettings((s) => s.back.length > 0);
  const goBack = useSettings((s) => s.goBack);
  const goForward = useSettings((s) => s.goForward);
  const go = useSettings((s) => s.go);
  const video = usePlayer((s) => !!s.video);
  const navigate = (page: Page) => {
    if (video) switchToAudio();
    go({ page });
  };
  const inParty = useParty((s) => !!s.room);
  const sidebar = useSettings((s) => s.sidebar);
  const set = useSettings((s) => s.set);

  useEffect(() => {
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) goBack();
      if (e.button === 4) goForward();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === "ArrowLeft") goBack();
      if (e.key === "ArrowRight") goForward();
    };
    window.addEventListener("mouseup", onMouse);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mouseup", onMouse);
      window.removeEventListener("keydown", onKey);
    };
  }, [goBack, goForward]);

  const tab: Page =
    route.page === "item" || route.page === "album" || route.page === "playlist" || ["liked", "recent", "local", "cached"].includes(route.page)
      ? "library"
      : (route.page as Page);
  const showSearch = route.page !== "home" && route.page !== "search";

  return (
    <header
      className={clsx("drag relative z-40 grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-5", mac && "pl-[84px]")}
      onDoubleClick={(e) => e.target === e.currentTarget && window.glint?.toggleMaximize()}
    >
      <div className="no-drag flex w-fit items-center gap-1">
        <button
          onClick={() => set({ sidebar: !sidebar })}
          aria-label={sidebar ? "Hide sidebar" : "Show sidebar"}
          title={sidebar ? "Hide sidebar" : "Show sidebar"}
          className={clsx(
            "mr-1 grid size-9 place-items-center rounded-xl transition hover:bg-white/[0.08] hover:text-white",
            sidebar ? "text-white" : "text-white/60",
          )}
        >
          {sidebar ? <PanelLeftClose className="size-[18px]" /> : <PanelLeftOpen className="size-[18px]" />}
        </button>
        <button onClick={() => navigate("home")} className="focus-ring rounded-lg p-1">
          <Logo />
        </button>
        {import.meta.env.VITE_GLINT_PREVIEW === "1" && <span className="rounded-md bg-amber-300/10 px-2 py-1 text-[10px] font-bold tracking-wider text-amber-200">DEV</span>}
        {canBack && route.page !== "home" && (
          <button
            onClick={goBack}
            aria-label="Back"
            title={`Back (${ALT}+←)`}
            className="ml-2 grid size-8 place-items-center rounded-lg text-white/60 transition hover:bg-white/[0.08] hover:text-white"
          >
            <ChevronLeft className="size-5" />
          </button>
        )}
      </div>

      <nav className="no-drag flex items-center gap-1">
        {NAV.map((n) => (
          <button
            key={n.page}
            onClick={() => navigate(n.page)}
            className={clsx(
              "focus-ring relative h-9 rounded-xl px-3 xl:px-4 text-sm font-medium transition-colors",
              !video && tab === n.page ? "text-white" : "text-white/55 hover:text-white/90",
            )}
          >
            {!video && tab === n.page && (
              <motion.span
                layoutId="nav-pill"
                transition={{ type: "spring", bounce: 0.18, duration: 0.45 }}
                className="absolute inset-0 rounded-xl bg-white/[0.09] ring-1 ring-inset ring-white/[0.1]"
              />
            )}
            <span className="relative">{n.label}</span>
            {n.page === "party" && inParty && <span className="absolute right-1 top-1 size-2 rounded-full bg-accent" />}
          </button>
        ))}
      </nav>

      <div className="no-drag flex items-center justify-end gap-1">
        {showSearch && <SearchBox />}
        <button
          onClick={() => navigate("settings")}
          aria-label="Settings"
          title="Settings"
          className={clsx(
            "ml-1 grid size-9 place-items-center rounded-xl transition hover:bg-white/[0.07] hover:text-white",
            route.page === "settings" ? "text-white" : "text-white/70",
          )}
        >
          <Settings2 className="size-[18px]" />
        </button>
        <ProfileButton active={route.page === "profile" || route.page === "admin" || route.page === "artist-studio"} onClick={(e) => openMenu(e, profileMenu(go))} />
        <WindowControls className="ml-2" />
      </div>
    </header>
  );
}

export function WindowControls({ className }: { className?: string }) {
  const [maxed, setMaxed] = useState(false);
  useEffect(() => window.glint?.onMaximized(setMaxed), []);
  if (mac) return null;
  return (
    <div className={clsx("flex items-center", className)}>
      <WinBtn label="Minimize" onClick={() => window.glint?.minimize()}>
        <Minus className="size-4" />
      </WinBtn>
      <WinBtn label={maxed ? "Restore" : "Maximize"} onClick={() => window.glint?.toggleMaximize()}>
        {maxed ? <Copy className="size-3.5 -scale-x-100" /> : <Square className="size-3.5" />}
      </WinBtn>
      <WinBtn label="Close" danger onClick={() => window.glint?.close()}>
        <X className="size-4" />
      </WinBtn>
    </div>
  );
}

function WinBtn({ label, onClick, danger, children }: { label: string; onClick(): void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={clsx(
        "grid size-9 place-items-center rounded-lg text-white/60 transition hover:text-white",
        danger ? "hover:bg-red-500/80" : "hover:bg-white/[0.07]",
      )}
    >
      {children}
    </button>
  );
}

export function Switch({ on, onChange }: { on: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={clsx("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition", on ? "bg-white" : "bg-white/15")}
    >
      <span className={clsx("absolute top-0.5 size-4 rounded-full transition-all", on ? "left-[18px] bg-inverse" : "left-0.5 bg-white/80")} />
    </button>
  );
}

function AccountIcon({ account }: { account: SavedAccount }) {
  return account.me.avatar ? (
    <img src={account.me.avatar} alt="" className="size-4 rounded-full object-cover" />
  ) : (
    <span className="grid size-4 place-items-center rounded-full bg-white/15 text-[9px] font-bold">{account.me.name.slice(0, 1).toUpperCase()}</span>
  );
}

function switchMenu(): MenuItem {
  const { accounts, token } = useAccount.getState();
  return {
    label: "Switch account",
    icon: <ArrowLeftRight />,
    sub: [
      ...accounts.map((a) => ({
        label: `@${a.me.handle}`,
        icon: <AccountIcon account={a} />,
        hint: a.token === token ? "Active" : undefined,
        run: () => switchAccount(a.token),
      })),
      ...(accounts.length < MAX_ACCOUNTS ? [{ label: "Add account", icon: <Plus />, run: () => openAccount("login") }] : []),
    ],
  };
}

function profileMenu(go: (r: { page: Page }) => void): MenuItem[] {
  const me = useAccount.getState().me;
  return [
    { label: me ? `@${me.handle}` : "Profile", icon: <User />, run: () => go({ page: "profile" }) },
    { label: "Artist Studio", icon: <Disc3 />, run: () => go({ page: "artist-studio" }) },
    ...(me?.admin ? [{ label: "Admin", icon: <ShieldCheck />, run: () => go({ page: "admin" }) }] : []),
    { label: "Settings", icon: <Settings2 />, run: () => go({ page: "settings" }) },
    { divider: true },
    ...(me ? [switchMenu()] : []),
    me ? { label: "Sign out", icon: <LogOut />, run: () => void logout() } : { label: "Sign in", icon: <LogIn />, run: () => openAccount("login") },
  ];
}

function ProfileButton({ active, onClick }: { active: boolean; onClick(e: React.MouseEvent): void }) {
  const name = useSettings((s) => s.profileName) || "You";
  const avatar = useSettings((s) => s.profileAvatar);
  return (
    <button
      onClick={onClick}
      aria-label="Your profile"
      title="Your profile"
      className={clsx("ml-1 rounded-full ring-2 transition", active ? "ring-white" : "ring-transparent hover:ring-white/30")}
    >
      {avatar ? (
        <img src={media(avatar)} alt="" className="size-8 rounded-full object-cover" />
      ) : (
        <span className="grid size-8 place-items-center rounded-full bg-white/15 text-sm font-bold">{name.slice(0, 1).toUpperCase()}</span>
      )}
    </button>
  );
}
