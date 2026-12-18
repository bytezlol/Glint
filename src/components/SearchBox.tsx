import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Film, Loader2, Mic2, Play, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { modKey } from "../platform/os";
import { Cover } from "./Cover";
import { Explicit } from "./Shelf";
import { useSettings } from "../lib/settings";
import { sources, sourcesAvailable, toTrack, useQuery, useSlowLoading, warmSearch } from "../lib/sources";
import { openRef, refOf } from "../lib/collections";
import { playSong, watchVideo } from "../lib/player";
import { canWatch, hasVideo } from "../lib/video";
import { rememberPick, useRememberSearch } from "../lib/searches";
import { isImportLink, openImport } from "./Import";

export function openSearch(q: string) {
  sessionStorage.setItem("glint-search", q);
  useSettings.getState().go({ page: "search" });
  window.dispatchEvent(new Event("glint-search"));
}

export function Snippet({ text, query, className }: { text: string; query: string; className?: string }) {
  const words = new Set(
    query
      .toLowerCase()
      .split(/[^\p{L}\p{N}']+/u)
      .filter((w) => w.length > 1),
  );

  const all = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const hits = (l: string) =>
    l
      .toLowerCase()
      .split(/[^\p{L}\p{N}']+/u)
      .filter((w) => words.has(w)).length;
  const best = all.reduce((b, l, i) => (hits(l) > hits(all[b]) ? i : b), 0);
  const lines = all.slice(best, best + 2);
  return (
    <span className={clsx("block italic", className)}>
      “
      {lines.map((line, i) => (
        <span key={i}>
          {i > 0 && " / "}
          {line.split(/(\s+)/).map((w, j) =>
            words.has(w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "")) ? (
              <b key={j} className="font-semibold not-italic text-white">
                {w}
              </b>
            ) : (
              w
            ),
          )}
        </span>
      ))}
      ”
    </span>
  );
}

export function SearchBox({ variant = "bar", autoFocus }: { variant?: "hero" | "bar"; autoFocus?: boolean }) {
  const source = "all" as const;
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);
  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    if (variant !== "bar") return;
    const onKey = (e: KeyboardEvent) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName);
      if ((e.key === "k" && modKey(e)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        field.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant]);

  useRememberSearch(query);
  const res = useQuery(query.length > 1 && sourcesAvailable() ? `search:${source}:${query}` : null, () => sources.search(query, source));
  const r = res.data;
  const videoSearch = /\b(video|mv)\b/i.test(query);
  const slow = useSlowLoading(res.loading);

  type Row = { key: string; run(): void };
  const rows: Row[] = useMemo(() => {
    if (!r) return [];
    const tracks = r.tracks.map(toTrack);
    const lyricIds = new Set((r.lyrics ?? []).map((m) => m.track.id));
    return [
      ...(r.lyrics ?? []).slice(0, 2).map((m) => ({
        key: `l:${m.track.id}`,
        run: () => {
          const t = toTrack(m.track);
          rememberPick(t);
          playSong(t);
        },
      })),
      ...tracks
        .filter((t) => !lyricIds.has(t.id))
        .slice(0, 5)
        .map((t) => ({
          key: `t:${t.id}`,
          run: () => {
            rememberPick(t);
            if (videoSearch && canWatch(t) && hasVideo(t)) void watchVideo(t);
            else playSong(t);
          },
        })),
      ...r.artists.slice(0, 3).map((a) => ({ key: `a:${a.id}`, run: () => openRef(refOf(a)) })),
      ...r.albums.slice(0, 2).map((a) => ({ key: `b:${a.id}`, run: () => openRef(refOf(a)) })),
    ];
  }, [r, videoSearch]);
  useEffect(() => setSel(0), [r]);

  const submit = () => {
    setOpen(false);
    if (rows[sel] && sel > 0) rows[sel].run();
    else if (input.trim()) openSearch(input.trim());
  };
  const runRow = (key: string) => {
    rows.find((x) => x.key === key)?.run();
    setOpen(false);
  };
  const show = open && input.trim().length > 1;
  const hero = variant === "hero";
  const lyricIds = new Set((r?.lyrics ?? []).map((m) => m.track.id));

  return (
    <div ref={box} className={clsx("no-drag relative", hero ? "w-full max-w-xl" : "w-52")}>
      <label
        className={clsx(
          "flex items-center gap-3 ring-1 ring-inset transition",
          hero
            ? "h-12 rounded-2xl bg-black/45 px-4 ring-white/15 focus-within:bg-black/60 focus-within:ring-white/35"
            : "h-8 rounded-lg bg-white/[0.06] px-2.5 ring-white/10 focus-within:bg-white/[0.09] focus-within:ring-white/25",
        )}
      >
        {slow && show ? (
          <Loader2 className={clsx("shrink-0 animate-spin text-white/50", hero ? "size-5" : "size-4")} />
        ) : (
          <Search className={clsx("shrink-0 text-white/50", hero ? "size-5" : "size-4")} />
        )}
        <input
          ref={field}
          autoFocus={autoFocus}
          value={input}
          onFocus={() => (setOpen(true), warmSearch())}
          onChange={(e) => {
            if (isImportLink(e.target.value)) {
              openImport(e.target.value);
              setInput("");
              setOpen(false);
              return;
            }
            setInput(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            else if (e.key === "Escape") (setOpen(false), field.current?.blur());
            else if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(s + 1, rows.length - 1)));
            else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)));
          }}
          placeholder={hero ? "Search songs, artists, or type a line of lyrics you heard" : "Search..."}
          className={clsx("w-full bg-transparent outline-none placeholder:text-white/40", hero ? "text-[15px]" : "text-sm")}
        />
        {input && (
          <button onClick={() => (setInput(""), field.current?.focus())} aria-label="Clear" className="text-white/40 hover:text-white">
            <X className="size-4" />
          </button>
        )}
      </label>

      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ opacity: 0, y: -5, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -3, scale: 0.985, transition: { duration: 0.1 } }}
            transition={{ duration: 0.19, ease: [0.2, 0.78, 0.28, 1] }}
            className={clsx(
              "absolute z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-white/10 bg-surface/95 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl",
              hero ? "inset-x-0 origin-top" : "right-0 w-[440px] origin-top-right",
            )}
          >
            {!sourcesAvailable() && <p className="p-3 text-sm text-muted">Search needs the Glint desktop app.</p>}
            {res.error && <p className="p-3 text-sm text-muted">Search failed: {res.error}</p>}
            {!r && !res.error && sourcesAvailable() && (
              <p className="flex items-center gap-2 p-3 text-sm text-muted">
                <Loader2 className="size-4 animate-spin" /> Searching YouTube Music, SoundCloud and lyrics…
              </p>
            )}

            {r?.lyrics?.slice(0, 2).map((m, i) => (
              <button
                key={m.track.id}
                onClick={() => runRow(`l:${m.track.id}`)}
                className={clsx(
                  "group flex w-full items-center gap-3 rounded-xl p-2 text-left",
                  rowKey(rows, sel) === `l:${m.track.id}` ? "bg-white/[0.08]" : "hover:bg-white/[0.05]",
                )}
              >
                <div className="relative">
                  <Cover src={m.cover} seed={m.title} className="size-14" rounded="rounded-lg" mark={false} />
                  <span className="absolute inset-0 grid place-items-center rounded-lg bg-black/50 opacity-0 transition group-hover:opacity-100">
                    <Play className="size-5 fill-white" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  {i === 0 && (
                    <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-accent">
                      <Mic2 className="size-3" /> Found by lyrics
                    </p>
                  )}
                  <p className="truncate text-[15px] font-semibold">{m.title}</p>
                  <p className="truncate text-xs text-muted">{m.artist}</p>
                  {m.snippet && <Snippet text={m.snippet} query={query} className="mt-1 line-clamp-1 text-xs text-white/50" />}
                </div>
              </button>
            ))}

            {r && r.tracks.filter((t) => !lyricIds.has(t.id)).length > 0 && <Label>Songs</Label>}
            {r?.tracks
              .filter((t) => !lyricIds.has(t.id))
              .slice(0, 5)
              .map((t) => (
                <button
                  key={t.id}
                  onClick={() => runRow(`t:${t.id}`)}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left",
                    rowKey(rows, sel) === `t:${t.id}` ? "bg-white/[0.08]" : "hover:bg-white/[0.05]",
                  )}
                >
                  <Cover src={t.cover} seed={t.title} className="size-10" rounded="rounded-md" mark={false} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.title}</p>
                    <p className="flex items-center truncate text-xs text-muted">
                      {videoSearch && t.musicVideo && <span className="mr-2 inline-flex items-center gap-1 font-bold text-accent"><Film className="size-3.5" /> Video</span>}
                      {t.explicit && <Explicit />}
                      <span className="truncate">{t.artist}</span>
                    </p>
                  </div>
                </button>
              ))}

            {r && (r.artists.length > 0 || r.albums.length > 0) && <Label>Artists & albums</Label>}
            {r?.artists.slice(0, 3).map((a) => (
              <button
                key={a.id}
                onClick={() => runRow(`a:${a.id}`)}
                className={clsx(
                  "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left",
                  rowKey(rows, sel) === `a:${a.id}` ? "bg-white/[0.08]" : "hover:bg-white/[0.05]",
                )}
              >
                <Cover src={a.cover} seed={a.title} className="size-10" rounded="rounded-full" mark={false} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.title}</p>
                  <p className="text-xs text-muted">Artist</p>
                </div>
              </button>
            ))}
            {r?.albums.slice(0, 2).map((a) => (
              <button
                key={a.id}
                onClick={() => runRow(`b:${a.id}`)}
                className={clsx(
                  "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left",
                  rowKey(rows, sel) === `b:${a.id}` ? "bg-white/[0.08]" : "hover:bg-white/[0.05]",
                )}
              >
                <Cover src={a.cover} seed={a.title} className="size-10" rounded="rounded-md" mark={false} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.title}</p>
                  <p className="truncate text-xs text-muted">{a.sub}</p>
                </div>
              </button>
            ))}

            {r && (
              <button
                onClick={() => (setOpen(false), openSearch(input.trim()))}
                className="mt-1 flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-white/70 hover:bg-white/[0.05] hover:text-white"
              >
                See all results for “{input.trim()}” <ArrowRight className="size-4" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const rowKey = (rows: { key: string }[], sel: number) => rows[sel]?.key;

function Label({ children }: { children: React.ReactNode }) {
  return <p className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white/35">{children}</p>;
}
