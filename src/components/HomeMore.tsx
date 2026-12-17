import { useEffect, useMemo, useRef, useState } from "react";
import { MyWave } from "./MyWave";
import { preloadArtwork } from "../lib/artwork";
import { playlistArt } from "../lib/collectionArt";
import { wanted } from "../lib/hidden";
import { findArtist, knownArtist, POPULAR_ARTISTS } from "../lib/artists";
import { coverOf, madeForYou, tracksOfMix } from "../lib/madeForYou";
import { Heading, MediaCard, Shelf, TrackTile } from "./Shelf";
import { useLibrary, useTrackIndex } from "../lib/library";
import { playSong, playTracks, usePlayer } from "../lib/player";
import { isStreamed, sources, sourcesAvailable, toTrack, useQuery } from "../lib/sources";
import { openRef, playRef, warmRef, type Ref } from "../lib/collections";
import { refMenu, trackMenu } from "../lib/menus";
import { recentSearches } from "../lib/searches";
import { go } from "../lib/settings";
import { useFrozenWhileHidden } from "../lib/visible";
import type { Track } from "../lib/types";

const CHART = "PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i";

const artistKey = (t: Track) => (t.artistId ?? t.artist).toLowerCase();

function PopularArtist({ name }: { name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [ref, setRef] = useState<Ref | null>(() => knownArtist(name));
  useEffect(() => {
    const el = box.current;
    if (!el || ref) return;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        seen.disconnect();
        void findArtist(name).then(setRef);
      },
      { rootMargin: "900px 600px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [name]);
  return (
    <div ref={box} className="shrink-0">
      <MediaCard
        cover={ref?.cover ?? null}
        seed={name}
        title={name}
        sub="Artist"
        round
        onOpen={() => ref && go({ page: "item", id: ref.id, ref })}
        onPlay={ref ? () => playRef(ref) : undefined}
        onHover={() => ref && warmRef(ref)}
        menu={ref ? () => refMenu(ref) : undefined}
      />
    </div>
  );
}

function blend(lists: Track[][], skip: Set<string>, n: number, perArtist = 2): Track[] {
  const out: Track[] = [];
  const per = new Map<string, number>();
  for (let i = 0; out.length < n && lists.some((l) => i < l.length); i++)
    for (const l of lists) {
      const t = l[i];
      if (!t || skip.has(t.id) || out.length >= n || !wanted(t)) continue;
      const k = artistKey(t);
      if ((per.get(k) ?? 0) >= perArtist) continue;
      per.set(k, (per.get(k) ?? 0) + 1);
      skip.add(t.id);
      out.push(t);
    }
  return out;
}

export function HomeMore() {
  const history = useFrozenWhileHidden(useLibrary((s) => s.history));
  const recent = useFrozenWhileHidden(useLibrary((s) => s.recent));
  const counts = useFrozenWhileHidden(useLibrary((s) => s.counts));
  const remote = useLibrary((s) => s.remote);
  const byId = useTrackIndex();
  const curId = usePlayer((s) => s.current()?.id);
  const online = sourcesAvailable();

  const [searches, setSearches] = useState(recentSearches);
  useEffect(() => {
    const on = () => setSearches(recentSearches());
    window.addEventListener("glint-searches", on);
    return () => window.removeEventListener("glint-searches", on);
  }, []);

  const played = useMemo(() => history.map((h) => byId.get(h.id)).filter((t): t is Track => !!t && t.kind !== "radio"), [history, byId]);
  const heard = useMemo(() => new Set(history.slice(0, 120).map((h) => h.id)), [history]);

  const seeds = useMemo(() => {
    const seen = new Set<string>();
    return played.filter((t) => isStreamed(t) && !seen.has(artistKey(t)) && !!seen.add(artistKey(t))).slice(0, 4);
  }, [played]);
  const radios = useQuery(online && seeds.length ? `home:radios:${seeds.map((s) => s.id).join(",")}` : null, () =>
    Promise.all(seeds.map((s) => sources.radio(s.id).catch(() => [] as Track[]))),
  );

  const mixes = useMemo(() => (online ? madeForYou() : []), [online, counts]);

  const queries = searches.slice(0, 3);
  const searched = useQuery(online && queries.length ? `home:searches:${queries.join("|")}` : null, () =>
    Promise.all(
      queries.map((q) =>
        sources
          .search(q)
          .then((r) => r.tracks.map(toTrack))
          .catch(() => [] as Track[]),
      ),
    ),
  );

  const topArtists = useMemo(() => {
    const by = new Map<string, { id: string; name: string; cover: string | null; source: "youtube" | "soundcloud"; plays: number }>();
    for (const [id, c] of Object.entries(counts)) {
      const t = remote[id];
      if (!t?.artistId || (t.kind !== "youtube" && t.kind !== "soundcloud")) continue;
      const a = by.get(t.artistId);
      if (a) a.plays += c;
      else by.set(t.artistId, { id: t.artistId, name: t.artist.split(/\s*,\s*/)[0], cover: t.cover, source: t.kind, plays: c });
    }
    return [...by.values()].sort((a, b) => b.plays - a.plays).slice(0, 12);
  }, [counts, remote]);

  const chart = useQuery(online ? "home:chart" : null, () => sources.page(CHART));
  const topAlbums = useMemo(() => {
    const seen = new Set<string>();
    return (chart.data?.tracks ?? [])
      .filter((t) => t.albumId && t.album && !seen.has(t.albumId) && !!seen.add(t.albumId))
      .slice(0, 16)
      .map((t): Ref => ({ id: t.albumId!, source: t.source, type: "album", title: t.album!, sub: t.artist, cover: t.cover }));
  }, [chart.data]);

  const top = topArtists[0];
  const topPage = useQuery(online && top ? `page:${top.id}` : null, () => sources.page(top!.id));

  const rows = useMemo(() => {
    const skip = new Set(heard);
    const lists = radios.data ?? [];
    const picks = blend(lists.slice(1).length ? lists.slice(1) : lists, skip, 12);
    const because = blend(lists.slice(0, 1), skip, 14);
    const fromSearch = blend(searched.data ?? [], skip, 14);
    const byTop = blend([(topPage.data?.tracks ?? []).map(toTrack)], skip, 14, 99);
    return { picks, because, fromSearch, byTop };
  }, [radios.data, searched.data, topPage.data, heard]);

  useEffect(() => {
    preloadArtwork([
      ...rows.picks.map((t) => t.cover),
      ...topAlbums.map((a) => a.cover),
      ...rows.because.map((t) => t.cover),
      ...rows.fromSearch.map((t) => t.cover),
      ...rows.byTop.map((t) => t.cover),
      ...topArtists.map((a) => a.cover),
      ...POPULAR_ARTISTS.slice(0, 12).map((name) => knownArtist(name)?.cover),
    ]);
  }, [rows, topAlbums, topArtists]);

  const songCards = (list: Track[], play = (_: Track, i: number) => playTracks(list, i)) =>
    list.map((t, i) => (
      <MediaCard
        key={t.id}
        cover={t.cover}
        seed={t.album || t.title}
        title={t.title}
        sub={t.artist}
        explicit={t.explicit}
        active={curId === t.id}
        onOpen={() => play(t, i)}
        onPlay={() => play(t, i)}
        onHover={() => sources.hover(t)}
        menu={() => trackMenu(t)}
      />
    ));

  return (
    <div className="relative px-12 pb-16 pt-4">
      {online && <MyWave />}
      {(rows.picks.length > 0 || radios.loading) && (
        <section className="mb-12">
          <Heading accent="for you">Picked</Heading>
          <div className="grid grid-cols-3 gap-x-4 gap-y-1">
            {rows.picks.length
              ? rows.picks.map((t, i) => <TrackTile key={t.id} t={t} list={rows.picks} i={i} />)
              : Array.from({ length: 9 }, (_, k) => <div key={k} className="h-16 rounded-xl bg-white/[0.04]" />)}
          </div>
        </section>
      )}

      {mixes.length > 0 && (
        <Shelf title="Made for" accent="you">
          {mixes.map((m) => (
            <MediaCard
              key={m.id}
              cover={coverOf(m)}
              seed={m.title}
              title={m.title}
              sub={m.sub}
              onOpen={() => go({ page: "mix", id: m.id })}
              onHover={() => void tracksOfMix(m)}
              onPlay={async () => {
                const tracks = await tracksOfMix(m);
                if (tracks.length) playTracks(tracks, 0);
              }}
            />
          ))}
        </Shelf>
      )}

      {topAlbums.length > 0 && (
        <Shelf title="Top" accent="Albums">
          {topAlbums.map((r) => (
            <MediaCard
              key={r.id}
              cover={r.cover}
              seed={r.title}
              title={r.title}
              sub={r.sub}
              onOpen={() => openRef(r)}
              onPlay={() => playRef(r)}
              onHover={() => warmRef(r)}
              menu={() => refMenu(r)}
            />
          ))}
        </Shelf>
      )}

      {rows.because.length > 0 && seeds[0] && (
        <Shelf title="Because you played" accent={seeds[0].title}>
          {songCards(rows.because)}
        </Shelf>
      )}

      {rows.fromSearch.length > 0 && (
        <Shelf title="From your" accent="searches">
          {songCards(rows.fromSearch, playSong)}
        </Shelf>
      )}

      {rows.byTop.length > 0 && top && (
        <Shelf title="More by" accent={top.name}>
          {songCards(rows.byTop)}
        </Shelf>
      )}

      {online && (
        <Shelf title="Popular" accent="artists">
          {POPULAR_ARTISTS.map((name) => (
            <PopularArtist key={name} name={name} />
          ))}
        </Shelf>
      )}

      {recent.length > 0 && (
        <Shelf title="Jump back" accent="in">
          {recent.slice(0, 14).map((r) => (
            <MediaCard
              key={r.id}
              cover={r.source === "glint" ? playlistArt(r.cover) : r.cover}
              seed={r.title}
              title={r.title}
              sub={r.sub}
              round={r.type === "artist"}
              onOpen={() => openRef(r)}
              onPlay={() => void playRef(r)}
              onHover={() => warmRef(r)}
              menu={() => refMenu(r)}
            />
          ))}
        </Shelf>
      )}

      {topArtists.length > 2 && (
        <Shelf title="Your top" accent="artists">
          {topArtists.map((a) => {
            const ref = { id: a.id, source: a.source, type: "artist" as const, title: a.name, sub: "Artist", cover: a.cover };
            return (
              <MediaCard
                key={a.id}
                cover={a.cover}
                seed={a.name}
                title={a.name}
                sub={`${a.plays} plays`}
                round
                onOpen={() => go({ page: "item", id: a.id, ref })}
                onPlay={() => playRef(ref)}
                onHover={() => warmRef(ref)}
                menu={() => refMenu(ref)}
              />
            );
          })}
        </Shelf>
      )}

      {played.length > 1 && (
        <Shelf
          title="Recently"
          accent="played"
          action={
            <button onClick={() => go({ page: "recent" })} className="text-sm font-semibold text-white/60 hover:text-white">
              Show all
            </button>
          }
        >
          {played.slice(0, 16).map((t, i) => (
            <MediaCard
              key={t.id}
              cover={t.cover}
              seed={t.album || t.title}
              title={t.title}
              sub={t.artist}
              explicit={t.explicit}
              active={curId === t.id}
              onOpen={() => playTracks(played.slice(0, 50), i)}
              onPlay={() => playTracks(played.slice(0, 50), i)}
              menu={() => trackMenu(t)}
            />
          ))}
        </Shelf>
      )}
    </div>
  );
}
