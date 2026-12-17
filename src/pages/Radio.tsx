import { AnimatePresence, motion } from "framer-motion";
import { Headphones, Pause, Play, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Cover } from "../components/Cover";
import { EqBars } from "../components/TrackList";
import { Tabs } from "../components/ui";
import { fetchSongs, stationTrack, useStations, type Song, type Station } from "../lib/radio";
import { playTracks, toggle, usePlayer } from "../lib/player";
import { hashHue } from "../lib/types";

export function Radio() {
  const { stations, error } = useStations();
  const [genre, setGenre] = useState("all");
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState<string | null>(null);

  const genres = useMemo(() => {
    const count = new Map<string, number>();
    for (const s of stations ?? []) count.set(s.genre, (count.get(s.genre) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g]) => g);
  }, [stations]);
  const list = (stations ?? []).filter((s) => (genre === "all" || s.genre === genre) && `${s.title} ${s.description} ${s.genre}`.toLowerCase().includes(q.toLowerCase()));
  const sel = (stations ?? []).find((s) => s.id === selId) ?? list[0];

  return (
    <div className="flex h-full gap-5 px-6 pb-4">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-end justify-between gap-4 pt-4">
          <div>
            <h1 className="text-3xl font-bold tracking-[-0.03em]">Radio</h1>
            <p className="mt-1 text-sm text-muted">Commercial-free stations, streaming live from SomaFM.</p>
          </div>
          <label className="flex h-9 w-64 items-center gap-2 rounded-xl bg-white/[0.05] px-3 ring-1 ring-inset ring-line focus-within:ring-white/25">
            <Search className="size-4 text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search stations" className="w-full bg-transparent text-sm outline-none placeholder:text-faint" />
          </label>
        </div>
        <div className="mt-6 border-b border-line pb-3">
          <Tabs value={genre} onChange={setGenre} items={[{ value: "all", label: "All" }, ...genres.map((g) => ({ value: g, label: g[0].toUpperCase() + g.slice(1) }))]} />
        </div>
        <div className="-mr-3 mt-5 flex-1 overflow-y-auto pb-4 pr-3">
          {error && <p className="py-16 text-center text-sm text-muted">Couldn't reach the radio directory. Check your connection.</p>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
            {!stations && !error && Array.from({ length: 10 }, (_, i) => <div key={i} className="aspect-[16/11] animate-pulse rounded-2xl bg-white/[0.04]" />)}
            {list.map((s) => (
              <StationCard key={s.id} s={s} selected={sel?.id === s.id} onSelect={() => setSelId(s.id)} />
            ))}
          </div>
        </div>
      </section>
      {sel && <StationPanel s={sel} />}
    </div>
  );
}

function StationCard({ s, selected, onSelect }: { s: Station; selected: boolean; onSelect(): void }) {
  const isCur = usePlayer((st) => st.current()?.id === `radio-${s.id}`);
  const playing = usePlayer((st) => st.playing);
  return (
    <button
      onClick={onSelect}
      onDoubleClick={() => playTracks([stationTrack(s)])}
      aria-pressed={selected}
      style={{ contentVisibility: "auto", background: "radial-gradient(at top right, hsl(" + hashHue(s.id) + " 50% 42%), #191922)" }}
      className="on-art group relative aspect-[16/11] cursor-pointer overflow-hidden rounded-2xl text-left"
    >
      <div className="absolute inset-0 bg-black/30 transition-colors group-hover:bg-black/15" />
      <Cover src={s.image} seed={s.title} className="absolute right-3 top-3 size-16 shadow-xl transition duration-500 group-hover:scale-105" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
      {isCur && playing && (
        <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-md bg-black/50 px-2 py-1 text-[10px] font-semibold backdrop-blur">
          <EqBars /> On air
        </span>
      )}
      <div className="absolute inset-x-3.5 bottom-3">
        <p className="truncate text-lg font-bold tracking-tight">{s.title}</p>
        <p className="truncate text-[11px] text-white/60">
          {s.genre} · {s.listeners.toLocaleString()} listening
        </p>
      </div>
      <span aria-hidden="true" className={clsx("pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow", selected ? "inset-ring-2 inset-ring-white" : "inset-ring-1 inset-ring-white/[0.08] group-hover:inset-ring-white/40 group-focus-visible:inset-ring-white/60")} />
    </button>
  );
}

function StationPanel({ s }: { s: Station }) {
  const isCur = usePlayer((st) => st.current()?.id === `radio-${s.id}`);
  const playing = usePlayer((st) => st.playing);
  const [songs, setSongs] = useState<Song[] | null>(null);
  useEffect(() => {
    let alive = true;
    setSongs(null);
    const load = () => fetchSongs(s.id).then((x) => alive && setSongs(x)).catch(() => alive && setSongs([]));
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [s.id]);
  const now = songs?.[0];

  return (
    <aside className="flex w-[360px] shrink-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface">
      <AnimatePresence mode="wait">
        <motion.div key={s.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="relative h-44 shrink-0 overflow-hidden">
            <div className="absolute inset-0 scale-125 opacity-70 blur-2xl">
              <Cover src={s.image} seed={s.title} className="size-full" rounded="" mark={false} />
            </div>
            <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/30 to-transparent" />
            <Cover src={s.image} seed={s.title} className="absolute bottom-0 left-6 size-28 shadow-2xl shadow-black/50" />
          </div>
          <div className="px-6 pt-4">
            <h2 className="text-2xl font-bold tracking-tight">{s.title}</h2>
            <p className="mt-0.5 text-sm text-muted">{s.genre} · hosted by {s.dj}</p>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">{s.description}</p>

            <div className="mt-5 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-inset ring-line">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                <span className="size-1.5 rounded-full bg-red-400" /> On air now
              </p>
              <p className="mt-2 truncate font-semibold">{now?.title ?? "…"}</p>
              <p className="truncate text-xs text-muted">{now ? `${now.artist} · ${now.album}` : "Loading"}</p>
            </div>

            <p className="mb-2 mt-6 text-xs font-semibold text-muted">Recently played</p>
            <div className="pb-4">
              {(songs ?? []).slice(1, 9).map((x, i) => (
                <div key={i} className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{x.title}</p>
                    <p className="truncate text-xs text-muted">{x.artist}</p>
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-faint">{new Date(x.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="flex items-center gap-2 border-t border-line p-4">
        <button onClick={() => (isCur ? toggle() : playTracks([stationTrack(s)]))} className="focus-ring inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-white/90 active:scale-[0.98]">
          {isCur && playing ? <Pause className="size-4 fill-black" /> : <Play className="size-4 fill-black" />}
          {isCur && playing ? "Pause" : "Listen live"}
        </button>
        <span className="flex h-11 items-center gap-1.5 rounded-xl bg-white/[0.05] px-3 text-xs text-muted ring-1 ring-inset ring-line">
          <Headphones className="size-4" /> {s.listeners.toLocaleString()}
        </span>
      </div>
    </aside>
  );
}
