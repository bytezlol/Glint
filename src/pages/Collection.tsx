import { openMenu } from "../components/ContextMenu";
import { playlistMenu } from "../lib/menus";
import {
  ArrowDownUp,
  Bookmark,
  BookmarkCheck,
  Check,
  Clock3,
  ListEnd,
  Search,
  Copy,
  FolderPlus,
  Heart,
  ImageDown,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
  Palette,
  Share2,
  CircleArrowDown,
} from "lucide-react";
import { setLikedOffline, useLikedOffline } from "../lib/downloads";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { phone } from "../platform/os";
import { Cover } from "../components/Cover";
import { gradients, playlistArt } from "../lib/collectionArt";
import { TrackList } from "../components/TrackList";
import { MediaCard, Shelf } from "../components/Shelf";
import { groupAlbums, importMusic, useLibrary, useTrackIndex } from "../lib/library";
import { addToQueue, playSong, playTracks, toggle, usePlayer } from "../lib/player";
import { useSettings } from "../lib/settings";
import { hiRes, isStreamed, sourceLabel, sources, toTrack, useQuery } from "../lib/sources";
import { openRef, playRef, type Ref, warmRef } from "../lib/collections";
import { useCoverColor } from "../lib/color";
import { fmtLong, fontFamily, plural, type Track } from "../lib/types";
import { editPlaylist, titleSizeClass } from "../components/PlaylistEditor";
import { sharePlaylist } from "../lib/share";
import { exportCard } from "../lib/cards";
import { media } from "../lib/media";
import { askConfirm } from "../components/ConfirmDialog";
import { Verified } from "../components/Badges";
import { coverOf, madeForYou, tracksOfMix, week } from "../lib/madeForYou";

type SortId = "custom" | "title" | "artist" | "album" | "duration";

const SORTS: { id: SortId; label: string; by?(a: Track, b: Track): number }[] = [
  { id: "custom", label: "Custom order" },
  { id: "title", label: "Title", by: (a, b) => a.title.localeCompare(b.title) },
  { id: "artist", label: "Artist", by: (a, b) => a.artist.localeCompare(b.artist) },
  { id: "album", label: "Album", by: (a, b) => a.album.localeCompare(b.album) },
  { id: "duration", label: "Duration", by: (a, b) => a.duration - b.duration },
];

interface ViewProps {
  onMove?(id: string, before: string | null): void;
  kind: string;
  title: string;
  sub: ReactNode;
  cover: ReactNode;
  coverSrc: string | null;
  tracks: Track[];

  ref_?: Ref;
  actions?: ReactNode;
  loading?: boolean;
  error?: string | null;
  empty?: ReactNode;
  children?: ReactNode;
  showAlbum?: boolean;

  verified?: boolean;
  banner?: string | null;
  bio?: string;

  look?: { font?: string; align?: "left" | "center"; titleSize?: "m" | "l" | "xl"; color?: string | null; owner?: ReactNode };

  onContextMenu?(e: React.MouseEvent): void;

  playlistId?: string;
}

