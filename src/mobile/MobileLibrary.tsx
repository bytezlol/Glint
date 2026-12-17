import clsx from "clsx";
import { Heart, Play, Plus, Search as SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Cover } from "../components/Cover";
import { playlistArt } from "../lib/collectionArt";
import { openRef, type Ref } from "../lib/collections";
import { groupAlbums, useLibrary, useTrackIndex } from "../lib/library";
import { playTracks } from "../lib/player";
import { useSettings } from "../lib/settings";
import type { Track } from "../lib/types";

type Shelf = "playlists" | "albums" | "artists" | "downloaded";

const SHELVES: { id: Shelf; label: string }[] = [
  { id: "playlists", label: "Playlists" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
  { id: "downloaded", label: "Downloaded" },
];

interface Item {
  ref: Ref;
  cover: string | null;
  sub: string;
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

export function MobileLibrary() {
  const [shelf, setShelf] = useState<Shelf>("playlists");
  const go = useSettings((s) => s.go);
  const playlists = useLibrary((s) => s.playlists);
  const saved = useLibrary((s) => s.saved);
  const tracks = useLibrary((s) => s.tracks);
  const liked = useLibrary((s) => s.liked);
  const offline = useLibrary((s) => s.offline);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const byId = useTrackIndex();
  const likedTracks = useMemo(() => liked.map((id) => byId.get(id)).filter((t): t is Track => !!t), [liked, byId]);

  const items = useMemo(() => {
    const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((t): t is Track => !!t);
    const own: Item[] = playlists.map((p) => {
      const ts = pick(p.trackIds);
      return {
        ref: { id: p.id, source: "glint", type: "playlist", title: p.name, sub: "Your playlist", cover: null },
        cover: playlistArt(p.cover),
        sub: `Playlist · ${plural(ts.length, "song")}`,
      };
    });
    const kept = (type: Ref["type"]): Item[] =>
      saved.filter((s) => s.type === type).map((s) => ({ ref: s, cover: s.cover, sub: type === "artist" ? "Artist" : s.sub || "Album" }));
    const local: Item[] = groupAlbums(tracks).map((a) => ({
      ref: { id: a.id, source: "local", type: "album", title: a.title, sub: a.artist, cover: a.cover },
      cover: a.cover,
      sub: a.artist,
    }));
    const all = [...own, ...kept("playlist"), ...kept("album"), ...local, ...kept("artist")];
    return {
      playlists: [...own, ...kept("playlist")],
      albums: [...kept("album"), ...local],
      artists: kept("artist"),
      downloaded: all.filter((i) => offline.includes(i.ref.id)),
    } satisfies Record<Shelf, Item[]>;
  }, [playlists, saved, tracks, offline, byId]);

  const create = () => {
    const id = createPlaylist("");
    if (id) go({ page: "playlist", id });
  };

  const shown = items[shelf];
  return (
    <div className="h-full overflow-y-auto overscroll-contain px-5 pb-6">
      <header className="flex items-center justify-between pt-4">
        <h1 className="text-[32px] font-extrabold tracking-[-0.03em]">Library</h1>
        <div className="flex gap-2">
          <button onClick={() => go({ page: "search" })} aria-label="Search" className="grid size-10 place-items-center rounded-full bg-white/[0.08]">
            <SearchIcon className="size-5" />
          </button>
          <button onClick={create} aria-label="New playlist" className="grid size-10 place-items-center rounded-full bg-white/[0.08]">
            <Plus className="size-5" />
          </button>
        </div>
      </header>
      <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
        {SHELVES.map((s) => (
          <button
            key={s.id}
            onClick={() => setShelf(s.id)}
            className={clsx("h-9 shrink-0 rounded-full px-4 text-[14px] font-bold transition", shelf === s.id ? "bg-white text-black" : "bg-white/[0.08] text-white")}
          >
            {s.label}
          </button>
        ))}
      </div>
      {shelf === "playlists" && (
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-inset ring-white/[0.08]">
          <button onClick={() => go({ page: "liked" })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-accent text-black">
              <Heart className="size-6 fill-current" />
            </span>
            <span className="min-w-0">
              <span className="block text-[17px] font-bold">Liked songs</span>
              <span className="block text-[13px] text-white/55">{plural(likedTracks.length, "song")}</span>
            </span>
          </button>
          {likedTracks.length > 0 && (
            <button onClick={() => playTracks(likedTracks)} aria-label="Play liked songs" className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-black">
              <Play className="ml-0.5 size-5 fill-current" />
            </button>
          )}
        </div>
      )}
      {shown.length ? (
        <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5">
          {shown.map((i) => (
            <button key={`${i.ref.source}:${i.ref.id}`} onClick={() => openRef(i.ref)} className="min-w-0 text-left">
              <Cover src={i.cover} className="aspect-square w-full" rounded={i.ref.type === "artist" ? "rounded-full" : "rounded-2xl"} />
              <span className="mt-2 block truncate text-[15px] font-bold">{i.ref.title}</span>
              <span className="block truncate text-[12px] text-white/55">{i.sub}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-16 text-center text-[14px] text-white/45">
          {shelf === "downloaded" ? "Download a playlist or album to listen offline." : `Your saved ${shelf} show up here.`}
        </p>
      )}
    </div>
  );
}
