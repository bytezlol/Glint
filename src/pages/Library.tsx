import { openMenu } from "../components/ContextMenu";
import { playlistMenu } from "../lib/menus";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bookmark,
  BookmarkCheck,
  Clock3,
  ExternalLink,
  FolderPlus,
  Heart,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Cover } from "../components/Cover";
import { gradients, playlistArt } from "../lib/collectionArt";
import { CardPlayButton } from "../components/Shelf";
import { TrackList } from "../components/TrackList";
import { groupAlbums, importMusic, useLibrary, useTrackIndex } from "../lib/library";
import { playTracks, toggle, usePlayer } from "../lib/player";
import { useSettings } from "../lib/settings";
import { openRef, playRef, tracksOf, warmRef, type Ref } from "../lib/collections";
import { hiRes, sourceLabel, useQuery } from "../lib/sources";
import { fmtLong, plural, type Track } from "../lib/types";
import { askConfirm } from "../components/ConfirmDialog";
import { BrandIcon, openImport } from "../components/Import";
import { buildYourMix, useMixBuilding } from "../lib/mix";

type Tab = "all" | "playlist" | "album" | "artist" | "local";
const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "playlist", label: "Playlists" },
  { value: "album", label: "Albums" },
  { value: "artist", label: "Artists" },
  { value: "local", label: "On this computer" },
];

interface Item {
  key: string;
  title: string;
  sub: string;
  cover: string | null;

  tile?: { bg: string; icon: ReactNode };
  ref?: Ref;

  tracks?: Track[];
  type: "playlist" | "album" | "artist";
  local?: boolean;
}

const typeName = { playlist: "Playlist", album: "Album", artist: "Artist" };