function CollectionView({
  kind,
  title,
  sub,
  cover,
  coverSrc,
  tracks,
  ref_,
  actions,
  loading,
  error,
  empty,
  children,
  showAlbum = true,
  verified,
  banner,
  bio,
  look,
  onContextMenu,
  playlistId,
  onMove,
}: ViewProps) {
  const coverColor = useCoverColor(coverSrc, title);
  const color = look?.color ?? coverColor;
  const center = look?.align === "center";
  const header = useRef<HTMLDivElement>(null);

  const exportHeader = (mode: "save" | "copy") => {
    const isArtist = kind.startsWith("Artist");
    const songs = !isArtist && tracks.length ? `${plural(tracks.length, "song")}, ${fmtLong(tracks.reduce((s, t) => s + t.duration, 0))}` : "";
    const line = [typeof sub === "string" ? sub : "", songs].filter(Boolean).join(" · ");
    void exportCard(
      {
        kind: "page",
        title,
        sub: line || undefined,
        label: isArtist ? (verified ? "Verified artist" : "Artist") : kind,
        verified,
        banner: banner ?? null,
        cover: coverSrc ? (hiRes(coverSrc) ?? coverSrc) : null,
        round: isArtist,
        color,
        font: look?.font,
      },
      title,
      mode,
    );
  };
  const isCur = usePlayer((s) => tracks.some((t) => t.id === s.current()?.id));
  const playing = usePlayer((s) => s.playing);
  const touch = useLibrary((s) => s.touch);
  const start = (shuffle: boolean) => {
    if (ref_) touch(ref_);
    playTracks(tracks, 0, { shuffle });
  };
  const total = tracks.reduce((s, t) => s + t.duration, 0);

  const artist = kind.startsWith("Artist");
  const [bioOpen, setBioOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("custom");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q)) : tracks;
    const by = SORTS.find((s) => s.id === sort)?.by;
    return by ? [...list].sort(by) : list;
  }, [tracks, query, sort]);

  const tools = !artist && tracks.length > 0 && (
    <div className="flex items-center gap-2">
      <label className="flex h-11 w-60 items-center gap-2.5 rounded-xl bg-white/[0.06] px-3.5 ring-1 ring-inset ring-white/[0.06] transition focus-within:bg-white/[0.09] focus-within:ring-white/20">
        <Search className="size-4 shrink-0 text-white/45" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search songs"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40"
        />
      </label>
      <button
        onClick={() => shown.forEach(addToQueue)}
        className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl bg-white/[0.06] px-4 text-sm font-semibold text-white/85 ring-1 ring-inset ring-white/[0.06] transition hover:bg-white/[0.12] hover:text-white"
      >
        <ListEnd className="size-4" />
        Add to queue
      </button>
      <RoundBtn
        label="Sort"
        on={sort !== "custom"}
        onClick={() => {}}
        onPress={(e) =>
          openMenu(
            e,
            SORTS.map((s) => ({ label: s.label, icon: sort === s.id ? <Check /> : undefined, run: () => setSort(s.id) })),
          )
        }
      >
        <ArrowDownUp className="size-[18px]" />
      </RoundBtn>
    </div>
  );
  const meta = [
    look?.owner,
    sub,
    tracks.length > 0 && !artist ? plural(tracks.length, "song") : null,
    tracks.length > 0 && !artist ? fmtLong(total) : null,
  ].filter(Boolean);
  const buttons = (
    <div className="flex items-center gap-2">
      <button
        disabled={!tracks.length}
        onClick={() => (isCur ? toggle() : start(false))}
        className="focus-ring inline-flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-40"
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : isCur && playing ? (
          <Pause className="size-4 fill-black" />
        ) : (
          <Play className="size-4 fill-black" />
        )}
        {isCur && playing ? "Pause" : "Play"}
      </button>
      <RoundBtn label="Shuffle" disabled={!tracks.length} onClick={() => start(true)}>
        <Shuffle className="size-[18px]" />
      </RoundBtn>
      {actions}
      <RoundBtn
        label="Export image"
        onClick={() => {}}
        onPress={(e) =>
          openMenu(e, [
            { label: "Save memory card…", icon: <ImageDown />, run: () => exportHeader("save") },
            { label: "Copy memory card", icon: <Copy />, run: () => exportHeader("copy") },
          ])
        }
      >
        <ImageDown className="size-[18px]" />
      </RoundBtn>
    </div>
  );
  const name = (
    <h1
      className={clsx(
        "flex min-w-0 items-center gap-3 font-bold leading-[1.02] tracking-[-0.035em]",
        playlistId && !look?.titleSize && !phone ? "text-[clamp(52px,6.6vw,104px)] font-extrabold" : titleSizeClass(look?.titleSize),
        center && "justify-center",
      )}
      style={look?.font ? { fontFamily: fontFamily(look.font) } : undefined}
    >
      <span className="title-clamp line-clamp-2">{title}</span>
      {verified && <Verified className="size-9 shrink-0" />}
    </h1>
  );
  const about = bio && (
    <div className="mt-3 max-w-xl text-[13px] leading-relaxed text-white/70">
      <p className={clsx("whitespace-pre-line", !bioOpen && "line-clamp-2")}>{bio}</p>
      {bio.length > 160 && (
        <button onClick={() => setBioOpen((o) => !o)} className="mt-1 text-xs font-semibold text-white/50 hover:text-white">
          {bioOpen ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );

  return (
    <div className="h-full overflow-y-auto" onContextMenu={onContextMenu}>
      {banner ? (
        <div ref={header} className="on-art relative h-[min(50vh,440px)] min-h-[320px] overflow-hidden" style={look?.color ? { background: look.color } : undefined}>
          <Cover src={banner} rounded="" className="absolute inset-0 size-full object-[center_30%]" />
          <div className={clsx("absolute inset-0", center ? "bg-black/30" : "bg-gradient-to-r from-black/80 via-black/20 to-transparent")} />
          <div className="absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-black/80 via-black/50 to-transparent" />
          <div className={clsx("absolute inset-x-12 bottom-8 flex items-end gap-7", center && "flex-col items-center text-center")}>
            {!artist && coverSrc !== undefined && look && (
              <div className="size-44 shrink-0 overflow-hidden rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/10">{cover}</div>
            )}
            <div className="min-w-0">
              {name}
              <div className={clsx("mt-2 text-lg font-medium text-white/85", center && "flex justify-center")}>{look?.owner ?? sub}</div>
              {about}
            </div>
          </div>
        </div>
      ) : (
        <div ref={header} className="relative overflow-hidden">
          {coverSrc && (
            <div className="absolute inset-0 scale-125 opacity-40 blur-[80px] saturate-150">
              <Cover src={coverSrc} rounded="" className="size-full" />
            </div>
          )}
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(180deg, color-mix(in oklab, ${color} 55%, transparent), color-mix(in oklab, ${color} 14%, transparent) 70%, transparent)`,
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-bg to-transparent" />

          <div className={clsx("relative flex gap-7", phone ? "flex-col items-center gap-5 px-4 pb-6 pt-14 text-center" : "items-end px-10 pb-8 pt-10", center && "flex-col items-center text-center")}>
            <div
              className={clsx(phone ? "size-[min(240px,62vw)]" : playlistId ? "size-[clamp(168px,18vw,268px)]" : "size-[168px]", "shrink-0 overflow-hidden shadow-2xl shadow-black/50 ring-1 ring-white/10", artist ? "rounded-full" : playlistId ? "rounded-md" : "rounded-2xl")}
            >
              {cover}
            </div>
            <div className={"min-w-0 max-w-3xl pb-1"}>
              {playlistId && <p className="mb-2 text-sm font-bold">{kind}</p>}
              {name}
              {meta.length > 0 && (
                <div className={clsx("mt-3 flex flex-wrap items-center gap-x-2 text-sm text-white/60", (center || phone) && "justify-center")}>
                  {meta.map((m, i) => (
                    <Fragment key={i}>
                      {i > 0 && <span className="text-white/30">·</span>}
                      <span className={clsx("truncate", i === 0 && look?.owner && "text-white/85")}>{m}</span>
                    </Fragment>
                  ))}
                </div>
              )}
              {about}
            </div>
          </div>
        </div>
      )}

      <div className={clsx("flex flex-wrap items-center justify-between gap-3 px-10 pb-5", banner && "pt-2")}>
        {buttons}
        {tools}
      </div>

      <div className="px-10 pb-10">
        {loading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="size-6 animate-spin text-muted" />
          </div>
        ) : error ? (
          <p className="py-16 text-center text-sm text-muted">Couldn't load this: {error}</p>
        ) : tracks.length ? (
          <>
            {artist && <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/35">Popular</p>}
            <div className={clsx(!phone && "rounded-2xl bg-white/[0.025] p-2 ring-1 ring-inset ring-white/[0.05]")}>
              {shown.length ? (
                <TrackList
                  tracks={shown}
                  showCover
                  showAlbum={showAlbum}
                  playlistId={playlistId}
                  onMove={!query.trim() && sort === "custom" ? onMove : undefined}
                />
              ) : (
                <p className="py-10 text-center text-sm text-muted">No songs match “{query.trim()}”.</p>
              )}
            </div>
          </>
        ) : (
          <div className="py-16 text-center text-sm text-muted">{empty ?? "No songs here yet."}</div>
        )}
        {children && <div className="mt-10 px-2">{children}</div>}
      </div>
    </div>
  );
}

export function RoundBtn({
  label,
  onClick,
  onPress,
  disabled,
  on,
  children,
}: {
  label: string;
  onClick(): void;
  onPress?(e: React.MouseEvent): void;
  disabled?: boolean;
  on?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={(e) => (onPress ? onPress(e) : onClick())}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={clsx(
        "focus-ring grid size-11 place-items-center rounded-xl ring-1 ring-inset backdrop-blur transition disabled:opacity-40",
        on ? "bg-white/[0.16] text-white ring-white/25" : "bg-white/[0.08] text-white/80 ring-white/10 hover:bg-white/[0.14] hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

function SaveBtn({ r }: { r: Ref }) {
  const saved = useLibrary((s) => s.saved.some((x) => x.id === r.id));
  const toggleSave = useLibrary((s) => s.toggleSave);
  return (
    <RoundBtn label={saved ? "Remove from library" : "Save to library"} on={saved} onClick={() => toggleSave(r)}>
      {saved ? <BookmarkCheck className="size-[18px] fill-white/25" /> : <Bookmark className="size-[18px]" />}
    </RoundBtn>
  );
}

export function RemoteItemPage({ id, initial }: { id: string; initial?: Ref }) {
  const q = useQuery(`page:${id}`, () => sources.page(id));
  const touch = useLibrary((s) => s.touch);
  const p = q.data;
  const tracks = useMemo(() => (p?.tracks ?? []).map(toTrack), [p]);
  const ref: Ref | undefined = p ? { id: p.id, source: p.source, type: p.type, title: p.title, sub: p.sub, cover: p.cover } : initial;

  useEffect(() => {
    if (p) touch({ id: p.id, source: p.source, type: p.type, title: p.title, sub: p.type === "artist" ? "Artist" : p.sub, cover: p.cover });
  }, [p, touch]);

  const artist = (p?.type ?? initial?.type) === "artist";

  const seed = tracks[0];
  const similar = useQuery(seed && !artist ? `radio:${seed.id}` : null, () => sources.radio(seed!.id));
  const onPage = new Set(tracks.map((t) => t.id));
  const more = (similar.data ?? []).filter((t) => !onPage.has(t.id)).slice(0, 20);
  const curId = usePlayer((s) => s.current()?.id);
  const kind = `${artist ? "Artist" : (p?.type ?? initial?.type) === "album" ? "Album" : "Playlist"}`;
  return (
    <CollectionView
      verified={!!p?.verified}
      banner={artist ? p?.banner : null}
      bio={artist ? p?.description : undefined}
      kind={kind}
      title={p?.title ?? initial?.title ?? ""}
      sub={p?.sub ?? initial?.sub}
      cover={<Cover src={hiRes(p?.cover ?? initial?.cover)} seed={p?.title ?? id} className="size-full" rounded={artist ? "rounded-full" : "rounded-lg"} />}
      coverSrc={p?.cover ?? initial?.cover ?? null}
      tracks={artist ? tracks.slice(0, 10) : tracks}
      ref_={ref}
      loading={q.loading}
      error={q.error}
      showAlbum={!artist && p?.type !== "album"}
      actions={ref && <SaveBtn r={ref} />}
    >
      {p && p.albums.length > 0 && (
        <Shelf title="Albums">
          {p.albums.map((a) => (
            <MediaCard
              key={a.id}
              cover={a.cover}
              seed={a.title}
              title={a.title}
              sub={String(a.year ?? "Album")}
              onHover={() => warmRef(a)}
              onOpen={() => openRef({ ...a, sub: `${a.year ?? "Album"} · ${p.title}` })}
              onPlay={() => playRef(a)}
            />
          ))}
        </Shelf>
      )}
      {p && p.singles.length > 0 && (
        <Shelf title="Singles" accent="& EPs">
          {p.singles.map((a) => (
            <MediaCard
              key={a.id}
              cover={a.cover}
              seed={a.title}
              title={a.title}
              sub={a.sub}
              onHover={() => warmRef(a)}
              onOpen={() => openRef({ ...a, sub: `${a.sub} · ${p.title}` })}
              onPlay={() => playRef(a)}
            />
          ))}
        </Shelf>
      )}
      {more.length > 0 && (
        <Shelf title="More like" accent="this">
          {more.map((t) => (
            <MediaCard
              key={t.id}
              cover={t.cover}
              seed={t.title}
              title={t.title}
              sub={t.artist}
              explicit={t.explicit}
              active={t.id === curId}
              onOpen={() => playSong(t)}
              onPlay={() => playSong(t)}
            />
          ))}
        </Shelf>
      )}
    </CollectionView>
  );
}

export function LocalAlbumPage({ id }: { id: string }) {
  const tracks = useLibrary((s) => s.tracks);
  const a = useMemo(() => groupAlbums(tracks).find((x) => x.id === id), [tracks, id]);
  if (!a) return <p className="py-20 text-center text-sm text-muted">This album isn't in your library any more.</p>;
  const ref: Ref = { id: a.id, source: "local", type: "album", title: a.title, sub: a.artist, cover: a.cover };
  return (
    <CollectionView
      kind="Album · On this computer"
      title={a.title}
      sub={[a.artist, a.year, a.genre].filter(Boolean).join(" · ")}
      cover={<Cover src={a.cover} seed={a.title} className="size-full" rounded="rounded-lg" />}
      coverSrc={a.cover}
      tracks={a.tracks}
      ref_={ref}
      showAlbum={false}
    />
  );
}

export function PlaylistPage({ id }: { id: string }) {
  const playlist = useLibrary((s) => s.playlists.find((p) => p.id === id));
  const profileName = useSettings((s) => s.profileName);
  const profileAvatar = useSettings((s) => s.profileAvatar);
  const removePlaylist = useLibrary((s) => s.removePlaylist);
  const offline = useLibrary((s) => s.offline.includes(id));
  const toggleOffline = useLibrary((s) => s.toggleOffline);
  const byId = useTrackIndex();
  const go = useSettings((s) => s.go);
  if (!playlist) return <p className="py-20 text-center text-sm text-muted">This playlist was deleted.</p>;
  const tracks = playlist.trackIds.map((t) => byId.get(t)).filter((t): t is Track => !!t);
  const cover = playlist.cover ?? null;

  const ownerName = playlist.owner || profileName || "You";
  const ownerPic = playlist.avatar ?? profileAvatar;
  const owner = (
    <span className="inline-flex items-center gap-2 font-semibold text-white/85">
      {ownerPic ? (
        <img src={media(ownerPic)} alt="" className="size-6 rounded-full object-cover" />
      ) : (
        <span className="grid size-6 place-items-center rounded-full bg-white/15 text-[11px] font-bold">{ownerName.slice(0, 1).toUpperCase()}</span>
      )}
      {ownerName}
    </span>
  );
  return (
    <CollectionView
      kind={playlist.private ? "Private Playlist" : "Public Playlist"}
      title={playlist.name}
      sub={playlist.description || null}
      cover={<Cover src={playlistArt(cover)} className="size-full" rounded="" />}
      coverSrc={cover}
      banner={playlist.banner}
      look={{ font: playlist.font, align: playlist.align, titleSize: playlist.titleSize, color: playlist.color ?? (cover ? null : "#717174"), owner }}
      playlistId={id}
      onMove={(track, before) => useLibrary.getState().moveTrack(id, track, before)}
      onContextMenu={(e) => openMenu(e, playlistMenu(id, tracks))}
      tracks={tracks}
      ref_={{ id, source: "glint", type: "playlist", title: playlist.name, sub: "Your playlist", cover }}
      empty="Add songs with right-click → Add to playlist, or the ··· menu on any song."
      actions={
        <>
          {window.glint?.cache && (
            <RoundBtn label={offline ? "Remove download" : "Download"} on={offline} onClick={() => toggleOffline(id)}>
              <CircleArrowDown className={clsx("size-[18px]", offline && "text-accent")} />
            </RoundBtn>
          )}
          <RoundBtn label="Customize" onClick={() => editPlaylist(id)}>
            <Palette className="size-[18px]" />
          </RoundBtn>
          <RoundBtn label="Share" onClick={() => sharePlaylist(id)}>
            <Share2 className="size-[18px]" />
          </RoundBtn>
          <RoundBtn
            label="Delete playlist"
            onClick={async () => {
              if (!(await askConfirm({ title: `Delete “${playlist.name}”?`, body: "This can't be undone.", action: "Delete", danger: true }))) return;
              removePlaylist(id);
              go({ page: "library" });
            }}
          >
            <Trash2 className="size-[18px]" />
          </RoundBtn>
        </>
      }
    />
  );
}

const Tile = ({ bg, children }: { bg: string; children: ReactNode }) => (
  <div className={clsx("on-art grid size-full place-items-center rounded-lg bg-gradient-to-br", bg)}>{children}</div>
);

export function LikedPage() {
  const liked = useLibrary((s) => s.liked);
  const offline = useLikedOffline((s) => s.on);
  const profileName = useSettings((s) => s.profileName);
  const byId = useTrackIndex();
  const tracks = liked.map((id) => byId.get(id)).filter((t): t is Track => !!t);
  return (
    <CollectionView
      kind="Playlist"
      title="Liked songs"
      sub={profileName || "Everything you hearted"}
      look={{ color: "#3a2bd8" }}
      cover={
        <Tile bg={gradients.liked}>
          <Heart className="size-24 fill-white text-white" strokeWidth={1.5} strokeLinejoin="round" />
        </Tile>
      }
      coverSrc={null}
      tracks={tracks}
      onMove={(id, before) => useLibrary.getState().moveTrack("liked", id, before)}
      empty="Tap the heart on any song to keep it here."
      actions={
        window.glint?.cache && (
          <RoundBtn label={offline ? "Remove download" : "Download"} on={offline} onClick={() => void setLikedOffline(!offline)}>
            <CircleArrowDown className={clsx("size-[18px]", offline && "text-accent")} />
          </RoundBtn>
        )
      }
    />
  );
}

export function RecentPage() {
  const history = useLibrary((s) => s.history);
  const byId = useTrackIndex();
  const tracks = history
    .map((h) => byId.get(h.id))
    .filter((t): t is Track => !!t)
    .slice(0, 100);
  return (
    <CollectionView
      kind="History"
      title="Recently played"
      look={{ color: "#c75b20" }}
      sub="The last 100 songs you listened to"
      cover={
        <Tile bg={gradients.recent}>
          <Clock3 className="size-20 text-white" />
        </Tile>
      }
      coverSrc={null}
      tracks={tracks}
      empty="Songs you play show up here."
      actions={
        history.length > 0 && (
          <RoundBtn
            label="Clear history"
            onClick={() =>
              void askConfirm({
                title: "Clear your listening history?",
                body: "Recently played and your recommendations start fresh.",
                action: "Clear",
                danger: true,
              }).then((ok) => ok && useLibrary.setState({ history: [] }))
            }
          >
            <Trash2 className="size-[18px]" />
          </RoundBtn>
        )
      }
    />
  );
}

export function CachedPage() {
  const remote = useLibrary((s) => s.remote);
  const queue = usePlayer((s) => s.queue);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const cache = window.glint?.cache;
    if (!cache) {
      setError(true);
      return;
    }
    const candidates = new Map([...Object.values(remote).reverse(), ...queue].filter(isStreamed).map((t) => [t.id, t]));
    let active = true;
    const refresh = async () => {
      try {
        const ids = await cache.has([...candidates.keys()]);
        if (active) {
          setTracks(ids.map((id) => candidates.get(id)).filter((t): t is Track => !!t));
          setError(false);
        }
      } catch {
        if (active) setError(true);
      }
    };
    void refresh();
    const timer = window.setTimeout(refresh, 4000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [remote, queue]);
  return (
    <CollectionView
      kind="On this device"
      title="Cached songs"
      sub="Songs saved on this device while you listen"
      look={{ color: "#286ad7" }}
      cover={<Tile bg={gradients.cached}><CircleArrowDown className="size-20" /></Tile>}
      coverSrc={null}
      tracks={tracks ?? []}
      loading={!tracks && !error}
      error={error ? "The song cache is unavailable." : null}
      empty="Play a song to start building your cache."
    />
  );
}

export function LocalPage() {
  const tracks = useLibrary((s) => s.tracks);
  const sorted = useMemo(
    () => [...tracks].sort((a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || (a.trackNo ?? 0) - (b.trackNo ?? 0)),
    [tracks],
  );
  return (
    <CollectionView
      kind="Folder"
      title="On this computer"
      look={{ color: "#018e8a" }}
      sub="Music files you added to Glint"
      cover={
        <Tile bg={gradients.local}>
          <FolderPlus className="size-20 text-white" />
        </Tile>
      }
      coverSrc={null}
      tracks={sorted}
      empty="Add a folder and Glint reads the tags, covers and lyrics."
      actions={
        <>
          <RoundBtn label="Add a folder" onClick={() => importMusic("folder")}>
            <FolderPlus className="size-[18px]" />
          </RoundBtn>
          <RoundBtn label="Add files" onClick={() => importMusic("files")}>
            <Plus className="size-[18px]" />
          </RoundBtn>
        </>
      }
    />
  );
}

export function MixPage({ id }: { id: string }) {
  const mix = useMemo(() => madeForYou().find((m) => m.id === id), [id]);
  const q = useQuery(mix ? `mix:${id}:${week()}` : null, () => tracksOfMix(mix!));
  if (!mix) return <p className="px-10 pt-28 text-sm text-white/45">This mix isn't ready yet. Play a few more songs.</p>;
  return (
    <CollectionView
      kind="Made for you"
      title={mix.title}
      sub={mix.sub}
      cover={<Cover src={coverOf(mix)} className="size-full" rounded="rounded-lg" mark={false} />}
      coverSrc={null}
      tracks={q.data ?? []}
      loading={q.loading}
      error={q.error}
      empty="Couldn't build this mix right now. Try again in a moment."
    />
  );
}
