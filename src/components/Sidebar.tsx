import { CircleArrowDown, Clock3, Eye, EyeOff, Heart, HardDrive, Pin, Plus, ShieldCheck } from "lucide-react";
import { useAccount } from "../lib/account";
import { useMemo, type ReactNode } from "react";
import clsx from "clsx";
import { Cover } from "./Cover";
import { SelectionHighlight } from "./Transitions";
import { useLibrary } from "../lib/library";
import { gradients, playlistArt } from "../lib/collectionArt";
import { warmRef } from "../lib/collections";
import { sidebarPin } from "../lib/menus";
import { useSettings, type Page, type Route } from "../lib/settings";
import { media } from "../lib/media";
import { openMenu, type MenuItem } from "./ContextMenu";

const NAV: { page: Page; label: string; path: string }[] = [
  { page: "home", label: "Home", path: "M10.4 2.4a2.5 2.5 0 0 1 3.2 0l8.9 7.4a1.4 1.4 0 0 1-.9 2.5h-1.1v7a2.7 2.7 0 0 1-2.7 2.7H6.2a2.7 2.7 0 0 1-2.7-2.7v-7H2.4a1.4 1.4 0 0 1-.9-2.5z" },
  { page: "search", label: "Search", path: "M10.5 1.5a9 9 0 1 0 5.2 16.35l4.3 4.3a1.55 1.55 0 0 0 2.2-2.2l-4.3-4.3A9 9 0 0 0 10.5 1.5Zm0 4a1 1 0 0 0 0 2 3 3 0 0 1 3 3 1 1 0 0 0 2 0 5 5 0 0 0-5-5Z" },
  { page: "library", label: "Library", path: "M8 3.5A3 3 0 0 1 11 1h8a3 3 0 0 1 3 3v14a1.5 1.5 0 0 1-2.4 1.2L19 19V7.5a4 4 0 0 0-4-4H8ZM3 8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v13a1.5 1.5 0 0 1-2.4 1.2L10 19l-4.6 3.2A1.5 1.5 0 0 1 3 21Z" },
  { page: "settings", label: "Settings", path: "M10 1h4l1.2 2.5 2.3 1.3 2.8-.2 2 3.5-1.6 2.4v3l1.6 2.4-2 3.5-2.8-.2-2.3 1.3L14 23h-4l-1.2-2.5-2.3-1.3-2.8.2-2-3.5 1.6-2.4v-3L1.7 8.1l2-3.5 2.8.2 2.3-1.3ZM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7Z" },
];

const PINNED: { page: keyof typeof gradients; label: string; icon: ReactNode }[] = [
  { page: "liked", label: "Liked songs", icon: <Heart className="fill-current" /> },
  { page: "recent", label: "Recently played", icon: <Clock3 /> },
  { page: "cached", label: "Cached songs", icon: <CircleArrowDown /> },
  { page: "local", label: "On this computer", icon: <HardDrive /> },
];

const isOn = (route: Route, page: Route["page"], id?: string) => route.page === page && (!id || ("id" in route && route.id === id));

function RailButton({
  label,
  active,
  onClick,
  onContextMenu,
  children,
  className,
}: {
  label: string;
  active: boolean;
  onClick(): void;
  onContextMenu?(e: React.MouseEvent): void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      onContextMenu={onContextMenu}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={label}
      className={clsx(
        "focus-ring relative isolate grid size-10 shrink-0 place-items-center rounded-[10px] transition motion-safe:active:scale-95 [&_svg]:size-[23px]",
        active ? "text-white" : "text-white/65 hover:bg-white/[0.05] hover:text-white",
        className,
      )}
    >
      {active && <SelectionHighlight id="sidebar-active" />}
      {children}
    </button>
  );
}

function hideMenu(id: string): MenuItem[] {
  const { sidebarHidden, set } = useSettings.getState();
  return [{ label: "Hide from sidebar", icon: <EyeOff />, run: () => set({ sidebarHidden: [...sidebarHidden, id] }) }, ...showHidden()];
}

function showHidden(): MenuItem[] {
  const { sidebarHidden, set } = useSettings.getState();
  return sidebarHidden.length ? [{ label: `Show hidden (${sidebarHidden.length})`, icon: <Eye />, run: () => set({ sidebarHidden: [] }) }] : [];
}

