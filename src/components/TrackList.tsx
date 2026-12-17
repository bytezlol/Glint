import { useSettings } from "../lib/settings";
import { openMenu } from "./ContextMenu";
import { trackMenu } from "../lib/menus";
import { ArtistLinks } from "./ArtistLinks";
import { MoreHorizontal, MoreVertical, Pause, Play } from "lucide-react";
import clsx from "clsx";
import { Cover } from "./Cover";
import { addToQueue, playTracks, toggle, usePlayer } from "../lib/player";
import { likedSet, useLibrary } from "../lib/library";
import { fmtTime, type Track } from "../lib/types";
import { isStreamed, sources } from "../lib/sources";
import { SaveButton } from "./SaveSheet";
import { useBlocked } from "../lib/blocked";
import { useEffect, useMemo, useRef, useState } from "react";
import { preloadArtwork } from "../lib/artwork";
import { phone } from "../platform/os";

export function TrackList({
  tracks,
  showCover = false,
  showAlbum = false,
  compact = false,
  playlistId,
  onMove,
}: {
  tracks: Track[];
  showCover?: boolean;
  showAlbum?: boolean;
  compact?: boolean;
  playlistId?: string;
  onMove?(id: string, before: string | null): void;
}) {
  const blocked = useBlocked((s) => s.ids);
  const ids = useMemo(() => new Set(tracks.map((t) => t.id)), [tracks]);
  const here = usePlayer((s) => s.queue.length > 0 && s.queue.slice(0, 20).every((q) => ids.has(q.id)));
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const hold = useRef(0);
  const dragged = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const hasCovers = showCover || (phone && !compact);
  const rowHeight = phone || showCover ? 64 : compact ? 44 : 56;

  useEffect(() => {
    if (!hasCovers || !list.current || tracks.length < 24 || typeof IntersectionObserver === "undefined") return;
    const rows = list.current.children;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const index = Number(entry.target.getAttribute("data-row"));
        preloadArtwork(tracks.slice(index + 12, index + 36).map((t) => t.cover), true);
      }
    });
    for (let i = 0; i + 12 < rows.length; i += 12) observer.observe(rows[i]);
    return () => observer.disconnect();
  }, [tracks, hasCovers]);

  const target = (y: number) => {
    const row = document.elementFromPoint(window.innerWidth / 2, y)?.closest<HTMLElement>("[data-row]");
    if (!row) return null;
    const box = row.getBoundingClientRect();
    return Number(row.dataset.row) + (y > box.top + box.height / 2 ? 1 : 0);
  };

  const start = (e: React.PointerEvent, id: string) => {
    if (!onMove || e.button !== 0 || (e.target as HTMLElement).closest("button, a")) return;
    const el = e.currentTarget as HTMLElement;
    const pointer = e.pointerId;
    hold.current = window.setTimeout(() => {
      el.setPointerCapture(pointer);
      setDrag({ id, over: tracks.findIndex((t) => t.id === id) });
    }, 220);
  };

  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const over = target(e.clientY);
    if (over !== null && over !== drag.over) setDrag({ ...drag, over });
  };

  const end = () => {
    clearTimeout(hold.current);
    if (!drag || !onMove) return;
    dragged.current = true;
    setTimeout(() => (dragged.current = false), 0);
    const from = tracks.findIndex((t) => t.id === drag.id);
    if (drag.over !== from && drag.over !== from + 1) onMove(drag.id, tracks[drag.over]?.id ?? null);
    setDrag(null);
  };

  return (
    <div ref={list} className={clsx("flex flex-col", showCover && !phone && "rounded-2xl bg-white/[0.04] p-1.5", drag && "cursor-grabbing select-none")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onClickCapture={(e) => dragged.current && e.stopPropagation()}>
      {tracks.map((t, i) => (
        <div
          key={t.id}
          data-row={i}
          style={tracks.length > 40 ? { contentVisibility: "auto", containIntrinsicBlockSize: `auto ${rowHeight}px` } : undefined}
          onPointerDown={(e) => !phone && start(e, t.id)}
          className={clsx(
            "relative",
            drag?.id === t.id && "opacity-40",
            drag && drag.over === i && "before:absolute before:inset-x-2 before:-top-px before:z-10 before:h-0.5 before:rounded-full before:bg-accent",
            drag &&
              drag.over === tracks.length &&
              i === tracks.length - 1 &&
              "after:absolute after:inset-x-2 after:-bottom-px after:z-10 after:h-0.5 after:rounded-full after:bg-accent",
          )}
        >
          <Row t={t} i={i} tracks={tracks} showCover={showCover} showAlbum={showAlbum} compact={compact} playlistId={playlistId} removed={blocked.has(t.id)} here={here} />
        </div>
      ))}
    </div>
  );
}

