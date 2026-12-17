import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowUpRight, Disc3, Pencil } from "lucide-react";
import { playlistArt } from "../lib/collectionArt";
import { Cover } from "../components/Cover";
import { CardPlayButton } from "../components/Shelf";
import { TrackNumber, TrackPlayCover } from "../components/TrackList";
import { useLibrary, useTrackIndex } from "../lib/library";
import { playTracks, toggle, usePlayer, usePlayhead } from "../lib/player";
import { go, useSettings } from "../lib/settings";
import { openRef, playRef, warmRef } from "../lib/collections";
import { media } from "../lib/media";
import { fmtTime, type Track } from "../lib/types";
import type { GlintUser } from "../lib/users";
import { fetchPlaylists, fetchUser, refreshMe, useAccount, type SharedPlaylist } from "../lib/account";
import { fromShare } from "../lib/share";
import { openAccount } from "../components/AccountDialog";
import { Badges, Verified } from "../components/Badges";
import { listened, monthStats, recentPlays } from "../lib/profileStats";
import { artistMedia, loadProfileArtist } from "../lib/artistCatalog";
import { useQuery } from "../lib/sources";
import { ReleaseShelf } from "./Artist";
import { PickDialog, ProfileGrid } from "../components/ProfileGrid";
import { AnimatePresence } from "framer-motion";

function ago(at: number) {
  const m = Math.max(1, Math.round((Date.now() - at) / 60_000));
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
}

function PickButton({ onClick }: { onClick(): void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-full bg-white/[0.08] px-3 py-1 text-[13px] font-semibold tracking-normal text-white/80 transition hover:bg-white/[0.14] hover:text-white"
    >
      Pick
    </button>
  );
}

function Card({
  title,
  sub,
  right,
  children,
  className,
}: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx("rounded-2xl bg-white/[0.04] p-5 ring-1 ring-inset ring-white/[0.05]", className)}>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-[19px] font-bold tracking-[-0.02em]">
          {title} {sub && <span className="ml-1 text-sm font-semibold text-white/40">{sub}</span>}
        </h2>
        {right && <span className="text-[19px] font-bold tracking-[-0.02em]">{right}</span>}
      </div>
      {children}
    </section>
  );
}

