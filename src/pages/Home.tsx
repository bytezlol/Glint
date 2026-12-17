import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, ExternalLink, LayoutGrid, Loader2, Pause, Play, Replace, RotateCcw, Shuffle, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { HomeMore } from "../components/HomeMore";
import { openMenu, type MenuItem } from "../components/ContextMenu";
import { CardPlayButton } from "../components/Shelf";
import { useFrozenWhileHidden } from "../lib/visible";
import clsx from "clsx";
import { Cover } from "../components/Cover";
import { EqBars } from "../components/TrackList";
import { groupAlbums, HOME_LAYOUT, useLibrary, useTrackIndex } from "../lib/library";
import { playbackRevision, playerNotice, playTracks, toggle, usePlayer } from "../lib/player";
import { homeArtists } from "../lib/artists";
import { playlistArt } from "../lib/collectionArt";
import { useSettings } from "../lib/settings";
import { useCoverColor } from "../lib/color";
import { openRef, tracksOf, type Ref } from "../lib/collections";
import { hiRes } from "../lib/sources";
import type { Track } from "../lib/types";

interface Feature {
  id: string;
  chip: string;
  title: string;
  sub: string;
  cover: string | null;
  seed: string;

  tracks: () => Promise<Track[]>;

  has(t: Track | null): boolean;
  ref?: Ref;
  open?(): void;
}

const typeName = (r: Ref) => (r.type === "artist" ? "Artist" : r.type === "album" ? "Album" : "Playlist");

function refFeature(r: Ref): Feature {
  let cached: Track[] | null = null;
  return {
    id: `ref:${r.id}`,
    ref: r,
    chip: r.source === "glint" ? "Your playlist" : typeName(r),
    title: r.title,
    sub: r.sub,
    cover: r.source === "glint" ? playlistArt(r.cover) : r.cover,
    seed: r.title,
    tracks: async () => (cached ??= await tracksOf(r)),
    has: (t) => !!t && !!cached?.some((x) => x.id === t.id),
    open: () => openRef(r),
  };
}