function Row({
  t,
  i,
  tracks,
  showCover,
  showAlbum,
  compact,
  playlistId,
  removed,
  here,
}: {
  t: Track;
  i: number;
  tracks: Track[];
  showCover: boolean;
  showAlbum: boolean;
  compact: boolean;
  playlistId?: string;
  removed: boolean;
  here: boolean;
}) {
  const isCur = usePlayer((s) => s.current()?.id === t.id) && here;
  const playing = usePlayer((s) => s.playing && s.current()?.id === t.id) && here;
  const liked = useLibrary((s) => likedSet(s.liked).has(t.id));
  const play = () => !removed && (isCur ? toggle() : playTracks(tracks, i));

  if (phone)
    return (
      <div
        onClick={(e) => !(e.target as HTMLElement).closest("button, a, [role=link]") && play()}
        className={clsx("flex h-16 items-center gap-3 rounded-xl px-1 active:bg-white/[0.06]", removed && "opacity-40 grayscale")}
      >
        {showCover || !compact ? (
          <span className="relative size-12 shrink-0">
            <Cover src={t.cover} seed={t.album || t.title} className="size-12" rounded="rounded-lg" mark={false} />
            {isCur && <span className="absolute inset-0 grid place-items-center rounded-lg bg-black/50">{playing ? <EqBars /> : <Play className="size-4 fill-white text-white" />}</span>}
          </span>
        ) : (
          <span className={clsx("w-6 shrink-0 text-center text-[13px] tabular-nums", isCur ? "text-accent" : "text-white/45")}>{isCur && playing ? <EqBars className="mx-auto" /> : i + 1}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className={clsx("truncate text-[15px] font-medium", isCur && "text-accent")}>{t.title}</p>
          <p className="flex min-w-0 items-center gap-1.5 truncate text-[13px] text-white/55">
            {t.explicit && <span className="grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-white/20 text-[9px] font-bold text-white/80">E</span>}
            <span className="truncate">{t.artist}</span>
          </p>
        </div>
        {liked && <SaveButton track={t} className="size-8 shrink-0" />}
        <button onClick={(e) => openMenu(e, trackMenu(t, { playlistId }))} aria-label="More" className="grid size-10 shrink-0 place-items-center text-white/60">
          <MoreVertical className="size-5" />
        </button>
      </div>
    );

  if (showCover)
    return (
      <div
        onClick={(e) => !(e.target as HTMLElement).closest("button, a, [role=link]") && play()}
        onDoubleClick={() => !removed && useSettings.getState().doubleClick === "queue" && addToQueue(t)}
        onContextMenu={(e) => openMenu(e, trackMenu(t, { playlistId }))}
        onMouseEnter={() => isStreamed(t) && sources.hover(t)}
        className={clsx("group flex h-16 cursor-pointer items-center gap-3 rounded-xl px-1.5 transition", isCur ? "bg-white/[0.07]" : "hover:bg-white/[0.05]", removed && "opacity-40 grayscale")}
        title={removed ? "This song isn't available anymore" : undefined}
      >
        <button onClick={play} disabled={removed} className="focus-ring relative size-12 shrink-0 rounded-lg" aria-label={`${playing ? "Pause" : "Play"} ${t.title}`}>
          <Cover src={t.cover} seed={t.album || t.title} className="size-12" rounded="rounded-lg" mark={false} />
          <span className={clsx("absolute inset-0 grid place-items-center rounded-lg bg-black/55 transition", playing ? "opacity-100 group-hover:opacity-100" : "opacity-0 group-hover:opacity-100")}>
            {playing ? (
              <>
                <EqBars className="group-hover:hidden" />
                <Pause className="hidden size-4 fill-white text-white group-hover:block" />
              </>
            ) : (
              <Play className="size-4 fill-white text-white" />
            )}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className={clsx("truncate text-[15px] font-medium", isCur && "text-accent")}>{t.title}</p>
          <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
            {t.explicit && <span className="grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-white/20 text-[9px] font-bold text-white/80">E</span>}
            <ArtistLinks t={t} />
          </p>
        </div>
        {showAlbum && <p className="hidden w-1/4 truncate text-xs text-muted lg:block">{t.album}</p>}
        <SaveButton track={t} className={clsx("size-7", !liked && "opacity-0 group-hover:opacity-100")} />
        <span className="w-12 text-right text-xs tabular-nums text-muted">{fmtTime(t.duration)}</span>
        <button
          onClick={(e) => openMenu(e, trackMenu(t, { playlistId }))}
          aria-label="More"
          className="grid size-8 place-items-center rounded-md text-white/60 transition hover:bg-white/[0.07] hover:text-white"
        >
          <MoreVertical className="size-4" />
        </button>
      </div>
    );

  return (
    <div
      onClick={(e) => !(e.target as HTMLElement).closest("button, a, [role=link]") && play()}
        onDoubleClick={() => !removed && useSettings.getState().doubleClick === "queue" && addToQueue(t)}
      onContextMenu={(e) => openMenu(e, trackMenu(t, { playlistId }))}
      onMouseEnter={() => isStreamed(t) && sources.hover(t)}
      className={clsx(
        "group grid cursor-pointer items-center gap-3 rounded-xl px-2 transition",
        compact ? "h-11" : "h-14",
        isCur ? "bg-white/[0.07]" : "hover:bg-white/[0.04]",
        removed && "opacity-40 grayscale",
      )}
      title={removed ? "This song isn't available anymore" : undefined}
      style={{ gridTemplateColumns: `28px minmax(0,1fr) ${showAlbum ? "minmax(0,0.8fr)" : ""} 28px 48px 28px` }}
    >
      <button
        onClick={() => !removed && (isCur ? toggle() : playTracks(tracks, i))}
        disabled={removed}
        className="focus-ring grid size-7 cursor-pointer disabled:cursor-default place-items-center rounded text-xs tabular-nums text-faint"
        aria-label={`${isCur && playing ? "Pause" : "Play"} ${t.title}`}
      >
        <TrackNumber number={i + 1} active={isCur} playing={playing} />
      </button>
      <div className="flex min-w-0 items-center gap-3">
        {showCover && <Cover src={t.cover} seed={t.album} className="size-9 shrink-0" rounded="rounded-lg" mark={false} />}
        <div className="min-w-0">
          <p className={clsx("truncate text-sm font-medium", isCur && "text-accent")}>{t.title}</p>
          {!compact && (
            <p className="truncate text-xs text-muted">
              <ArtistLinks t={t} />
            </p>
          )}
        </div>
      </div>
      {showAlbum && <p className="truncate text-xs text-muted">{t.album}</p>}
      <SaveButton track={t} className={clsx("size-7", !liked && "opacity-0 group-hover:opacity-100")} />
      <span className="text-right text-xs tabular-nums text-muted">{fmtTime(t.duration)}</span>
      <div className="relative">
        <button
          onClick={(e) => openMenu(e, trackMenu(t, { playlistId }))}
          aria-label="More"
          className="grid size-7 place-items-center rounded-md text-faint opacity-0 transition hover:bg-white/[0.07] hover:text-white group-hover:opacity-100"
        >
          <MoreHorizontal className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function EqBars({ className }: { className?: string }) {
  return (
    <span className={clsx("flex h-3 items-end gap-[2px]", className)}>
      {[0.55, 1, 0.7].map((h, i) => (
        <span key={i} className="w-[3px] rounded-sm bg-white" style={{ height: `${h * 100}%` }} />
      ))}
    </span>
  );
}

export function TrackNumber({ number, active, playing }: { number: number; active: boolean; playing: boolean }) {
  const idle = "group-hover:hidden group-focus-within:hidden";
  const hovered = "hidden group-hover:block group-focus-within:block";
  return (
    <>
      {!active && <span className={idle}>{number}</span>}
      {active && playing ? (
        <>
          <EqBars className={idle} />
          <Pause className={clsx("size-3.5 fill-white text-white", hovered)} />
        </>
      ) : (
        <Play className={clsx("size-3.5 fill-white text-white", !active && hovered)} />
      )}
    </>
  );
}

export function TrackPlayCover({ t, className, playing }: { t: Track; className: string; playing?: boolean }) {
  return (
    <span className={clsx("relative shrink-0", className)}>
      <Cover src={t.cover} seed={t.album || t.title} className="size-full" rounded="rounded-md" mark={false} />
      <span
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center rounded-md bg-black/55 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {playing ? <Pause className="size-4 fill-white" /> : <Play className="size-4 fill-white" />}
      </span>
    </span>
  );
}