function NowPlayingCard() {
  const t = usePlayer((s) => s.current());
  const playing = usePlayer((s) => s.playing);
  const time = usePlayhead((s) => s.time);
  const duration = usePlayer((s) => s.duration);
  if (!t) return null;
  return (
    <section className="flex items-center gap-4 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-inset ring-white/[0.05]">
      <Cover src={t.cover} seed={t.album || t.title} className="size-16 shrink-0" rounded="rounded-lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate font-semibold">{t.title}</p>
          <span className="shrink-0 text-xs text-white/45">{playing ? "Playing" : "Paused"}</span>
        </div>
        <p className="truncate text-sm text-white/55">{t.artist}</p>
        {t.kind !== "radio" && (
          <div className="mt-2 flex items-center gap-3 text-[11px] tabular-nums text-white/55">
            <span>{fmtTime(time)}</span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-white" style={{ width: `${duration ? (time / duration) * 100 : 0}%` }} />
            </div>
            <span>{fmtTime(duration)}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function TheirPlaylists({ handle }: { handle: string }) {
  const { data } = useQuery(`user-playlists:${handle}`, () => fetchPlaylists(handle), 60_000);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  if (!data?.length) return null;
  const tracksOf = (p: SharedPlaylist) => (Array.isArray(p.tracks) ? p.tracks : []).map(fromShare).filter((t): t is Track => !!t);
  const copy = (p: SharedPlaylist) => {
    const id = createPlaylist(p.name, tracksOf(p));
    if (id) go({ page: "playlist", id });
  };
  return (
    <Card title="Playlists">
      <div className="space-y-1">
        {data.map((p) => {
          const tracks = tracksOf(p);
          return (
            <div key={p.id || p.name} className="group flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-white/[0.05]">
              <button
                onClick={() => tracks.length && playTracks(tracks, 0, { shuffle: false })}
                className="focus-ring shrink-0 rounded-md"
                aria-label={`Play ${p.name}`}
              >
                <Cover src={playlistArt(p.cover)} className="size-11" rounded="rounded-md" />
              </button>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block text-sm text-white/50">{p.count} songs</span>
              </span>
              {tracks.length > 0 && (
                <button
                  onClick={() => copy(p)}
                  className="h-8 shrink-0 rounded-full bg-white/[0.08] px-3.5 text-[13px] font-semibold opacity-0 transition hover:bg-white/[0.14] group-hover:opacity-100"
                >
                  Save a copy
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function Profile({ user }: { user?: GlintUser }) {
  const ownName = useSettings((s) => s.profileName);
  const ownAvatar = useSettings((s) => s.profileAvatar);
  const me = useAccount((s) => s.me);
  const mine = !user || user.handle === me?.handle;
  const [other, setOther] = useState(user);
  const shown = mine ? (me ?? user) : other;
  const name = (mine ? me?.name || ownName : other?.name) || "You";
  const { data: catalog } = useQuery(
    shown?.handle ? `profile-catalog:${mine ? "self" : "user"}:${shown.handle}` : null,
    () => loadProfileArtist(mine ? undefined : shown?.handle),
    0,
  );
  const artist = catalog?.artist;
  const avatar = mine && ownAvatar ? media(ownAvatar) : (shown?.avatar ?? undefined);
  const plays = useLibrary((s) => s.plays);
  const counts = useLibrary((s) => s.counts);
  const history = useLibrary((s) => s.history);
  const playlists = useLibrary((s) => s.playlists);
  const saved = useLibrary((s) => s.saved);
  const byId = useTrackIndex();
  const curId = usePlayer((s) => s.current()?.id);
  const playing = usePlayer((s) => s.playing);
  const [discord, setDiscord] = useState<string | null>(null);
  useEffect(() => void (mine && refreshMe().catch(() => {})), [mine]);
  useEffect(() => {
    setOther(user);
    if (mine || !user) return;
    const timer = window.setInterval(() => void fetchUser(user.handle).then(setOther, () => {}), 10_000);
    return () => window.clearInterval(timer);
  }, [user, mine]);
  useEffect(() => void window.glint?.discord?.status().then((s) => setDiscord(s.state === "connected" ? (s.user ?? null) : null)), []);

  const stats = useMemo(() => monthStats({ plays, counts }, byId), [plays, counts, byId]);
  const recent = useMemo(() => recentPlays(history, byId), [history, byId]);
  const period = stats.monthly ? "Month" : "All time";
  const [picking, setPicking] = useState<"saved" | "pinned" | null>(null);
  const savedPicks = useSettings((s) => s.profileSaved);
  const pinnedPicks = useSettings((s) => s.profilePinned);
  const setSettings = useSettings((s) => s.set);
  const savedShown = savedPicks.length ? savedPicks.map((id) => saved.find((r) => r.id === id)).filter((r) => !!r) : saved.slice(0, 4);
  const publicLists = playlists.filter((p) => !p.private);
  const pinnedShown = pinnedPicks.length ? pinnedPicks.map((id) => publicLists.find((p) => p.id === id)).filter((p) => !!p) : publicLists.slice(0, 4);

  return (
    <div className="h-full overflow-y-auto px-10 pb-16 pt-24">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex flex-wrap items-start justify-between gap-6">
          <div className="flex min-w-0 items-center gap-5">
            <div className="relative shrink-0">
              {avatar ? (
                <img src={avatar} alt="" className="size-24 rounded-2xl object-cover" />
              ) : (
                <span className="grid size-24 place-items-center rounded-2xl bg-white/15 text-4xl font-bold">{name.slice(0, 1).toUpperCase()}</span>
              )}
              <span className="absolute -bottom-1 -right-1 size-5 rounded-full border-[3px] border-bg bg-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h1 className="truncate text-[44px] font-bold leading-none tracking-[-0.04em]">{name}</h1>
                {shown?.badges.includes("verified") && <Verified className="size-8 shrink-0" />}
                {shown && <Badges ids={shown.badges} />}
              </div>
              <p className="mt-2 text-[15px] text-white/50">
                {mine ? `${me ? `@${me.handle} · ` : ""}${listened(stats.secs)} listened${stats.monthly ? " this month" : ""}` : `@${shown?.handle}`}
              </p>
            </div>
          </div>
          {mine && (
            <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
              {discord && (
                <span className="inline-flex h-9 items-center gap-2 rounded-full bg-white/[0.08] px-3.5 text-sm font-semibold">
                  <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
                    <path d="M19.3 5.3A16.6 16.6 0 0 0 15.2 4l-.5 1a15.3 15.3 0 0 0-5.4 0L8.8 4a16.6 16.6 0 0 0-4.1 1.3C2.1 9.2 1.4 13 1.7 16.7a16.7 16.7 0 0 0 5 2.5l1.1-1.7-1.7-.8.4-.3a11.9 11.9 0 0 0 11 0l.4.3-1.7.8 1.1 1.7a16.6 16.6 0 0 0 5-2.5c.4-4.3-.7-8-2.9-11.4ZM8.7 14.4c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" />
                  </svg>
                  @{discord}
                </span>
              )}
              {!me && (
                <button
                  onClick={() => openAccount("register")}
                  className="inline-flex h-9 items-center rounded-full bg-accent px-4 text-sm font-bold text-black transition hover:scale-[1.03]"
                >
                  Create account
                </button>
              )}
              <button
                onClick={() => go({ page: "artist-studio" })}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-white/[0.08] px-3.5 text-sm font-semibold transition hover:bg-white/[0.14]"
              >
                <Disc3 className="size-4" /> Artist Studio
              </button>
              <button
                onClick={() => go({ page: "settings" })}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-white/[0.08] px-3.5 text-sm font-semibold transition hover:bg-white/[0.14]"
              >
                <Pencil className="size-4" /> Edit profile
              </button>
            </div>
          )}
        </header>

        {artist && (
          <section aria-label="Artist" className="mb-5 min-w-0 space-y-4 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-inset ring-white/[0.05]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Cover src={artistMedia(artist.avatar)} seed={artist.name} className="size-14 shrink-0" rounded="rounded-xl" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-accent">Artist</p>
                  <h2 className="truncate text-lg font-bold">{artist.name}</h2>
                  <p className="truncate text-sm text-muted">@{artist.handle}</p>
                </div>
              </div>
              <button
                onClick={() => go({ page: "artist", id: artist.handle })}
                className="focus-ring inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-white/[0.08] px-4 text-sm font-semibold hover:bg-white/[0.14]"
              >
                View artist page <ArrowUpRight className="size-4" />
              </button>
            </div>
            {catalog.releases.length > 0 && <ReleaseShelf artist={artist} releases={catalog.releases} />}
          </section>
        )}

        {!mine ? (
          <div className="space-y-4">
            <p className="rounded-2xl bg-white/[0.04] p-5 text-[15px] text-white/70 ring-1 ring-inset ring-white/[0.05]">{shown?.bio || "No bio yet."}</p>
            {shown?.handle && <TheirPlaylists handle={shown.handle} />}
          </div>
        ) : (
          <ProfileGrid
            editable
            blocks={{
              now: <NowPlayingCard />,
              tracks: (
                <Card title="Top tracks" sub={period} right={listened(stats.secs)}>
                  {stats.tracks.length ? (
                    <ol className="space-y-1">
                      {stats.tracks.map((t, i) => (
                        <li key={t.id}>
                          <button
                            onClick={() => (curId === t.id ? toggle() : playTracks(stats.tracks, i))}
                            aria-label={`${curId === t.id && playing ? "Pause" : "Play"} ${t.title}`}
                            className="focus-ring group flex w-full cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-white/[0.05]"
                          >
                            <span className="grid w-5 shrink-0 place-items-center text-sm font-semibold text-white/50">
                              <TrackNumber number={i + 1} active={curId === t.id} playing={playing} />
                            </span>
                            <Cover src={t.cover} seed={t.album || t.title} className="size-11 shrink-0" rounded="rounded-md" mark={false} />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{t.title}</span>
                              <span className="block truncate text-sm text-white/50">{t.artist}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sm text-white/45">Play some songs and they show up here.</p>
                  )}
                </Card>
              ),
              recent: (
                <Card title="Recent">
                  {recent.length ? (
                    <div className="space-y-1">
                      {recent.map(({ t, at }, i) => (
                        <button
                          key={t.id}
                          onClick={() =>
                            curId === t.id
                              ? toggle()
                              : playTracks(
                                  recent.map((x) => x.t),
                                  i,
                                )
                          }
                          aria-label={`${curId === t.id && playing ? "Pause" : "Play"} ${t.title}`}
                          className="focus-ring group flex w-full cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-white/[0.05]"
                        >
                          <TrackPlayCover t={t} className="size-11" playing={curId === t.id && playing} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{t.title}</span>
                            <span className="block truncate text-sm text-white/50">{t.artist}</span>
                          </span>
                          <span className="shrink-0 text-sm text-white/45">{ago(at)}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-white/45">Songs you play show up here.</p>
                  )}
                </Card>
              ),
              artists: (
                <Card title="Top artists" sub={period}>
                  {stats.artists.length ? (
                    <div className="flex flex-wrap gap-2">
                      {stats.artists.map((a, i) => (
                        <button
                          key={a.id ? `${a.kind}:${a.id}` : a.name}
                          onClick={() => a.id && go({ page: a.kind === "glint" ? "artist" : "item", id: a.id })}
                          className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-3 pr-1 ring-1 ring-inset ring-white/[0.06] transition hover:bg-white/[0.1]"
                        >
                          <span className="text-sm font-bold text-white/50">{i + 1}</span>
                          <Cover src={a.cover} seed={a.name} className="size-7" rounded="rounded-full" mark={false} />
                          <span className="pr-2 text-sm font-semibold">{a.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-white/45">Your most played artists show up here.</p>
                  )}
                </Card>
              ),
              saved: (
                <Card title="Saved releases" right={<PickButton onClick={() => setPicking("saved")} />}>
                  {savedShown.length ? (
                    <div className="grid grid-cols-4 gap-3">
                      {savedShown.map((r) => (
                        <div key={r.id} onMouseEnter={() => warmRef(r)} className="group relative">
                          <button
                            onClick={() => openRef(r)}
                            aria-label={`Open ${r.title}`}
                            title={r.title}
                            className="focus-ring block w-full cursor-pointer rounded-lg"
                          >
                            <Cover
                              src={r.cover}
                              seed={r.title}
                              className="aspect-square w-full transition group-hover:brightness-110"
                              rounded={r.type === "artist" ? "rounded-full" : "rounded-lg"}
                            />
                          </button>
                          <CardPlayButton title={r.title} onPlay={() => playRef(r)} className="bottom-2 right-2" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-white/45">Pick up to four releases from your library.</p>
                  )}
                </Card>
              ),
              playlists: (
                <Card title="Pinned playlists" right={<PickButton onClick={() => setPicking("pinned")} />}>
                  {pinnedShown.length ? (
                    <div className="space-y-1">
                      {pinnedShown.map((p) => {
                        const tracks = p.trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t);
                        return (
                          <div key={p.id} className="group relative">
                            <button
                              onClick={() => go({ page: "playlist", id: p.id })}
                              className={clsx(
                                "focus-ring flex w-full cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left transition group-hover:bg-white/[0.05]",
                                tracks.length > 0 && "pr-16",
                              )}
                            >
                              <Cover src={playlistArt(p.cover)} className="size-11 shrink-0" rounded="rounded-md" />
                              <span className="min-w-0">
                                <span className="block truncate font-semibold">{p.name}</span>
                                <span className="block text-sm text-white/50">{p.trackIds.length} songs</span>
                              </span>
                            </button>
                            {tracks.length > 0 && (
                              <CardPlayButton title={p.name} onPlay={() => playTracks(tracks, 0, { shuffle: false })} className="bottom-1.5 right-2" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-white/45">Pin up to four public playlists.</p>
                  )}
                </Card>
              ),
            }}
          />
        )}
      </div>
      <AnimatePresence>
        {picking && (
          <PickDialog
            key={picking}
            title={picking === "saved" ? "Saved releases" : "Pinned playlists"}
            empty={picking === "saved" ? "You have no saved releases yet" : "You have no public playlists yet"}
            items={
              picking === "saved"
                ? saved.map((r) => ({ id: r.id, title: r.title, sub: r.sub, cover: r.cover, round: r.type === "artist" }))
                : publicLists.map((p) => ({ id: p.id, title: p.name, sub: `${p.trackIds.length} songs`, cover: p.cover ?? null }))
            }
            picked={picking === "saved" ? savedShown.map((r) => r.id) : pinnedShown.map((p) => p.id)}
            onSave={(ids) => setSettings(picking === "saved" ? { profileSaved: ids } : { profilePinned: ids })}
            onClose={() => setPicking(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
