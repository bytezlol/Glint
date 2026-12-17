import { AnimatePresence, motion } from "framer-motion";
import { Check, CirclePlus, Heart, Plus, Search } from "lucide-react";
import { playlistArt } from "../lib/collectionArt";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { create } from "zustand";
import { Cover } from "./Cover";
import { useLibrary } from "../lib/library";
import type { Playlist, Track } from "../lib/types";

const useSheet = create<{ track: Track | null; at: { x: number; y: number } }>(() => ({ track: null, at: { x: 0, y: 0 } }));

export function openSaveSheet(e: React.MouseEvent, track: Track) {
  const r = e.currentTarget.getBoundingClientRect();
  useSheet.setState({ track, at: { x: r.left + r.width / 2, y: r.top } });
}

export const openSaveSheetAt = (track: Track, at: { x: number; y: number }) => useSheet.setState({ track, at });

export function likeOrSave(e: React.MouseEvent, track: Track) {
  const lib = useLibrary.getState();
  if (lib.liked.includes(track.id)) openSaveSheet(e, track);
  else lib.toggleLike(track);
}

export function SaveButton({ track, className, size = "size-4" }: { track: Track; className?: string; size?: string }) {
  const liked = useLibrary((s) => s.liked.includes(track.id));
  return (
    <button
      onClick={(e) => likeOrSave(e, track)}
      aria-label={liked ? "Add to playlist" : "Add to Liked songs"}
      title={liked ? "Add to playlist" : "Add to Liked songs"}
      className={clsx(
        "grid shrink-0 place-items-center rounded-full transition hover:scale-105",
        liked ? "text-accent" : "text-faint hover:text-white",
        className,
      )}
    >
      {liked ? (
        <span className={clsx("grid place-items-center rounded-full bg-accent text-black", size)}>
          <Check className="size-[70%]" strokeWidth={3.5} />
        </span>
      ) : (
        <CirclePlus className={size} />
      )}
    </button>
  );
}

const close = () => useSheet.setState({ track: null });

function Tick({ on }: { on: boolean }) {
  return (
    <span
      className={clsx(
        "grid size-[22px] shrink-0 place-items-center rounded-full transition",
        on ? "bg-accent text-black" : "ring-[1.5px] ring-inset ring-white/40",
      )}
    >
      {on && <Check className="size-3.5" strokeWidth={3.5} />}
    </span>
  );
}

function Row({ cover, title, sub, on, onClick }: { cover: React.ReactNode; title: string; sub: string; on: boolean; onClick(): void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.06]">
      {cover}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{title}</span>
        <span className="block truncate text-[13px] text-white/50">{sub}</span>
      </span>
      <Tick on={on} />
    </button>
  );
}

const songs = (n: number) => `${n} ${n === 1 ? "song" : "songs"}`;