export function Home() {
  const history = useFrozenWhileHidden(useLibrary((s) => s.history));
  const recent = useFrozenWhileHidden(useLibrary((s) => s.recent));
  const tracks = useLibrary((s) => s.tracks);
  const byId = useTrackIndex();
  const go = useSettings((s) => s.go);
  const cur = usePlayer((s) => s.current());
  const playing = usePlayer((s) => s.playing);

  const layout = useLibrary((s) => s.home);
  const playlists = useLibrary((s) => s.playlists);
  const saved = useLibrary((s) => s.saved);
  const setHome = useLibrary((s) => s.setHome);
  const favorites = useSettings((s) => s.taste.artists);
  const hiddenArtists = useSettings((s) => s.hiddenArtists);

  const items: Feature[] = useMemo(() => {
    const out: Feature[] = [];
    const played = history.map((h) => byId.get(h.id)).filter((t): t is Track => !!t);
    const last = played[0];
    const song = (t: Track, id = `song:${t.id}`): Feature => ({
      id,
      chip: t.artists?.[0]?.name ?? t.artist.split(/\s*,\s*/)[0],
      title: t.title,
      sub: t.album && t.album !== t.title ? t.album : t.artist,
      cover: t.cover,
      seed: t.album || t.title,
      tracks: async () => [t, ...played.filter((x) => x.id !== t.id).slice(0, 49)],
      has: (x) => x?.id === t.id,
      open: t.albumId ? () => go({ page: "item", id: t.albumId! }) : undefined,
    });
    if (last) out.push(song(last, `last:${last.id}`));

    for (const r of recent.filter((r) => r.id !== last?.albumId).slice(0, 9)) out.push(refFeature(r));
    for (const a of groupAlbums(tracks).slice(0, Math.max(0, 10 - out.length))) {
      if (out.some((o) => o.id === `ref:${a.id}`)) continue;
      out.push({
        id: `local:${a.id}`,
        chip: "Album",
        title: a.title,
        sub: `${a.artist} · ${a.tracks.length} songs`,
        cover: a.cover,
        seed: a.title,
        tracks: async () => a.tracks,
        has: (t) => a.tracks.some((x) => x.id === t?.id),
        open: () => go({ page: "album", id: a.id }),
      });
    }
    if (!out.length && !played.length) {
      out.push(...homeArtists(favorites, hiddenArtists).map(refFeature));
    }
    const seen = new Set<string>();
    const rank = (f: Feature) => (layout.order.includes(f.id) ? layout.order.indexOf(f.id) : layout.order.length);
    const shown = out
      .map((f) => (layout.swaps[f.id] ? refFeature(layout.swaps[f.id]) : f))
      .filter((f) => !layout.hidden.includes(f.id) && !seen.has(f.id) && !!seen.add(f.id))
      .map((f, i) => ({ f, i }))
      .sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i)
      .map(({ f }) => f)
      .slice(0, 5);
    const songs = played
      .slice(0, 30)
      .map((t) => song(t))
      .filter((f) => !seen.has(f.id) && !seen.has(`last:${f.id.slice(5)}`));
    const fill = songs.filter((f) => !layout.hidden.includes(f.id) && !layout.hidden.includes(`last:${f.id.slice(5)}`));
    const extra = (shown.length || fill.length ? fill : songs).slice(0, 5 - shown.length);
    return [...shown, ...extra];
  }, [history, recent, tracks, byId, go, layout, favorites, hiddenArtists]);

  const tileMenu = (f: Feature, at: number): MenuItem[] => {
    const ids = items.map((x) => x.id);
    const move = (to: number) => {
      const next = [...ids];
      [next[at], next[to]] = [next[to], next[at]];
      setHome({ ...layout, order: next });
    };
    const slot = Object.keys(layout.swaps).find((k) => `ref:${layout.swaps[k].id}` === f.id) ?? f.id;
    const options: Ref[] = [
      ...playlists.map((p) => ({
        id: p.id,
        source: "glint",
        type: "playlist" as const,
        title: p.name,
        sub: `${p.trackIds.length} songs`,
        cover: p.cover ?? null,
      })),
      ...saved,
      ...recent,
    ]
      .filter((r, i, all) => !ids.includes(`ref:${r.id}`) && all.findIndex((x) => x.id === r.id) === i)
      .slice(0, 14);
    return [
      ...(f.open ? [{ label: "Open", icon: <ExternalLink />, run: f.open }] : []),
      {
        label: "Replace with",
        icon: <Replace />,
        sub: options.length
          ? options.map((r) => ({
              label: r.title,
              hint: typeName(r),
              run: () => setHome({ ...layout, hidden: layout.hidden.filter((h) => h !== `ref:${r.id}`), swaps: { ...layout.swaps, [slot]: r } }),
            }))
          : [{ label: "Nothing else to show yet" }],
      },
      ...(at > 0 ? [{ label: "Move left", icon: <ArrowLeft />, run: () => move(at - 1) }] : []),
      ...(at < ids.length - 1 ? [{ label: "Move right", icon: <ArrowRight />, run: () => move(at + 1) }] : []),
      { divider: true },
      { label: "Remove from Home", icon: <Trash2 />, danger: true, run: () => setHome({ ...layout, hidden: [...layout.hidden, f.id] }) },
      ...(layout === HOME_LAYOUT ? [] : [{ label: "Reset Home", icon: <RotateCcw />, run: () => setHome(HOME_LAYOUT) }]),
    ];
  };

  const [selId, setSelId] = useState<string | null>(null);
  const sel = items.find((i) => i.id === selId) ?? items[0];
  const color = useCoverColor(sel?.cover, sel?.seed);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const request = useRef(0);
  const isCur = !!sel?.has(cur);

  const start = async (f: Feature, shuffle = false) => {
    if (f.has(usePlayer.getState().current())) return toggle();
    const revision = playbackRevision();
    const current = ++request.current;
    setLoadingId(f.id);
    const ts = await f.tracks().catch(() => []);
    if (current !== request.current) return;
    setLoadingId(null);
    if (playbackRevision() !== revision) return;
    if (!ts.length) return playerNotice(`Couldn’t load songs for ${f.title}. Try again in a moment.`);
    if (f.ref) useLibrary.getState().touch(f.ref);
    playTracks(ts, 0, { shuffle });
  };

  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  const settle = useRef(0);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const past = el.scrollTop > 40;
    if (past !== scrolled) setScrolled(past);

    el.classList.add("scrolling");
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => el.classList.remove("scrolling"), 150);
  };

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={scroller} onScroll={onScroll} className="relative h-full overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
        <div className="relative isolate flex h-full min-h-[600px] flex-col px-12 pb-6 pt-20">
          <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden [transform:translateZ(0)]">
            <AnimatePresence mode="sync">
              {sel && (
                <motion.div
                  key={sel.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.7 }}
                  className="absolute inset-0"
                >
                  <div className="absolute left-0 top-0 h-[10%] w-[10%] origin-top-left scale-[11] opacity-40 blur-[6px] saturate-150">
                    <Cover src={sel.cover} seed={sel.seed} className="size-full" rounded="" mark={false} />
                  </div>
                  <div
                    className="absolute -right-[10%] top-[5%] size-[70vh] rounded-full opacity-40"
                    style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/70 to-bg/10" />
            <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-bg via-bg/80 to-transparent" />
          </div>

          {sel ? (
            <div className="flex min-h-0 flex-1 items-center justify-between gap-12">
              <motion.div
                key={sel.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="min-w-0 max-w-xl"
              >
                <h1 className="title-clamp line-clamp-2 text-[60px] font-bold tracking-[-0.035em]">{sel.title}</h1>
                <p className="mt-4 line-clamp-2 max-w-md text-sm leading-relaxed text-white/60">{sel.sub}</p>
                <div className="mt-7 flex items-center gap-2">
                  <button
                    onClick={() => start(sel)}
                    className="focus-ring inline-flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90 active:scale-[0.98]"
                  >
                    {loadingId === sel.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : isCur && playing ? (
                      <Pause className="size-4 fill-black" />
                    ) : (
                      <Play className="size-4 fill-black" />
                    )}
                    {isCur && playing ? "Pause" : isCur ? "Resume" : "Play"}
                  </button>
                  <GlassBtn label="Shuffle" onClick={() => start(sel, true)}>
                    <Shuffle className="size-[18px]" />
                  </GlassBtn>
                  {sel.open && (
                    <GlassBtn label="Open" onClick={sel.open}>
                      <ExternalLink className="size-[18px]" />
                    </GlassBtn>
                  )}
                </div>
              </motion.div>
              <motion.div
                key={`${sel.id}-art`}
                initial={{ opacity: 0, scale: 0.96, rotate: -2 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
                className="hidden shrink-0 lg:block"
              >
                <Cover
                  src={sel.ref?.type === "artist" ? sel.cover : hiRes(sel.cover)}
                  seed={sel.seed}
                  className="size-[min(40vh,380px)] shadow-2xl shadow-black/60 ring-1 ring-white/10"
                  rounded="rounded-3xl"
                />
              </motion.div>
            </div>
          ) : (
            <div className="flex flex-1 items-center">
              <button onClick={() => go({ page: "search" })} className="focus-ring rounded-xl bg-white px-6 py-3 font-semibold text-black">Find an artist</button>
            </div>
          )}

          <div className="flex gap-4">
            {items.map((i, at) => {
              const on = i.id === sel?.id;
              const isPlaying = i.has(cur) && playing;
              return (
                <div key={i.id} onContextMenu={(e) => openMenu(e, tileMenu(i, at))} className="group relative min-w-0 flex-1">
                  <button
                    onClick={() => {
                      if (sel?.id !== i.id) {
                        request.current++;
                        setLoadingId(null);
                        setSelId(i.id);
                      }
                    }}
                    onDoubleClick={() => start(i)}
                    className={clsx(
                      "on-art focus-ring relative block h-[150px] w-full cursor-pointer overflow-hidden rounded-2xl text-left transition duration-300",
                      on ? "shadow-2xl shadow-black/60 ring-2 ring-white" : "ring-1 ring-white/[0.08] group-hover:ring-white/25",
                    )}
                  >
                    <Cover
                      src={i.cover}
                      seed={i.seed}
                      className={clsx(
                        "absolute inset-0 size-full transition duration-500 group-hover:scale-105",
                        on ? "brightness-100" : "brightness-[0.7] group-hover:brightness-90",
                      )}
                      rounded=""
                      mark={false}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                    {isPlaying && (
                      <span className="absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-black/60">
                        <EqBars />
                      </span>
                    )}
                    <p className="absolute bottom-3.5 left-4 right-4 truncate text-[22px] font-bold tracking-[-0.02em] drop-shadow-lg group-hover:right-16 group-focus-within:right-16">
                      {i.title}
                    </p>
                  </button>
                  <CardPlayButton title={i.title} onPlay={() => start(i)} playing={isPlaying} className="bottom-3 right-3" />
                </div>
              );
            })}
            <button
              onClick={() => go({ page: "library" })}
              className="focus-ring grid h-[150px] w-24 shrink-0 place-items-center rounded-2xl bg-white/[0.06] text-white/80 ring-1 ring-inset ring-white/[0.08] transition hover:bg-white/[0.12] hover:text-white"
              aria-label="Everything in your library"
              title="Library"
            >
              <LayoutGrid className="size-7" />
            </button>
          </div>
        </div>
        <div className="relative bg-bg">
          <HomeMore />
        </div>
      </div>

      <div
        className={clsx(
          "pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-bg to-transparent transition-opacity",
          scrolled ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

function GlassBtn({ label, onClick, children }: { label: string; onClick(): void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="focus-ring grid size-11 place-items-center rounded-xl bg-white/[0.08] text-white/80 ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.14] hover:text-white"
    >
      {children}
    </button>
  );
}
