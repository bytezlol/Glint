import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import { Heart, ListPlus, Music2 } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";
import { Cover } from "./Cover";
import { useLibrary, usePlaylistNote, type PlaylistNote } from "../lib/library";
import { useLimitNote } from "../lib/limits";
import type { Track } from "../lib/types";

interface LikeNote {
  key: number;
  track: Track;
  added: boolean;
}

const useNote = create<{ note: LikeNote | null }>(() => ({ note: null }));
let timer = 0;

export function notifyLike(track: Track, added: boolean) {
  clearTimeout(timer);
  useNote.setState({ note: { key: Date.now(), track, added } });
  hide(4500);
}
function hide(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(() => useNote.setState({ note: null }), ms);
}

useLibrary.subscribe((s, prev) => {
  if (s.liked === prev.liked) return;
  const added = s.liked.find((id) => !prev.liked.includes(id));
  const removed = prev.liked.find((id) => !s.liked.includes(id));
  const id = added ?? removed;
  const t = id ? (s.remote[id] ?? s.tracks.find((x) => x.id === id)) : undefined;
  if (t) notifyLike(t, !!added);
});

function Splash() {
  const bits = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
  return (
    <span className="pointer-events-none absolute inset-0">
      <motion.span
        className="absolute inset-0 rounded-full ring-2 ring-white/70"
        initial={{ scale: 0.4, opacity: 0.9 }}
        animate={{ scale: 2.2, opacity: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      />
      {bits.map((a, i) => (
        <motion.span
          key={i}
          className="absolute left-1/2 top-1/2 -ml-[3px] -mt-[3px] size-1.5 rounded-full bg-white"
          initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
          animate={{ x: Math.cos(a) * (i % 2 ? 26 : 20), y: Math.sin(a) * (i % 2 ? 26 : 20), scale: 0, opacity: 0 }}
          transition={{ duration: 0.55, ease: "easeOut", delay: 0.05 }}
        />
      ))}
    </span>
  );
}

export function TrackToasts() {
  const liked = useNote((s) => s.note);
  const playlist = usePlaylistNote((s) => s.note);
  const limit = useLimitNote((s) => s.note);
  const toggleLike = useLibrary((s) => s.toggleLike);
  useEffect(() => () => clearTimeout(timer), []);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-28 z-50 flex flex-col items-center gap-2 px-4">
      <div role="status" className="max-w-full">
        <TrackToast note={playlist} />
      </div>
      <TrackToast note={liked} undo={toggleLike} />
      <AnimatePresence>
        {limit && (
          <motion.p
            key={limit.key}
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ type: "spring", bounce: 0.3, duration: 0.45 }}
            className="max-w-md rounded-2xl border border-white/10 bg-popover/90 px-4 py-2.5 text-sm font-semibold shadow-2xl shadow-black/60 backdrop-blur-xl"
          >
            {limit.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function TrackToast({ note, undo }: { note: LikeNote | PlaylistNote | null; undo?(track: Track): void }) {
  const playlist = note && "playlist" in note ? note.playlist : null;
  const added = note && ("playlist" in note || note.added);
  return (
    <AnimatePresence mode={undo ? "popLayout" : "sync"}>
      {note && (
        <motion.div
          key={note.key}
          initial={{ opacity: 0, y: 16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.97, transition: undo ? undefined : { duration: 0.15 } }}
          transition={{ type: "spring", bounce: 0.3, duration: 0.45 }}
          onMouseEnter={undo ? () => clearTimeout(timer) : undefined}
          onMouseLeave={undo ? () => hide(2000) : undefined}
          className={clsx(
            "flex max-w-md items-center gap-3 rounded-2xl border border-white/10 bg-popover/90 py-2 pl-2 pr-4 shadow-2xl shadow-black/60 backdrop-blur-xl",
            undo && "pointer-events-auto",
          )}
        >
          <span className="relative grid size-10 shrink-0 place-items-center rounded-lg text-muted">
            <Music2 className="size-4" aria-hidden="true" />
            <Cover src={note.track.cover} className="absolute inset-0 size-full" rounded="rounded-lg" mark={false} />
            <motion.span
              className="absolute -bottom-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-white text-black shadow-lg"
              initial={added ? { scale: 0 } : false}
              animate={{ scale: [0, 1.35, 1] }}
              transition={{ duration: 0.45, times: [0, 0.6, 1] }}
            >
              {playlist !== null ? <ListPlus className="size-3.5" /> : <Heart className={added ? "size-3.5 fill-black" : "size-3.5"} />}
              {added && <Splash />}
            </motion.span>
          </span>
          <p className="min-w-0 text-sm font-semibold wrap-anywhere">
            {playlist !== null ? `Added ${note.track.title} to your ${playlist} playlist` : added ? "Added to Liked songs." : "Removed from Liked songs."}
          </p>
          {undo && (
            <button onClick={() => undo(note.track)} className="ml-2 text-sm font-semibold text-white/60 transition hover:text-white">
              Undo
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