export function Library() {
  const tracks = useLibrary((s) => s.tracks);
  const playlists = useLibrary((s) => s.playlists);
  const saved = useLibrary((s) => s.saved);
  const liked = useLibrary((s) => s.liked);
  const history = useLibrary((s) => s.history);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const view = useSettings((s) => s.view);
  const setView = useSettings((s) => s.setView);
  const go = useSettings((s) => s.go);
  const byId = useTrackIndex();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [selKey, setSelKey] = useState<string | null>(null);
  const mixBusy = useMixBuilding((s) => s.busy);
  const hasMix = useLibrary((s) => s.playlists.some((p) => p.mix === "remix"));

  const { pinned, items } = useMemo(() => {
    const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((t): t is Track => !!t);
    const likedTracks = pick(liked);
    const recentTracks = pick(history.map((h) => h.id)).slice(0, 100);
    const pinned: Item[] = [
      {
        key: "liked",
        type: "playlist",
        title: "Liked songs",
        sub: plural(likedTracks.length, "song"),
        cover: null,
        tracks: likedTracks,
        tile: {
          bg: gradients.liked,
          icon: <Heart className="size-10 fill-white text-white" strokeWidth={1.5} strokeLinejoin="round" />,
        },
      },
      {
        key: "recent",
        type: "playlist",
        title: "Recently played",
        sub: plural(recentTracks.length, "song"),
        cover: null,
        tracks: recentTracks,
        tile: { bg: gradients.recent, icon: <Clock3 className="size-10" /> },
      },
      {
        key: "local",
        type: "playlist",
        title: "On this computer",
        sub: plural(tracks.length, "song"),
        cover: null,
        local: true,
        tracks: [...tracks].sort((a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || (a.trackNo ?? 0) - (b.trackNo ?? 0)),
        tile: { bg: gradients.local, icon: <HardDrive className="size-10" /> },
      },
    ];
    const items: Item[] = [
      ...playlists.map((p) => {
        const ts = pick(p.trackIds);
        return {
          key: `p:${p.id}`,
          type: "playlist" as const,
          title: p.name,
          sub: `Your playlist · ${plural(ts.length, "song")}`,
          cover: playlistArt(p.cover),
          tracks: ts,
          ref: { id: p.id, source: "glint", type: "playlist" as const, title: p.name, sub: "Your playlist", cover: p.cover ?? null },
        };
      }),
      ...saved.map((s) => ({ key: `s:${s.id}`, type: s.type, title: s.title, sub: typeName[s.type], cover: s.cover, ref: s })),
      ...groupAlbums(tracks).map((a) => ({
        key: `a:${a.id}`,
        type: "album" as const,
        local: true,
        title: a.title,
        sub: `${a.artist}${a.year ? ` · ${a.year}` : ""}`,
        cover: a.cover,
        tracks: a.tracks,
        ref: { id: a.id, source: "local", type: "album" as const, title: a.title, sub: a.artist, cover: a.cover },
      })),
    ];
    return { pinned, items };
  }, [playlists, saved, tracks, liked, history, byId]);

  const needle = q.trim().toLowerCase();
  const match = (i: Item) => !needle || `${i.title} ${i.sub}`.toLowerCase().includes(needle);
  const visible = items.filter((i) => (tab === "all" || (tab === "local" ? i.local : i.type === tab)) && match(i));
  const showPinned = (tab === "all" || tab === "playlist") && pinned.filter(match);
  const all = [...pinned, ...items];
  const sel = all.find((i) => i.key === selKey) ?? (showPinned ? pinned[0] : visible[0]);

  return (
    <div className="flex h-full gap-5 px-6 pb-4">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-end justify-between gap-4 pt-2">
          <div>
            <h1 className="text-[32px] font-bold tracking-[-0.03em]">Library</h1>
            <p className="mt-1 text-sm text-muted">Your playlists, saved albums and artists, liked songs and the music on this computer.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => void buildYourMix().then((id) => id && setSelKey(`p:${id}`))}
              disabled={mixBusy}
              className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white/[0.07] px-4 text-[13px] font-semibold transition hover:bg-white/[0.12] disabled:opacity-60"
            >
              {mixBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {hasMix ? "Refresh your mix" : "Make your mix"}
            </button>
            <button
              onClick={() => openImport()}
              className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white/[0.07] pl-2.5 pr-4 text-[13px] font-semibold transition hover:bg-white/[0.12]"
            >
              <span className="flex -space-x-1.5">
                <BrandIcon brand="spotify" className="size-5" />
                <BrandIcon brand="applemusic" className="size-5" />
                <BrandIcon brand="youtubemusic" className="size-5" />
              </span>{" "}
              Import playlists
            </button>
            <button
              onClick={() => importMusic("folder")}
              className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white/[0.07] px-4 text-[13px] font-semibold transition hover:bg-white/[0.12]"
            >
              <FolderPlus className="size-4" /> Add music
            </button>
            <button
              onClick={() => {
                const id = createPlaylist("");
                if (id) go({ page: "playlist", id });
              }}
              className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white px-4 text-[13px] font-semibold text-black transition hover:bg-white/90"
            >
              <Plus className="size-4" /> New playlist
            </button>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4 border-b border-line">
          <div className="flex gap-6">
            {TABS.map((t) => (
              <button
                key={t.value}
                onClick={() => setTab(t.value)}
                className={clsx("relative pb-3 text-sm font-medium transition", tab === t.value ? "text-white" : "text-white/50 hover:text-white/85")}
              >
                {t.label}
                {tab === t.value && <motion.span layoutId="lib-tab" className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-white" />}
              </button>
            ))}
          </div>
          <div className="mb-2 flex items-center gap-2">
            <label className="flex h-9 w-56 items-center gap-2 rounded-xl bg-white/[0.05] px-3 ring-1 ring-inset ring-line focus-within:ring-white/25">
              <Search className="size-4 text-faint" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search library"
                className="w-full bg-transparent text-sm outline-none placeholder:text-faint"
              />
            </label>
            <div className="flex rounded-xl bg-white/[0.05] p-0.5 ring-1 ring-inset ring-line">
              {(["list", "grid"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  aria-label={`${v} view`}
                  className={clsx(
                    "grid size-8 place-items-center rounded-[10px] transition",
                    view === v ? "bg-white/[0.1] text-white" : "text-faint hover:text-white",
                  )}
                >
                  {v === "grid" ? <LayoutGrid className="size-4" /> : <List className="size-4" />}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="-mr-3 mt-5 flex-1 overflow-y-auto pb-4 pr-3">
          {showPinned && showPinned.length > 0 && (
            <Group label="Pinned" hint="Always here">
              <Cards items={showPinned} view={view} sel={sel?.key} onSelect={setSelKey} />
            </Group>
          )}
          {visible.length > 0 && (
            <Group label={tab === "all" ? "Collection" : TABS.find((t) => t.value === tab)!.label} hint={`${visible.length} saved`}>
              <Cards items={visible} view={view} sel={sel?.key} onSelect={setSelKey} />
            </Group>
          )}
          {!visible.length && !(showPinned && showPinned.length) && (
            <p className="py-16 text-center text-sm text-muted">
              {needle
                ? `Nothing matches “${q}”.`
                : tab === "local"
                  ? "Add a music folder to see your albums here."
                  : "Nothing saved yet. Use the bookmark button on any album, playlist or artist page."}
            </p>
          )}
          {!saved.length && tab === "all" && !needle && (
            <button onClick={() => go({ page: "search" })} className="mt-2 text-sm text-muted hover:text-white">
              Tip: search for an album or artist and save it with the bookmark button.
            </button>
          )}
        </div>
      </section>

      {sel && <Details item={sel} />}
    </div>
  );
}

function Group({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="mb-7">
      <p className="mb-3 text-sm">
        <span className="font-semibold">{label}</span> <span className="ml-1 text-xs text-muted">{hint}</span>
      </p>
      {children}
    </div>
  );
}

function Art({ item, className, rounded = "rounded-2xl", big }: { item: Item; className: string; rounded?: string; big?: boolean }) {
  if (item.tile)
    return (
      <div className={clsx("on-art grid place-items-center bg-gradient-to-br text-white", item.tile.bg, rounded, className)}>
        <span className={clsx(!big && "scale-75")}>{item.tile.icon}</span>
      </div>
    );
  return (
    <Cover
      src={big ? hiRes(item.cover) : item.cover}
      seed={item.title}
      className={className}
      rounded={item.type === "artist" && !big ? "rounded-full" : rounded}
    />
  );
}

function Cards({ items, view, sel, onSelect }: { items: Item[]; view: "grid" | "list"; sel?: string; onSelect(k: string): void }) {
  const go = useSettings((s) => s.go);
  const open = (i: Item) =>
    i.key === "liked"
      ? go({ page: "liked" })
      : i.key === "recent"
        ? go({ page: "recent" })
        : i.key === "local"
          ? go({ page: "local" })
          : i.ref && openRef(i.ref);
  const list = view === "list";
  return (
    <div className={list ? "flex flex-col gap-1" : "grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3"}>
      {items.map((i) => {
        const canPlay = i.tracks ? i.tracks.length > 0 : !!i.ref;
        const selected = sel === i.key;
        return (
          <div key={i.key} className="group relative min-w-0" onMouseEnter={() => i.ref && warmRef(i.ref)}>
            <button
              onClick={() => onSelect(i.key)}
              onDoubleClick={() => open(i)}
              onContextMenu={(e) => i.ref?.source === "glint" && openMenu(e, playlistMenu(i.ref.id, i.tracks ?? []))}
              aria-pressed={selected}
              className={clsx(
                "w-full cursor-pointer text-left",
                list ? "focus-ring flex items-center gap-4 rounded-xl p-2 transition" : "on-art relative block h-[150px] overflow-hidden rounded-2xl",
                list && (canPlay ? "pr-16" : "pr-4"),
                list && (selected ? "bg-white/[0.08]" : "group-hover:bg-white/[0.04]"),
              )}
            >
              {list ? (
                <>
                  <Art item={i} className="size-12 shrink-0" rounded="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{i.title}</p>
                    <p className="truncate text-xs text-muted">{i.sub}</p>
                  </div>
                </>
              ) : (
                <>
                  {i.tile || (i.ref?.source === "glint" && !i.ref.cover) ? (
                    <Art item={i} className="absolute inset-0 size-full" rounded="" />
                  ) : (
                    <>
                      <Cover
                        src={i.cover}
                        seed={i.title}
                        className="absolute inset-0 size-full scale-110 blur-[2px] transition duration-500 group-hover:scale-125"
                        rounded=""
                        mark={false}
                      />
                      <Cover
                        src={i.cover}
                        seed={i.title}
                        className="absolute right-3 top-3 size-[88px] shadow-xl shadow-black/50"
                        rounded={i.type === "artist" ? "rounded-full" : "rounded-lg"}
                      />
                    </>
                  )}
                  <div
                    className={clsx(
                      "absolute inset-0 bg-gradient-to-t",
                      i.tile ? "from-black/50 via-transparent to-transparent" : "from-black/90 via-black/40 to-black/10",
                    )}
                  />
                  <div className={clsx("absolute bottom-3 left-3.5", canPlay ? "right-16" : "right-3.5")}>
                    <p className="truncate text-[19px] font-bold tracking-tight">{i.title}</p>
                    <p className="truncate text-xs text-white/60">{i.sub}</p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow",
                      selected
                        ? "inset-ring-2 inset-ring-white"
                        : "inset-ring-1 inset-ring-white/[0.08] group-hover:inset-ring-white/25 group-focus-within:inset-ring-white/60",
                    )}
                  />
                </>
              )}
            </button>
            {canPlay && (
              <CardPlayButton
                title={i.title}
                className={list ? "bottom-2.5 right-2" : "bottom-3 right-3"}
                onPlay={() => (i.tracks ? playTracks(i.tracks, 0, { shuffle: false }) : i.ref && playRef(i.ref))}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function Details({ item }: { item: Item }) {
  const go = useSettings((s) => s.go);
  const saved = useLibrary((s) => !!item.ref && s.saved.some((x) => x.id === item.ref!.id));
  const toggleSave = useLibrary((s) => s.toggleSave);
  const removePlaylist = useLibrary((s) => s.removePlaylist);
  const touch = useLibrary((s) => s.touch);

  const remote = !item.tracks && item.ref ? item.ref : null;
  const q = useQuery(remote ? `tracks:${remote.id}` : null, () => tracksOf(remote!));
  const tracks = item.tracks ?? q.data ?? [];
  const isCur = usePlayer((s) => tracks.some((t) => t.id === s.current()?.id));
  const playing = usePlayer((s) => s.playing);
  const total = tracks.reduce((s, t) => s + t.duration, 0);
  const rows: [string, string][] = [
    ["Type", item.key === "local" ? "Folder" : typeName[item.type]],
    ["Songs", q.loading ? "…" : String(tracks.length)],
    ["Length", total ? fmtLong(total) : "—"],
  ];
  const open = () =>
    item.key === "liked"
      ? go({ page: "liked" })
      : item.key === "recent"
        ? go({ page: "recent" })
        : item.key === "local"
          ? go({ page: "local" })
          : item.ref && openRef(item.ref);
  const start = (shuffle: boolean) => {
    if (item.ref && item.ref.source !== "glint" && item.ref.source !== "local") touch(item.ref);
    playTracks(tracks, 0, { shuffle });
  };

  return (
    <aside className="flex w-[360px] shrink-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface">
      <AnimatePresence mode="wait">
        <motion.div
          key={item.key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          <div className="relative h-48 shrink-0 overflow-hidden">
            <Art item={item} big className="absolute inset-0 size-full" rounded="" />
            <div
              className={clsx(
                "absolute inset-0 bg-gradient-to-t to-transparent",
                item.tile ? "from-surface/90 via-transparent" : "from-surface via-surface/20",
              )}
            />
          </div>
          <div className="px-6 pt-2">
            <h2 className="title-clamp line-clamp-2 text-2xl font-bold tracking-tight">{item.title}</h2>
            <p className="mt-0.5 truncate text-sm text-muted">{item.sub}</p>
            <dl className="mt-4 divide-y divide-line text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between py-2.5">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="px-4 pb-4 pt-3">
            {q.loading ? (
              <div className="grid place-items-center py-8">
                <Loader2 className="size-5 animate-spin text-muted" />
              </div>
            ) : tracks.length ? (
              <TrackList tracks={tracks.slice(0, 60)} compact />
            ) : (
              <p className="px-2 py-6 text-center text-sm text-muted">
                {q.error ? "Couldn't load the songs." : item.key === "local" ? "Add a folder to see your files here." : "No songs yet."}
              </p>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="flex items-center gap-2 border-t border-line p-4">
        <button
          disabled={!tracks.length}
          onClick={() => (isCur ? toggle() : start(false))}
          className="focus-ring inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-40"
        >
          {isCur && playing ? <Pause className="size-4 fill-black" /> : <Play className="size-4 fill-black" />}
          {isCur && playing ? "Pause" : "Play"}
        </button>
        <SideBtn label="Shuffle" disabled={!tracks.length} onClick={() => start(true)}>
          <Shuffle className="size-[18px]" />
        </SideBtn>
        <SideBtn label="Open" onClick={open}>
          <ExternalLink className="size-[18px]" />
        </SideBtn>
        {item.ref && !item.local && item.ref.source !== "glint" && (
          <SideBtn label={saved ? "Remove from library" : "Save to library"} onClick={() => toggleSave(item.ref!)}>
            {saved ? <BookmarkCheck className="size-[18px] text-accent" /> : <Bookmark className="size-[18px]" />}
          </SideBtn>
        )}
        {item.ref?.source === "glint" && (
          <SideBtn
            label="Delete playlist"
            onClick={() =>
              void askConfirm({ title: `Delete “${item.title}”?`, body: "This can't be undone.", action: "Delete", danger: true }).then(
                (ok) => ok && removePlaylist(item.ref!.id),
              )
            }
          >
            <Trash2 className="size-[18px]" />
          </SideBtn>
        )}
      </div>
    </aside>
  );
}

function SideBtn({ label, onClick, disabled, children }: { label: string; onClick(): void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid size-11 place-items-center rounded-xl bg-white/[0.05] text-white/75 ring-1 ring-inset ring-line transition hover:bg-white/[0.1] hover:text-white disabled:opacity-40"
    >
      {children}
    </button>
  );
}