function Tile({ id, label, active, onClick, children, playlist }: { id: string; label: string; active: boolean; onClick(): void; children: ReactNode; playlist?: boolean }) {
  const warm = playlist ? () => warmRef({ id, source: "glint" }) : undefined;
  return (
    <button
      onClick={onClick}
      onMouseEnter={warm}
      onFocus={warm}
      onContextMenu={(e) => {
        const menu = id === "liked" ? showHidden() : hideMenu(id);
        if (playlist) menu.unshift(sidebarPin(id));
        if (menu.length) openMenu(e, menu);
      }}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={label}
      className={clsx("focus-ring relative size-10 shrink-0 overflow-hidden rounded-[9px] transition hover:scale-105", active && "ring-2 ring-white/80")}
    >
      {children}
    </button>
  );
}

export function Sidebar() {
  const route = useSettings((s) => s.route);
  const go = useSettings((s) => s.go);
  const avatar = useSettings((s) => s.profileAvatar);
  const name = useSettings((s) => s.profileName) || "You";
  const hidden = useSettings((s) => s.sidebarHidden);
  const pinned = useSettings((s) => s.sidebarPinned);
  const pinnedOnly = useSettings((s) => s.sidebarPinnedOnly);
  const playlists = useLibrary((s) => s.playlists);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const admin = useAccount((s) => !!s.me?.admin);
  const visible = useMemo(() => {
    const pins = new Set(pinned);
    const omitted = new Set(hidden);
    return playlists
      .filter((p) => !omitted.has(p.id) && (!pinnedOnly || pins.has(p.id)))
      .map((p) => ({ ...p, pinned: pins.has(p.id) }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [playlists, pinnedOnly, pinned, hidden]);

  return (
    <aside className="relative z-20 -mt-2 flex w-[68px] shrink-0 flex-col items-center gap-1 pb-4 pl-3">
      {NAV.map((n) => (
        <RailButton key={n.page} label={n.label} active={isOn(route, n.page)} onClick={() => go({ page: n.page })}>
          <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={n.path} /></svg>
        </RailButton>
      ))}
      {admin && (
        <RailButton label="Admin" active={isOn(route, "admin")} onClick={() => go({ page: "admin" })}>
          <ShieldCheck />
        </RailButton>
      )}
      <span className="my-1.5 h-px w-7 shrink-0 bg-white/10" />
      <div className="no-scrollbar flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto p-1">
        {PINNED.filter((p) => p.page === "liked" || !hidden.includes(p.page)).map((p) => (
          <Tile key={p.page} id={p.page} label={p.label} active={isOn(route, p.page)} onClick={() => go({ page: p.page })}>
            <span className={clsx("grid size-full place-items-center bg-gradient-to-br text-[#fff] [&_svg]:size-5", gradients[p.page])}>{p.icon}</span>
          </Tile>
        ))}
        {visible.map((p) => (
          <Tile key={p.id} playlist id={p.id} label={p.name} active={isOn(route, "playlist", p.id)} onClick={() => go({ page: "playlist", id: p.id })}>
            <Cover src={playlistArt(p.cover)} className="size-full" rounded="" />
            {p.pinned && <Pin aria-hidden className="absolute right-0.5 top-0.5 size-3.5 rounded-full bg-black/70 p-0.5 text-[#fff]" />}
          </Tile>
        ))}
        <RailButton
          label="New playlist"
          active={false}
          onContextMenu={(e) => showHidden().length && openMenu(e, showHidden())}
          onClick={() => {
            const id = createPlaylist("");
            if (id) go({ page: "playlist", id });
          }}
          className="rounded-full bg-white/[0.06]"
        >
          <Plus />
        </RailButton>
      </div>
      <button
        onClick={() => go({ page: "profile" })}
        aria-label="Your profile"
        title="Your profile"
        className={clsx("mt-2 shrink-0 rounded-xl ring-2 transition", route.page === "profile" ? "ring-white" : "ring-transparent hover:ring-white/30")}
      >
        {avatar ? (
          <img src={media(avatar)} alt="" className="size-11 rounded-xl object-cover" />
        ) : (
          <span className="grid size-11 place-items-center rounded-xl bg-white/15 text-sm font-bold">{name.slice(0, 1).toUpperCase()}</span>
        )}
      </button>
    </aside>
  );
}
