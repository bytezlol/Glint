import { sources } from "../lib/sources";
import { openMenu, type MenuItem } from "./ContextMenu";
import { trackMenu } from "../lib/menus";
import { ArtistLinks } from "./ArtistLinks";
import { ChevronLeft, ChevronRight, MoreVertical, Pause, Play } from "lucide-react";
import { useRef, type ReactNode } from "react";
import clsx from "clsx";
import { Cover } from "./Cover";
import { EqBars } from "./TrackList";
import { useBlocked } from "../lib/blocked";
import { addToQueue, playSong, playTracks, toggle, usePlayer } from "../lib/player";
import { useSettings } from "../lib/settings";
import { fmtTime, type Track } from "../lib/types";

export function Heading({ children, accent, action }: { children: ReactNode; accent?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="text-[28px] font-bold leading-none tracking-[-0.035em]">
        {children}
        {accent && <span className="text-accent"> {accent}</span>}
      </h2>
      {action}
    </div>
  );
}

export function Shelf({ title, accent, action, children }: { title: ReactNode; accent?: ReactNode; action?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section className="group/shelf relative mb-10">
      <Heading accent={accent} action={action}>
        {title}
      </Heading>
      <div ref={ref} className="no-scrollbar -mx-2 flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2 pb-1">
        {children}
      </div>
      {[-1, 1].map((d) => (
        <button
          key={d}
          onClick={() => scroll(d)}
          aria-label={d < 0 ? "Scroll left" : "Scroll right"}
          className={clsx(
            "absolute top-[118px] grid size-9 place-items-center rounded-full on-art bg-black/85 text-white opacity-0 ring-1 ring-white/10 transition hover:bg-black group-hover/shelf:opacity-100",
            d < 0 ? "-left-3" : "-right-3",
          )}
        >
          {d < 0 ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
        </button>
      ))}
    </section>
  );
}

export function Explicit() {
  return (
    <span className="mr-1 inline-grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-white/25 text-[9px] font-bold leading-none text-black">E</span>
  );
}

export function CardPlayButton({
  title,
  onPlay,
  className,
  playing,
  active,
}: {
  title: string;
  onPlay(): void | Promise<void>;
  className: string;
  playing?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={`${playing ? "Pause" : "Play"} ${title}`}
      onClick={(e) => {
        e.stopPropagation();
        void onPlay()?.catch(() => usePlayer.setState({ error: `Couldn't play ${title}.` }));
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className={clsx(
        "focus-ring absolute grid size-11 cursor-pointer place-items-center rounded-full bg-white text-black shadow-xl shadow-black/50 transition hover:scale-105 motion-reduce:transition-none",
        !active &&
          "pointer-events-none translate-y-1 opacity-0 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:translate-y-0 focus-visible:opacity-100",
        className,
      )}
    >
      {playing ? <Pause className="size-4 fill-black" /> : <Play className="ml-0.5 size-4 fill-black" />}
    </button>
  );
}

export function MediaCard({
  cover,
  seed,
  title,
  sub,
  explicit,
  round,
  active,
  onOpen,
  onPlay,
  icon,
  onHover,
  menu,
}: {
  cover: string | null;
  seed: string;
  title: string;
  sub: string;
  explicit?: boolean;
  round?: boolean;
  active?: boolean;
  onOpen(): void;
  onPlay?(): void | Promise<void>;
  icon?: ReactNode;
  onHover?(): void;
  menu?(): MenuItem[];
}) {
  const playing = usePlayer((s) => s.playing);
  return (
    <div
      onClick={onOpen}
      onMouseEnter={onHover}
      onContextMenu={menu && ((e) => openMenu(e, menu()))}
      className="group w-[190px] shrink-0 cursor-pointer rounded-xl p-2 transition hover:bg-white/[0.05]"
    >
      <div className="relative">
        {icon ?? <Cover src={cover} seed={seed} className="aspect-square w-full" rounded={round ? "rounded-full" : "rounded-lg"} />}
        {onPlay && (
          <CardPlayButton
            title={title}
            onPlay={() => (active ? toggle() : onPlay())}
            className="bottom-2 right-2"
            active={active}
            playing={active && playing}
          />
        )}
      </div>
      <p className={clsx("mt-2.5 truncate text-[15px] font-semibold", round && "text-center")}>{title}</p>
      <p className={clsx("flex items-center truncate text-[13px] text-muted", round && "justify-center")}>
        {explicit && <Explicit />}
        <span className="truncate">{sub}</span>
      </p>
    </div>
  );
}

export function TrackTile({ t, list, i = 0 }: { t: Track; list?: Track[]; i?: number }) {
  const isCur = usePlayer((s) => s.current()?.id === t.id);
  const playing = usePlayer((s) => s.playing);
  const play = () => (list ? playTracks(list, i) : playSong(t));
  return (
    <div
      onDoubleClick={() => (useSettings.getState().doubleClick === "queue" ? addToQueue(t) : play())}
      onContextMenu={(e) => openMenu(e, trackMenu(t))}
      onMouseEnter={() => (t.kind === "youtube" || t.kind === "soundcloud") && sources.hover(t)}
      className={clsx("group flex h-16 min-w-0 items-center gap-3.5 rounded-xl px-2 transition", isCur ? "bg-white/[0.07]" : "hover:bg-white/[0.05]")}
    >
      <button onClick={() => (isCur ? toggle() : play())} className="relative shrink-0" aria-label={`Play ${t.title}`}>
        <Cover src={t.cover} seed={t.album || t.title} className="size-12" rounded="rounded-md" mark={false} />
        <span
          className={clsx(
            "absolute inset-0 grid place-items-center rounded-md bg-black/55 transition",
            isCur ? "opacity-100" : "opacity-0 group-hover:opacity-100",
          )}
        >
          {isCur && playing ? <EqBars /> : <Play className="size-4 fill-white" />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <p className={clsx("truncate text-[15px] font-medium", isCur && "text-accent")}>{t.title}</p>
        <p className="flex items-center truncate text-[13px] text-muted">
          {t.explicit && <Explicit />}
          <ArtistLinks t={t} />
        </p>
      </div>
      <span className="shrink-0 text-[13px] tabular-nums text-muted">{fmtTime(t.duration)}</span>
      <div className="relative shrink-0">
        <button
          onClick={(e) => openMenu(e, trackMenu(t))}
          aria-label="More"
          className="grid size-8 place-items-center rounded-md text-white/70 transition hover:bg-white/[0.08] hover:text-white"
        >
          <MoreVertical className="size-4" />
        </button>
      </div>
    </div>
  );
}
