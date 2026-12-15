import clsx from "clsx";
import { Users, Loader2, Pause, Play, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MyWave } from "../components/MyWave";
import { useParty } from "../lib/party";
import { Cover } from "../components/Cover";
import { useAccount } from "../lib/account";
import { findArtist, knownArtist, POPULAR_ARTISTS } from "../lib/artists";
import { openRef, type Ref } from "../lib/collections";
import { useCoverColor } from "../lib/color";
import { useLibrary, useTrackIndex } from "../lib/library";
import { coverOf, madeForYou } from "../lib/madeForYou";
import { playTracks, setNowPlayingOpen, toggle, usePlayer } from "../lib/player";
import { useSettings } from "../lib/settings";
import { sourcesAvailable } from "../lib/sources";
import type { Track } from "../lib/types";

type Filter = "all" | "music" | "mixes" | "artists";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "music", label: "Music" },
  { id: "mixes", label: "Mixes" },
  { id: "artists", label: "Artists" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-3 px-5 text-[22px] font-bold tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

export function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex snap-x gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">{children}</div>;
}

function Tile({ cover, title, sub, round, onClick }: { cover: string | null; title: string; sub: string; round?: boolean; onClick(): void }) {
  return (
    <button onClick={onClick} className="w-[140px] shrink-0 snap-start text-left">
      <Cover src={cover} className="aspect-square w-full" rounded={round ? "rounded-full" : "rounded-xl"} />
      <span className={clsx("mt-2 block truncate text-[14px] font-bold", round && "text-center")}>{title}</span>
      {!round && <span className="block truncate text-[12px] text-white/55">{sub}</span>}
    </button>
  );
}

function NowCard() {
  const t = usePlayer((s) => s.current());
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const color = useCoverColor(t?.cover, t?.title);
  if (!t) return null;
  return (
    <div
      className="mx-5 mt-5 flex items-center gap-3 rounded-2xl p-3 ring-1 ring-inset ring-white/[0.08]"
      style={{ background: `linear-gradient(110deg, color-mix(in srgb, ${color} 55%, #000) 0%, rgba(255,255,255,0.04) 100%)` }}
    >
      <button onClick={() => setNowPlayingOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Cover src={t.cover} className="size-16 shrink-0" rounded="rounded-xl" />
        <span className="min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">Now playing</span>
          <span className="mt-0.5 block truncate text-[17px] font-bold">{t.title}</span>
          <span className="block truncate text-[13px] text-white/65">{t.artist}</span>
        </span>
      </button>
      <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-black">
        {buffering ? <Loader2 className="size-5 animate-spin" /> : playing ? <Pause className="size-5 fill-current" /> : <Play className="ml-0.5 size-5 fill-current" />}
      </button>
    </div>
  );
}

function PartyCard() {
  const go = useSettings((s) => s.go);
  const room = useParty((s) => s.room);
  return (
    <button
      onClick={() => go({ page: "party" })}
      className="mx-5 mt-3 flex w-[calc(100%-40px)] items-center gap-3 rounded-2xl bg-white/[0.05] p-3 text-left ring-1 ring-inset ring-white/[0.08]"
    >
      <span className="grid size-12 place-items-center rounded-xl bg-accent/15 text-accent"><Users /></span>
      <span>
        <span className="block text-[17px] font-bold">Listening party</span>
        <span className="block text-[13px] text-white/60">{room ? "In party · " + room.members.length + " listening" : "Host or join with a code"}</span>
      </span>
    </button>
  );
}

function useArtists(names: string[]) {
  const [refs, setRefs] = useState<Ref[]>(() => names.map(knownArtist).filter((r): r is Ref => !!r));
  useEffect(() => {
    let live = true;
    void Promise.all(names.map(findArtist)).then((all) => live && setRefs(all.filter((r): r is Ref => !!r)));
    return () => {
      live = false;
    };
  }, [names]);
  return refs;
}

const ARTISTS = POPULAR_ARTISTS.slice(0, 12);

export function MobileHome() {
  const [filter, setFilter] = useState<Filter>("all");
  const me = useAccount((s) => s.me);
  const profileName = useSettings((s) => s.profileName);
  const profileAvatar = useSettings((s) => s.profileAvatar);
  const go = useSettings((s) => s.go);
  const history = useLibrary((s) => s.history);
  const counts = useLibrary((s) => s.counts);
  const byId = useTrackIndex();
  const online = sourcesAvailable();
  const mixes = useMemo(() => (online ? madeForYou() : []), [online, counts]);
  const played = useMemo(() => {
    const seen = new Set<string>();
    return history
      .map((h) => byId.get(h.id))
      .filter((t): t is Track => !!t && t.kind !== "radio" && !seen.has(t.id) && !!seen.add(t.id))
      .slice(0, 20);
  }, [history, byId]);
  const artists = useArtists(ARTISTS);
  const name = me?.name || profileName || "Glint";
  const avatar = me?.avatar ?? profileAvatar;
  const show = (f: Filter) => filter === "all" || filter === f;

  return (
    <div className="h-full overflow-y-auto overscroll-contain pb-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(90%_100%_at_30%_0%,rgba(180,40,70,0.35),transparent)]" />
      <header className="relative flex items-center justify-between px-5 pt-4">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-white/60">{greeting()}</p>
          <h1 className="truncate text-[32px] font-extrabold leading-tight tracking-[-0.03em]">{name}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button onClick={() => go({ page: "settings" })} aria-label="Settings" className="grid size-11 place-items-center rounded-full bg-white/[0.08]">
            <SettingsIcon className="size-5" />
          </button>
          <button onClick={() => go({ page: "profile" })} aria-label="Profile">
            {avatar ? (
              <img src={avatar} alt="" className="size-11 rounded-full object-cover ring-2 ring-white/10" />
            ) : (
              <span className="grid size-11 place-items-center rounded-full bg-white/10 text-lg font-bold">{name.slice(0, 1).toUpperCase()}</span>
            )}
          </button>
        </div>
      </header>
      <div className="relative mt-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={clsx("h-9 shrink-0 rounded-full px-4 text-[14px] font-bold transition", filter === f.id ? "bg-white text-black" : "bg-white/[0.08] text-white")}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="relative">
        {filter === "all" && <NowCard />}
        {filter === "all" && <><PartyCard />{sourcesAvailable() && <div className="mx-5 mt-4"><MyWave /></div>}</>}
        {show("mixes") && mixes.length > 0 && (
          <Section title="Made for you">
            <Row>
              {mixes.map((m) => (
                <Tile key={m.id} cover={coverOf(m)} title={m.title} sub={m.sub} onClick={() => go({ page: "mix", id: m.id })} />
              ))}
            </Row>
          </Section>
        )}
        {show("music") && played.length > 0 && (
          <Section title="Recently played">
            <Row>
              {played.map((t, i) => (
                <Tile key={t.id} cover={t.cover} title={t.title} sub={t.artist} onClick={() => playTracks(played, i)} />
              ))}
            </Row>
          </Section>
        )}
        {show("artists") && artists.length > 0 && (
          <Section title="Popular artists">
            <Row>
              {artists.map((a) => (
                <Tile key={a.id} cover={a.cover} title={a.title} sub="Artist" round onClick={() => openRef(a)} />
              ))}
            </Row>
          </Section>
        )}
      </div>
    </div>
  );
}