function Sheet({ track, at }: { track: Track; at: { x: number; y: number } }) {
  const { liked, playlists } = useLibrary();
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  const [query, setQuery] = useState("");
  const [like, setLike] = useState(true);
  const [picked, setPicked] = useState(() => new Set(playlists.filter((p) => p.trackIds.includes(track.id)).map((p) => p.id)));

  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    const left = Math.min(Math.max(12, at.x - r.width / 2), window.innerWidth - r.width - 12);
    const top = at.y - r.height - 10 > 12 ? at.y - r.height - 10 : Math.min(at.y + 34, window.innerHeight - r.height - 12);
    setPos({ left, top });
  }, [at]);

  const was = useMemo(() => new Set(playlists.filter((p) => p.trackIds.includes(track.id)).map((p) => p.id)), [playlists, track.id]);
  const changed = like !== liked.includes(track.id) || picked.size !== was.size || [...picked].some((id) => !was.has(id));
  const q = query.trim().toLowerCase();
  const list = [...playlists].reverse().filter((p) => !q || p.name.toLowerCase().includes(q));
  const saved = list.filter((p) => was.has(p.id));
  const others = list.filter((p) => !was.has(p.id));

  const flip = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const done = () => {
    const lib = useLibrary.getState();
    if (like !== lib.liked.includes(track.id)) lib.toggleLike(track);
    for (const p of playlists) {
      if (picked.has(p.id) && !was.has(p.id)) lib.addToPlaylist(p.id, [track]);
      if (!picked.has(p.id) && was.has(p.id)) lib.removeFromPlaylist(p.id, track.id);
    }
    close();
  };
  const create = () => {
    const lib = useLibrary.getState();
    lib.createPlaylist(query.trim(), [track]);
    close();
  };

  const playlistRow = (p: Playlist) => (
    <Row
      key={p.id}
      title={p.name}
      sub={songs(p.trackIds.length)}
      on={picked.has(p.id)}
      onClick={() => flip(p.id)}
      cover={<Cover src={playlistArt(p.cover)} className="size-12 shrink-0" rounded="rounded-md" />}
    />
  );

  return (
    <>
      <div className="fixed inset-0 z-[84]" onMouseDown={close} />
      <motion.div
        ref={box}
        initial={{ opacity: 0, scale: 0.96, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.12 } }}
        transition={{ type: "spring", bounce: 0.2, duration: 0.35 }}
        style={pos}
        className="fixed z-[85] flex max-h-[min(520px,80vh)] w-80 flex-col rounded-xl border border-white/10 bg-popover shadow-2xl shadow-black/70"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="px-4 pt-4">
          <p className="text-[13px] font-bold text-white/70">Add to playlist</p>
          <label className="mt-3 flex h-9 items-center gap-2.5 rounded-md bg-white/[0.08] px-2.5 focus-within:ring-1 focus-within:ring-white/30">
            <Search className="size-4 text-white/60" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a playlist"
              className="w-full bg-transparent text-sm outline-none placeholder:text-white/45"
            />
          </label>
          <button
            onClick={create}
            className="mt-2 flex h-11 w-full items-center gap-3 rounded-lg px-2 text-[15px] font-semibold transition hover:bg-white/[0.06]"
          >
            <Plus className="size-5" /> New playlist
          </button>
          <div className="mt-1 h-px bg-white/[0.08]" />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <p className="px-2 pb-1.5 pt-3 text-[13px] font-bold text-white/60">Saved in</p>
          <Row
            title="Liked songs"
            sub={songs(liked.length + (like === liked.includes(track.id) ? 0 : like ? 1 : -1))}
            on={like}
            onClick={() => setLike((v) => !v)}
            cover={
              <span className="grid size-12 shrink-0 place-items-center rounded-md on-art bg-gradient-to-br from-[#3a12ff] via-[#7a6cf0] to-[#b9f2dd] text-white">
                <Heart className="size-5 fill-white" strokeWidth={1.5} strokeLinejoin="round" />
              </span>
            }
          />
          {saved.map(playlistRow)}
          {others.length > 0 && <p className="px-2 pb-1.5 pt-3 text-[13px] font-bold text-white/60">Recently updated</p>}
          {others.map(playlistRow)}
          {!list.length && q && <p className="px-2 py-4 text-sm text-white/45">No playlists match “{query}”.</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-4 py-3">
          <button onClick={close} className="h-9 rounded-full px-4 text-sm font-bold text-white/70 transition hover:scale-[1.03] hover:text-white">
            Cancel
          </button>
          {changed && (
            <button onClick={done} className="h-9 rounded-full bg-white px-5 text-sm font-bold text-black transition hover:scale-[1.03]">
              Done
            </button>
          )}
        </div>
      </motion.div>
    </>
  );
}

export function SaveSheet() {
  const { track, at } = useSheet();
  return createPortal(<AnimatePresence>{track && <Sheet key={track.id} track={track} at={at} />}</AnimatePresence>, document.body);
}
