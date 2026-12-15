import { Users, Clock3, Compass, Eye, EyeOff, Heart, HardDrive, Home, Library, ListMusic, Plus, Radio, Search, Settings2, ShieldCheck } from "lucide-react";
import { useParty } from "../lib/party";
import { useAccount } from "../lib/account";
import type { ReactNode } from "react";
import clsx from "clsx";
import { Cover } from "./Cover";
import { useLibrary, useTrackIndex } from "../lib/library";
import { useSettings, type Page, type Route } from "../lib/settings";
import { media } from "../lib/media";
import { openMenu, type MenuItem } from "./ContextMenu";

const NAV: { page: Page; label: string; icon: ReactNode }[] = [
  { page: "home", label: "Home", icon: <Home /> },
  { page: "search", label: "Search", icon: <Search /> },
  { page: "party", label: "Listening party", icon: <Users /> },
  { page: "library", label: "Library", icon: <Library /> },
  { page: "discover", label: "Discover", icon: <Compass /> },
  { page: "radio", label: "Radio", icon: <Radio /> },
  { page: "settings", label: "Settings", icon: <Settings2 /> },
];

const PINNED: { page: Page; label: string; bg: string; icon: ReactNode }[] = [
  { page: "liked", label: "Liked songs", bg: "bg-gradient-to-br from-[#3a12ff] via-[#7a6cf0] to-[#b9f2dd]", icon: <Heart className="fill-white" /> },
  { page: "recent", label: "Recently played", bg: "bg-gradient-to-br from-[#c2612f] to-[#3d1a0b]", icon: <Clock3 /> },
  { page: "local", label: "On this computer", bg: "bg-gradient-to-br from-[#1f6f78] to-[#0b2a2e]", icon: <HardDrive /> },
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
      title={label}
      className={clsx(
        "focus-ring relative grid size-10 shrink-0 place-items-center rounded-xl transition [&_svg]:size-5",
        active ? "bg-white/[0.1] text-white" : "text-white/55 hover:bg-white/[0.05] hover:text-white",
        className,
      )}
    >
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

function Tile({ id, label, active, onClick, children }: { id: string; label: string; active: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      onContextMenu={(e) => openMenu(e, hideMenu(id))}
      aria-label={label}
      title={label}
      className={clsx("focus-ring size-10 shrink-0 overflow-hidden rounded-xl transition hover:scale-105", !active && "opacity-80 hover:opacity-100")}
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
  const playlists = useLibrary((s) => s.playlists);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const byId = useTrackIndex();
  const inParty = useParty((s) => !!s.room);
  const admin = useAccount((s) => !!s.me?.admin);

  return (
    <aside className="relative z-20 -mt-2 flex w-[68px] shrink-0 flex-col items-center gap-1 pb-4 pl-3">
      {NAV.map((n) => (
        <RailButton key={n.page} label={n.label} active={isOn(route, n.page)} onClick={() => go({ page: n.page })}>
          {n.icon}
          {inParty && n.page === "party" && <span className="absolute right-1 top-1 size-2 rounded-full bg-accent" />}
        </RailButton>
      ))}
      {admin && (
        <RailButton label="Admin" active={isOn(route, "admin")} onClick={() => go({ page: "admin" })}>
          <ShieldCheck />
        </RailButton>
      )}
      <span className="my-1.5 h-px w-7 shrink-0 bg-white/10" />
      <div className="no-scrollbar flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto py-1">
        {PINNED.filter((p) => !hidden.includes(p.page)).map((p) => (
          <Tile key={p.page} id={p.page} label={p.label} active={isOn(route, p.page)} onClick={() => go({ page: p.page })}>
            <span className={clsx("grid size-full place-items-center text-white [&_svg]:size-5", p.bg)}>{p.icon}</span>
          </Tile>
        ))}
        {playlists
          .filter((p) => !hidden.includes(p.id))
          .map((p) => {
            const cover = p.cover ?? p.trackIds.map((id) => byId.get(id)?.cover).find(Boolean) ?? null;
            return (
              <Tile key={p.id} id={p.id} label={p.name} active={isOn(route, "playlist", p.id)} onClick={() => go({ page: "playlist", id: p.id })}>
                {cover ? (
                  <Cover src={cover} className="size-full" rounded="" />
                ) : (
                  <span className="grid size-full place-items-center bg-white/[0.08] text-white/60 [&_svg]:size-5">
                    <ListMusic />
                  </span>
                )}
              </Tile>
            );
          })}
        <RailButton
          label="New playlist"
          active={false}
          onContextMenu={(e) => showHidden().length && openMenu(e, showHidden())}
          onClick={() => {
            const id = createPlaylist(`Playlist ${playlists.length + 1}`);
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
