import { Disc3, Film, LayoutGrid, ListMusic, Loader2, Mic2, MoreVertical, Music2, Pause, Play, Search as SearchIcon, User, UsersRound, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Heading, MediaCard, Shelf, TrackTile } from "../components/Shelf";
import { go, useSettings } from "../lib/settings";
import { sources, sourcesAvailable, toTrack, useQuery } from "../lib/sources";
import { openRef, playRef, refOf, warmRef } from "../lib/collections";
import { Cover } from "../components/Cover";
import { Snippet } from "../components/SearchBox";
import { playSong, toggle, usePlayer } from "../lib/player";
import { clearPicks, forgetPick, recentPicks, rememberPick, useRememberSearch } from "../lib/searches";
import { openMenu } from "../components/ContextMenu";
import { trackMenu } from "../lib/menus";
import { fmtTime } from "../lib/types";
import { isImportLink, openImport } from "../components/Import";
import { Badges, Verified } from "../components/Badges";
import { searchUsers } from "../lib/account";
import { artistMedia, findArtists } from "../lib/artistCatalog";
import { useBlocked } from "../lib/blocked";
import { hasVideo } from "../lib/video";
import { VideoCards } from "../components/MusicVideo";

export function Search() {
  const source = "all" as const;
  const [input, setInput] = useState(() => sessionStorage.getItem("glint-search") ?? "");
  const [query, setQuery] = useState(input.trim());
  const [more, setMore] = useState(false);

  useEffect(() => {
    sessionStorage.setItem("glint-search", input);
    const t = setTimeout(() => setQuery(input.trim()), 400);
    return () => clearTimeout(t);
  }, [input]);
  useEffect(() => setMore(false), [query, source]);

  useEffect(() => {
    const pick = () => setInput(sessionStorage.getItem("glint-search") ?? "");
    window.addEventListener("glint-search", pick);
    return () => window.removeEventListener("glint-search", pick);
  }, []);

  useRememberSearch(query);
  const res = useQuery(query && sourcesAvailable() ? `search:${source}:${query}` : null, () => sources.search(query, source));
  const blocked = useBlocked((s) => s.ids);
  const tracks = useMemo(() => (res.data?.tracks ?? []).map(toTrack).filter((t) => !blocked.has(t.id)), [res.data, blocked]);
  const videos = useMemo(() => tracks.filter(hasVideo), [tracks]);
  const r = res.data;
  const who = query.trim().toLowerCase().replace(/^@/, "");
  const users = useQuery(who ? `users:${who}` : null, () => searchUsers(who)).data ?? [];
  const catalog = useQuery(who ? `catalog-search:${who}` : null, () => findArtists(who), 0);
  const artists = catalog.data ?? [];
  const nothing = r && !catalog.loading && !users.length && !artists.length && !tracks.length && !r.artists.length && !r.albums.length && !r.playlists.length;
  const [tab, setTab] = useState<Tab>("all");
  useEffect(() => setTab("all"), [query]);
  const curId = usePlayer((st) => st.current()?.id);
  useEffect(() => {
    const t = curId ? tracks.find((x) => x.id === curId) : undefined;
    if (t) rememberPick(t);
  }, [curId, tracks]);
  const show = (t: Tab) => tab === "all" || tab === t;

  return (
    <div className="h-full overflow-y-auto px-6 pb-10 pt-6">
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <label className="flex h-12 w-full max-w-xl items-center gap-3 rounded-xl bg-white/[0.06] px-4 ring-1 ring-inset ring-white/10 focus-within:ring-white/25">
          {res.loading ? <Loader2 className="size-5 animate-spin text-faint" /> : <SearchIcon className="size-5 text-faint" />}
          <input
            autoFocus
            value={input}
            onChange={(e) => (isImportLink(e.target.value) ? (openImport(e.target.value), setInput("")) : setInput(e.target.value))}
            placeholder="Songs, artists, a link, or a line of lyrics you heard"
            className="w-full bg-transparent text-[15px] outline-none placeholder:text-faint"
          />
          {input && (
            <button onClick={() => setInput("")} aria-label="Clear search" className="text-faint hover:text-white">
              <X className="size-4" />
            </button>
          )}
        </label>
      </div>

      {!query ? (
        <RecentSearches />
      ) : nothing ? (
        <p className="py-20 text-center text-sm text-muted">Nothing found for “{query}”.</p>
      ) : (
          <>
            <Tabs
              tab={tab}
              onChange={setTab}
              counts={{ users: users.length, songs: tracks.length, videos: videos.length, artists: artists.length + (r?.artists.length ?? 0), albums: r?.albums.length ?? 0, playlists: r?.playlists.length ?? 0 }}
            />
            {show("videos") && videos.length > 0 && (
              <section className="mb-9">
                <Heading accent="videos">Music</Heading>
                <VideoCards tracks={tab === "videos" ? videos : videos.slice(0, 8)} grid={tab === "videos"} />
              </section>
            )}
            {show("artists") && artists.length > 0 && (
              <Shelf title="Glint artists">
                {artists.map((a) => (
                  <MediaCard
                    key={a.handle}
                    cover={artistMedia(a.avatar)}
                    seed={a.name}
                    title={a.name}
                    sub={`@${a.handle}`}
                    round
                    onOpen={() => go({ page: "artist", id: a.handle })}
                  />
                ))}
              </Shelf>
            )}
            {tab === "all" && r?.lyrics && r.lyrics.length > 0 && <LyricsHero matches={r.lyrics} query={query} />}
            {show("users") && users.length > 0 && (
              <section className="mb-10">
                <Heading>Users</Heading>
                <div className="flex flex-wrap gap-3">
                  {users.map((u) => (
                    <button
                      key={u.handle}
                      onClick={() => go({ page: "user", id: u.handle })}
                      className="focus-ring flex min-w-72 items-center gap-3 rounded-2xl bg-white/[0.04] p-3 pr-5 text-left ring-1 ring-inset ring-white/[0.06] transition hover:bg-white/[0.08]"
                    >
                      <Cover src={u.avatar} seed={u.name} className="size-14 shrink-0" rounded="rounded-full" mark={false} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[17px] font-bold">{u.name}</span>
                          {u.badges.includes("verified") && <Verified className="size-[18px]" />}
                        </span>
                        <span className="mt-1 flex items-center gap-2 text-sm text-white/50">
                          @{u.handle}
                          <Badges ids={u.badges} size="sm" />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {show("songs") && tracks.length > 0 && (
              <section className="mb-10">
                <Heading
                  accent="songs"
                  action={
                    tab === "all" &&
                    tracks.length > 8 && (
                      <button onClick={() => setMore((m) => !m)} className="text-[13px] font-semibold text-muted hover:text-white">
                        {more ? "Show less" : "Show all"}
                      </button>
                    )
                  }
                >
                  Top
                </Heading>
                <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                  {tracks.slice(0, more || tab === "songs" ? 40 : 8).map((t) => (
                    <TrackTile key={t.id} t={t} />
                  ))}
                </div>
              </section>
            )}
            {show("artists") && r && r.artists.length > 0 && (
              <Shelf title="Artists">
                {r.artists.map((a) => (
                  <MediaCard
                    key={a.id}
                    cover={a.cover}
                    seed={a.title}
                    title={a.title}
                    sub="Artist"
                    round
                    onOpen={() => openRef(refOf(a))}
                    onHover={() => warmRef(a)}
                    onPlay={() => playRef(refOf(a))}
                  />
                ))}
              </Shelf>
            )}
            {show("albums") && r && r.albums.length > 0 && (
              <Shelf title="Albums">
                {r.albums.map((a) => (
                  <MediaCard
                    key={a.id}
                    cover={a.cover}
                    seed={a.title}
                    title={a.title}
                    sub={a.sub}
                    onOpen={() => openRef(refOf(a))}
                    onHover={() => warmRef(a)}
                    onPlay={() => playRef(refOf(a))}
                  />
                ))}
              </Shelf>
            )}
            {show("playlists") && r && r.playlists.length > 0 && (
              <Shelf title="Playlists">
                {r.playlists.map((a) => (
                  <MediaCard
                    key={a.id}
                    cover={a.cover}
                    seed={a.title}
                    title={a.title}
                    sub={a.sub}
                    onOpen={() => openRef(refOf(a))}
                    onHover={() => warmRef(a)}
                    onPlay={() => playRef(refOf(a))}
                  />
                ))}
              </Shelf>
            )}
            {res.error && <p className="py-6 text-sm text-muted">Search failed: {res.error}</p>}
            {!sourcesAvailable() && <p className="py-6 text-sm text-muted">YouTube Music and SoundCloud need the Glint desktop app.</p>}
          </>
      )}
    </div>
  );
}

function LyricsHero({ matches, query }: { matches: LyricMatch[]; query: string }) {
  const [top, ...rest] = matches;
  const t = toTrack(top.track);
  const isCur = usePlayer((s) => s.current()?.id === t.id);
  const playing = usePlayer((s) => s.playing);
  return (
    <section className="mb-10">
      <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
        <Mic2 className="size-3.5" /> Found by lyrics
      </p>
      <div className="flex items-center gap-6 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-inset ring-white/[0.07]">
        <Cover src={top.cover} seed={top.title} className="size-32 shrink-0 shadow-xl shadow-black/40" rounded="rounded-xl" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-3xl font-bold tracking-[-0.03em]">{top.title}</h2>
          <p className="mt-0.5 truncate text-[15px] text-white/70">{top.artist}</p>
          {top.snippet && <Snippet text={top.snippet} query={query} className="mt-3 line-clamp-2 text-sm leading-relaxed text-white/55" />}
          {rest.length > 0 && <p className="mt-3 truncate text-xs text-muted">Also: {rest.map((m) => `${m.title} — ${m.artist}`).join(" · ")}</p>}
        </div>
        <button
          onClick={() => (isCur ? toggle() : playSong(t))}
          aria-label={isCur && playing ? "Pause" : "Play"}
          className="mr-2 grid size-14 shrink-0 place-items-center rounded-full bg-white text-black shadow-lg transition hover:scale-105"
        >
          {isCur && playing ? <Pause className="size-6 fill-black" /> : <Play className="ml-1 size-6 fill-black" />}
        </button>
      </div>
    </section>
  );
}

type Tab = "all" | "users" | "songs" | "videos" | "artists" | "albums" | "playlists";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "all", label: "All", icon: <LayoutGrid className="size-4" /> },
  { id: "users", label: "Users", icon: <UsersRound className="size-4" /> },
  { id: "songs", label: "Songs", icon: <Music2 className="size-4" /> },
  { id: "videos", label: "Videos", icon: <Film className="size-4" /> },
  { id: "artists", label: "Artists", icon: <User className="size-4" /> },
  { id: "albums", label: "Albums", icon: <Disc3 className="size-4" /> },
  { id: "playlists", label: "Playlists", icon: <ListMusic className="size-4" /> },
];

function Tabs({ tab, onChange, counts }: { tab: Tab; onChange(t: Tab): void; counts: Record<Exclude<Tab, "all">, number> }) {
  return (
    <div className="mb-8 flex flex-wrap gap-2">
      {TABS.filter((t) => t.id === "all" || counts[t.id as Exclude<Tab, "all">] > 0).map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={clsx(
            "inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition",
            tab === t.id ? "bg-white/[0.12] text-white ring-1 ring-inset ring-white/10" : "text-white/60 hover:bg-white/[0.06] hover:text-white",
          )}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

function RecentSearches() {
  const [picks, setPicks] = useState(recentPicks);
  const curId = usePlayer((st) => st.current()?.id);
  const playing = usePlayer((st) => st.playing);
  useEffect(() => {
    const on = () => setPicks(recentPicks());
    window.addEventListener("glint-searches", on);
    return () => window.removeEventListener("glint-searches", on);
  }, []);
  if (!picks.length)
    return (
      <div className="py-20 text-center">
        <Mic2 className="mx-auto size-8 text-white/30" />
        <p className="mt-4 text-[15px] font-semibold">Heard a song but don't know its name?</p>
        <p className="mt-1 text-sm text-muted">Type a line of the lyrics and Glint finds the song. Titles, artists and links work too.</p>
      </div>
    );
  return (
    <section className="max-w-3xl">
      <div className="mb-2 flex items-center justify-between px-2">
        <p className="text-[13px] font-semibold text-white/70">Recent searches</p>
        <button onClick={clearPicks} className="text-[13px] font-semibold text-white/45 hover:text-white">
          Clear
        </button>
      </div>
      {picks.map((t) => {
        const isCur = curId === t.id;
        return (
          <div
            key={t.id}
            onDoubleClick={() => playSong(t)}
            onContextMenu={(e) => openMenu(e, trackMenu(t))}
            className={clsx("group flex h-16 items-center gap-3.5 rounded-xl px-2 transition", isCur ? "bg-white/[0.07]" : "hover:bg-white/[0.05]")}
          >
            <button onClick={() => (isCur ? toggle() : playSong(t))} className="relative shrink-0" aria-label={`Play ${t.title}`}>
              <Cover src={t.cover} seed={t.album || t.title} className="size-12" rounded="rounded-md" mark={false} />
              <span
                className={clsx(
                  "absolute inset-0 grid place-items-center rounded-md bg-black/55 transition",
                  isCur ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                )}
              >
                {isCur && playing ? <Pause className="size-4 fill-white" /> : <Play className="size-4 fill-white" />}
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold">{t.title}</p>
              <p className="flex items-center truncate text-[13px] text-muted">
                {t.explicit && (
                  <span className="mr-1.5 grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-white/25 text-[9px] font-bold text-black">E</span>
                )}
                <span className="truncate">{t.artist}</span>
              </p>
            </div>
            {t.duration > 0 && <span className="shrink-0 text-[13px] tabular-nums text-muted">{fmtTime(t.duration)}</span>}
            <button
              onClick={(e) => openMenu(e, trackMenu(t))}
              aria-label="More"
              className="grid size-8 shrink-0 place-items-center rounded-md text-white/60 hover:bg-white/[0.08] hover:text-white"
            >
              <MoreVertical className="size-4" />
            </button>
            <button
              onClick={() => forgetPick(t.id)}
              aria-label="Remove from recent searches"
              className="grid size-8 shrink-0 place-items-center rounded-md text-white/45 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </section>
  );
}
