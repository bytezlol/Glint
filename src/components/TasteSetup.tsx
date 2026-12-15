import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Loader2, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Cover } from "./Cover";
import { useSettings } from "../lib/settings";
import { hiRes, sources, sourcesAvailable } from "../lib/sources";
import { findArtist, knownArtist, POPULAR_ARTISTS } from "../lib/artists";
import { buildYourMix } from "../lib/mix";
import { DISCOVERY, GENRES, NO_TASTE, VERSIONS, type Taste } from "../lib/taste";

type Artist = Taste["artists"][number];

const STEPS = [
  { title: "What do you listen to?", sub: "Pick a few genres. Glint shapes autoplay and My Wave around them." },
  { title: "Who are your favorites?", sub: "Choose artists you love so their sound shows up more." },
  { title: "Which versions do you like?", sub: "Autoplay will lean into these and skip the rest." },
  { title: "How adventurous are you?", sub: "Decide how much new music shows up between your favorites." },
];

function Tile({
  on,
  onClick,
  from,
  to,
  children,
  className,
}: {
  on: boolean;
  onClick(): void;
  from: string;
  to: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
      className={clsx(
        "focus-ring relative overflow-hidden rounded-2xl p-4 text-left transition duration-200 hover:scale-[1.02]",
        on ? "ring-[3px] ring-white" : "opacity-80 ring-1 ring-white/10 hover:opacity-100",
        className,
      )}
    >
      {children}
      {on && <Check className="absolute right-3 top-3 size-5 rounded-full bg-white p-1 text-black" strokeWidth={3} />}
    </button>
  );
}

function ArtistCard({ artist, on, onClick }: { artist: Artist; on: boolean; onClick(): void }) {
  const [cover, setCover] = useState(artist.cover ?? knownArtist(artist.name)?.cover ?? null);
  const box = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = box.current;
    if (cover || !el || !sourcesAvailable()) return;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        seen.disconnect();
        void findArtist(artist.name).then((a) => setCover(a?.cover ?? null));
      },
      { rootMargin: "400px 0px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [artist.name, cover]);
  return (
    <button
      ref={box}
      onClick={onClick}
      aria-pressed={on}
      className={clsx(
        "focus-ring group relative aspect-[4/5] overflow-hidden rounded-2xl text-left transition duration-200",
        on ? "ring-[3px] ring-white" : "ring-1 ring-white/10 hover:ring-white/30",
      )}
    >
      <Cover src={cover} seed={artist.name} className="absolute inset-0 size-full transition duration-500 group-hover:scale-105" rounded="" mark={false} />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
      <p className="absolute inset-x-3 bottom-3 truncate text-[17px] font-bold drop-shadow-lg">{artist.name}</p>
      {on && <Check className="absolute right-3 top-3 size-6 rounded-full bg-white p-1 text-black" strokeWidth={3} />}
    </button>
  );
}

