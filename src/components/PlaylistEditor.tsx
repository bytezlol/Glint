import { AnimatePresence, motion } from "framer-motion";
import { AlignCenter, AlignLeft, ImagePlus, Trash2, User, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import clsx from "clsx";
import { create } from "zustand";
import { Cover } from "./Cover";
import { playlistArt } from "../lib/collectionArt";
import { useLibrary } from "../lib/library";
import { pickImage } from "../lib/images";
import { fontFamily, PLAYLIST_FONTS, type Playlist } from "../lib/types";
import { media } from "../lib/media";

export const useEditor = create<{ id: string | null }>(() => ({ id: null }));
export const editPlaylist = (id: string) => useEditor.setState({ id });

const COLORS = ["#7c5cff", "#e5484d", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#ec4899", "#a1a1aa", "#0f0f12"];
type Draft = Omit<Playlist, "id" | "trackIds" | "createdAt">;

export const titleSizeClass = (s?: Playlist["titleSize"]) => (s === "m" ? "text-[44px]" : s === "xl" ? "text-[76px]" : "text-[60px]");

export function PlaylistEditor() {
  const id = useEditor((s) => s.id);
  const playlist = useLibrary((s) => s.playlists.find((p) => p.id === id));
  const update = useLibrary((s) => s.updatePlaylist);

  const [d, setD] = useState<Draft | null>(null);
  const close = () => useEditor.setState({ id: null });

  useEffect(() => {
    if (playlist) {
      const { id: _i, trackIds: _t, createdAt: _c, ...rest } = playlist;
      setD({ ...rest });
    } else setD(null);

  }, [id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x));
  const pick = async (field: "cover" | "banner" | "avatar", max: number) => {
    const url = await pickImage(max);
    if (url) set({ [field]: url });
  };
  const save = () => {
    if (!id || !d) return;
    update(id, { ...d, name: d.name.trim() || playlist?.name || "Playlist" });
    close();
  };

  return (
    <AnimatePresence>
      {id && d && (
        <motion.div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
            className="flex max-h-[92vh] w-[760px] flex-col overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-2xl shadow-black/70"
          >

            <div className="relative h-56 shrink-0 overflow-hidden" style={{ background: d.color ? `linear-gradient(160deg, ${d.color}, #121214 85%)` : undefined }}>
              {d.banner && <img src={media(d.banner)} alt="" className="absolute inset-0 size-full object-cover" />}
              <div className="absolute inset-0 bg-gradient-to-t from-[#121214] via-[#121214]/40 to-transparent" />
              <button onClick={close} aria-label="Close" className="absolute right-4 top-4 grid size-9 place-items-center rounded-xl bg-black/40 text-white/70 backdrop-blur hover:text-white">
                <X className="size-4" />
              </button>
              <div className={clsx("absolute inset-x-7 bottom-6 flex items-end gap-5", d.align === "center" && "flex-col items-center text-center")}>
                <Cover src={playlistArt(d.cover)} className="size-28 shrink-0 shadow-2xl shadow-black/60" rounded="rounded-2xl" />
                <div className="min-w-0">
                  <p className="truncate text-[40px] font-bold leading-tight tracking-[-0.03em]" style={{ fontFamily: fontFamily(d.font) }}>
                    {d.name || "Playlist"}
                  </p>
                  <p className={clsx("mt-1 flex items-center gap-2 text-sm text-white/70", d.align === "center" && "justify-center")}>
                    {d.avatar ? <img src={media(d.avatar)} alt="" className="size-5 rounded-full object-cover" /> : <User className="size-4" />}
                    {d.owner || "You"}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-6 gap-y-5 overflow-y-auto p-7">
              <Field label="Title">
                <input value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} className="h-10 w-full rounded-xl bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-inset ring-white/10 focus:ring-white/30" />
              </Field>
              <Field label="Profile name">
                <input value={d.owner ?? ""} onChange={(e) => set({ owner: e.target.value })} placeholder="You" maxLength={40} className="h-10 w-full rounded-xl bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-inset ring-white/10 placeholder:text-white/30 focus:ring-white/30" />
              </Field>
              <Field label="Description" wide>
                <textarea value={d.description ?? ""} onChange={(e) => set({ description: e.target.value })} rows={2} maxLength={300} placeholder="What's this playlist about?" className="w-full resize-none rounded-xl bg-white/[0.06] p-3 text-sm outline-none ring-1 ring-inset ring-white/10 placeholder:text-white/30 focus:ring-white/30" />
              </Field>

              <Field label="Pictures" wide>
                <div className="grid grid-cols-3 gap-3">
                  <ImageSlot label="Cover" value={d.cover} onPick={() => pick("cover", 1000)} onClear={() => set({ cover: null })} square />
                  <ImageSlot label="Banner" value={d.banner} onPick={() => pick("banner", 2200)} onClear={() => set({ banner: null })} />
                  <ImageSlot label="Profile picture" value={d.avatar} onPick={() => pick("avatar", 400)} onClear={() => set({ avatar: null })} round />
                </div>
              </Field>

              <Field label="Color" wide>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => set({ color: null })} className={clsx("h-8 rounded-full px-3 text-xs font-semibold ring-1 ring-inset", !d.color ? "bg-white text-black ring-white" : "text-white/70 ring-white/15 hover:text-white")}>
                    From cover
                  </button>
                  {COLORS.map((c) => (
                    <button key={c} onClick={() => set({ color: c })} aria-label={c} className={clsx("size-8 rounded-full ring-2 ring-offset-2 ring-offset-[#121214] transition", d.color === c ? "ring-white" : "ring-transparent hover:ring-white/30")} style={{ background: c }} />
                  ))}
                  <label className="relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] ring-1 ring-white/20" title="Any color">
                    <input type="color" value={d.color ?? "#7c5cff"} onChange={(e) => set({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                  </label>
                </div>
              </Field>

              <Field label="Font" wide>
                <div className="grid grid-cols-4 gap-2">
                  {PLAYLIST_FONTS.map((f) => (
                    <button key={f.id} onClick={() => set({ font: f.id })} className={clsx("rounded-xl px-3 py-2.5 text-left ring-1 ring-inset transition", (d.font ?? "jakarta") === f.id ? "bg-white/[0.12] ring-white/40" : "bg-white/[0.04] ring-white/10 hover:bg-white/[0.08]")}>
                      <span className="block text-2xl leading-none" style={{ fontFamily: f.family }}>Aa</span>
                      <span className="mt-1.5 block text-[11px] font-semibold text-white/55">{f.label}</span>
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Title layout">
                <div className="flex gap-2">
                  {(["left", "center"] as const).map((a) => (
                    <button key={a} onClick={() => set({ align: a })} className={clsx("grid h-10 flex-1 place-items-center rounded-xl ring-1 ring-inset", (d.align ?? "left") === a ? "bg-white text-black ring-white" : "text-white/70 ring-white/10 hover:text-white")}>
                      {a === "left" ? <AlignLeft className="size-4" /> : <AlignCenter className="size-4" />}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Title size">
                <div className="flex gap-2">
                  {(["m", "l", "xl"] as const).map((s) => (
                    <button key={s} onClick={() => set({ titleSize: s })} className={clsx("h-10 flex-1 rounded-xl text-sm font-bold uppercase ring-1 ring-inset", (d.titleSize ?? "l") === s ? "bg-white text-black ring-white" : "text-white/70 ring-white/10 hover:text-white")}>
                      {s}
                    </button>
                  ))}
                </div>
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-white/[0.06] p-5">
              <button onClick={close} className="h-10 rounded-xl px-4 text-sm font-semibold text-white/70 hover:bg-white/[0.06] hover:text-white">
                Cancel
              </button>
              <button onClick={save} className="h-10 rounded-xl bg-white px-6 text-sm font-semibold text-black hover:bg-white/90">
                Save
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={clsx(wide && "col-span-2")}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/40">{label}</p>
      {children}
    </div>
  );
}

function ImageSlot({ label, value, onPick, onClear, square, round }: { label: string; value?: string | null; onPick(): void; onClear(): void; square?: boolean; round?: boolean }) {
  return (
    <div className="group relative">
      <button onClick={onPick} className={clsx("relative grid h-24 w-full place-items-center overflow-hidden bg-white/[0.04] ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.08]", round ? "rounded-2xl" : "rounded-2xl")}>
        {value ? (
          <img src={media(value)} alt="" className={clsx("object-cover", round ? "size-16 rounded-full" : square ? "size-20 rounded-lg" : "size-full")} />
        ) : (
          <span className="flex flex-col items-center gap-1.5 text-xs font-semibold text-white/50">
            <ImagePlus className="size-5" /> {label}
          </span>
        )}
      </button>
      {value && (
        <button onClick={onClear} aria-label={`Remove ${label}`} className="absolute right-2 top-2 grid size-7 place-items-center rounded-lg bg-black/60 text-white/70 opacity-0 transition hover:text-white group-hover:opacity-100">
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}