function ArtistStep({ taste, change }: { taste: Taste; change(p: Partial<Taste>): void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Artist[] | null>(null);
  const [busy, setBusy] = useState(false);
  const suggested = useMemo(() => {
    const picked = GENRES.filter((g) => taste.genres.includes(g.id));
    const rest = GENRES.filter((g) => !picked.includes(g));
    const pool = [...picked.flatMap((g) => g.artists), ...POPULAR_ARTISTS, ...rest.flatMap((g) => g.artists)];
    return [...new Set(pool)].map((name) => ({ name, cover: null }));
  }, [taste.genres]);

  useEffect(() => {
    const q = query.trim();
    if (!q || !sourcesAvailable()) return setFound(null);
    setBusy(true);
    const t = setTimeout(
      () =>
        void sources
          .search(q, "youtube")
          .then((r) => setFound(r.artists.slice(0, 6).map((a) => ({ name: a.title, cover: hiRes(a.cover) }))))
          .catch(() => setFound([]))
          .finally(() => setBusy(false)),
      350,
    );
    return () => clearTimeout(t);
  }, [query]);

  const on = (a: Artist) => taste.artists.some((x) => x.name === a.name);
  const flip = (a: Artist) => change({ artists: on(a) ? taste.artists.filter((x) => x.name !== a.name) : [...taste.artists, a] });
  const shown = found ?? [...taste.artists.filter((a) => !suggested.some((s) => s.name === a.name)), ...suggested];

  return (
    <>
      <label className="mb-5 flex h-11 items-center gap-3 rounded-xl bg-white/[0.06] px-4 ring-1 ring-inset ring-white/10 focus-within:ring-white/25">
        {busy ? <Loader2 className="size-4 animate-spin text-white/50" /> : <Search className="size-4 text-white/50" />}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for an artist"
          className="w-full bg-transparent text-sm outline-none placeholder:text-white/40"
        />
      </label>
      <div className="grid grid-cols-6 gap-3">
        {shown.map((a) => (
          <ArtistCard key={a.name} artist={a} on={on(a)} onClick={() => flip(a)} />
        ))}
      </div>
      {found?.length === 0 && <p className="py-10 text-center text-sm text-white/45">No artists found.</p>}
    </>
  );
}

export function TasteSetup() {
  const asked = useSettings((s) => s.tasteAsked);
  const set = useSettings((s) => s.set);
  const [taste, setTaste] = useState<Taste>(() => useSettings.getState().taste ?? NO_TASTE);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  if (asked) return null;

  const change = (p: Partial<Taste>) => setTaste((t) => ({ ...t, ...p }));
  const finish = () => {
    set({ taste, tasteAsked: true });
    void buildYourMix();
  };
  const move = (to: number) => (to >= STEPS.length ? finish() : (setDir(to > step ? 1 : -1), setStep(to)));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const picked = [taste.genres.length, taste.artists.length, taste.versions.length, 1][step] > 0;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[90] flex flex-col bg-[#0a0a0c]/95 backdrop-blur-2xl">
      <div className="flex items-center justify-between px-10 pt-8">
        <div className="flex gap-1.5">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={clsx("h-1.5 rounded-full transition-all duration-300", i === step ? "w-8 bg-white" : i < step ? "w-4 bg-white/60" : "w-4 bg-white/15")}
            />
          ))}
        </div>
        <button
          onClick={finish}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-white/55 transition hover:bg-white/[0.06] hover:text-white"
        >
          Skip setup <X className="size-4" />
        </button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            initial={{ opacity: 0, x: dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -40 }}
            transition={{ duration: 0.3, ease: [0.2, 0.7, 0.2, 1] }}
            className="mx-auto max-w-5xl px-10 pb-10 pt-10"
          >
            <h1 className="text-[40px] font-bold tracking-[-0.035em]">{STEPS[step].title}</h1>
            <p className="mb-8 mt-2 text-[15px] text-white/55">{STEPS[step].sub}</p>

            {step === 0 && (
              <div className="grid grid-cols-4 gap-3">
                {GENRES.map((g) => (
                  <Tile
                    key={g.id}
                    on={taste.genres.includes(g.id)}
                    onClick={() => change({ genres: toggle(taste.genres, g.id) })}
                    from={g.from}
                    to={g.to}
                    className="h-28"
                  >
                    <span className="absolute bottom-3.5 left-4 text-[19px] font-bold tracking-[-0.02em] drop-shadow">{g.label}</span>
                  </Tile>
                ))}
              </div>
            )}

            {step === 1 && <ArtistStep taste={taste} change={change} />}

            {step === 2 && (
              <div className="grid grid-cols-2 gap-3">
                {VERSIONS.map((v) => (
                  <Tile
                    key={v.id}
                    on={taste.versions.includes(v.id)}
                    onClick={() => change({ versions: toggle(taste.versions, v.id) })}
                    from={v.from}
                    to={v.to}
                    className="h-40 p-6"
                  >
                    <span className="absolute bottom-6 left-6">
                      <span className="block text-[26px] font-bold tracking-[-0.03em]">{v.label}</span>
                      <span className="mt-1 block text-sm text-white/75">{v.hint}</span>
                    </span>
                  </Tile>
                ))}
              </div>
            )}

            {step === 3 && (
              <div className="grid grid-cols-3 gap-3">
                {DISCOVERY.map((d, i) => (
                  <button
                    key={d.id}
                    onClick={() => change({ discovery: d.id })}
                    className={clsx(
                      "focus-ring relative h-44 overflow-hidden rounded-2xl bg-white/[0.05] p-6 text-left transition",
                      taste.discovery === d.id ? "ring-[3px] ring-white" : "ring-1 ring-inset ring-white/10 hover:bg-white/[0.08]",
                    )}
                  >
                    <span className="flex gap-1">
                      {[0, 1, 2].map((k) => (
                        <span key={k} className={clsx("size-2.5 rounded-full", k <= i ? "bg-white" : "bg-white/20")} />
                      ))}
                    </span>
                    <span className="absolute bottom-6 left-6 right-6">
                      <span className="block text-[22px] font-bold tracking-[-0.02em]">{d.label}</span>
                      <span className="mt-1 block text-sm text-white/55">{d.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex items-center justify-between border-t border-white/[0.06] px-10 py-5">
        {step > 0 ? (
          <button
            onClick={() => move(step - 1)}
            className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white/70 transition hover:bg-white/[0.06] hover:text-white"
          >
            <ArrowLeft className="size-4" /> Back
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          {step < STEPS.length - 1 && (
            <button
              onClick={() => move(step + 1)}
              className="h-11 rounded-xl px-5 text-sm font-semibold text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              Skip
            </button>
          )}
          <button
            onClick={() => move(step + 1)}
            disabled={!picked}
            className="h-11 min-w-32 rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90 disabled:opacity-30"
          >
            {step === STEPS.length - 1 ? "Start listening" : "Continue"}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
