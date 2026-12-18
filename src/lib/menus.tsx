import {
  Bookmark,
  BookmarkCheck,
  Disc3,
  FolderOpen,
  Film,
  Heart,
  HeartOff,
  Link2,
  ListEnd,
  ListMinus,
  ListPlus,
  Palette,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
  Share2,
  Shuffle,
  Trash2,
  User,
  Code2,
  AudioLines,
  EyeOff,
  Globe,
  Lock,
  HardDriveDownload,
} from "lucide-react";
import { artistNames, hideArtist, hideSong } from "./hidden";
import { menuPoint, type MenuItem } from "../components/ContextMenu";
import { openSaveSheetAt } from "../components/SaveSheet";
import { editPlaylist } from "../components/PlaylistEditor";
import { useLibrary } from "./library";
import { addToQueue, playNext, playSong, playTracks, watchVideo } from "./player";
import { canWatch, hasVideo } from "./video";
import { go, useSettings } from "./settings";
import { sharePlaylist, shareTrack, useShareDialog } from "./share";
import type { Track } from "./types";
import { setPageSong, useAccount } from "./account";
import { askConfirm } from "../components/ConfirmDialog";
import { openRef, playRef, type Ref } from "./collections";

const streamed = (t: Track) => t.kind === "youtube" || t.kind === "soundcloud";

export function trackMenu(t: Track, ctx: { playlistId?: string } = {}): MenuItem[] {
  const lib = useLibrary.getState();
  const liked = lib.liked.includes(t.id);
  const artists = (t.artists?.length ? t.artists : [{ id: t.artistId ?? null, name: t.artist }]).filter((a) => a.id);
  const items: MenuItem[] = [
    {
      label: "Add to playlist",
      icon: <Plus />,
      hint: "P",
      run: () => openSaveSheetAt(t, menuPoint()),
    },
  ];
  if (ctx.playlistId) items.push({ label: "Remove from this playlist", icon: <ListMinus />, run: () => lib.removeFromPlaylist(ctx.playlistId!, t.id) });
  if (canWatch(t)) items.push({ label: hasVideo(t) ? "Watch video" : "Find music video", icon: <Film />, run: () => void watchVideo(t) });
  if (t.kind !== "radio")
    items.push({
      label: liked ? "Remove from Liked songs" : "Save to Liked songs",
      icon: liked ? <HeartOff /> : <Heart />,
      hint: "L",
      run: () => lib.toggleLike(t),
    });
  items.push(
    { label: "Add to queue", icon: <ListEnd />, hint: "Q", run: () => addToQueue(t) },
    { label: "Play next", icon: <ListPlus />, run: () => playNext(t) },
    { divider: true },
  );
  if (streamed(t)) items.push({ label: "Go to song radio", icon: <Radio />, hint: "R", run: () => playSong(t) });
  if (streamed(t) && artists.length === 1) items.push({ label: "Go to artist", icon: <User />, run: () => go({ page: "item", id: artists[0].id! }) });
  if (streamed(t) && artists.length > 1)
    items.push({ label: "Go to artist", icon: <User />, sub: artists.map((a) => ({ label: a.name, run: () => go({ page: "item", id: a.id! }) })) });
  if (streamed(t) && t.albumId) items.push({ label: "Go to album", icon: <Disc3 />, run: () => go({ page: "item", id: t.albumId! }) });
  if (t.kind === "glint") {
    if (t.artistId) items.push({ label: "Go to artist", icon: <User />, run: () => go({ page: "artist", id: t.artistId! }) });
    if (t.albumId) items.push({ label: "Go to release", icon: <Disc3 />, run: () => go({ page: "artist-release", id: t.albumId! }) });
  }
  if (t.kind !== "local" && t.kind !== "radio") {
    const names = artistNames(t);
    items.push(
      { divider: true },
      {
        label: "Don't recommend",
        icon: <EyeOff />,
        sub: [
          { label: "This song", run: () => (hideSong(t), notify("Glint won't recommend this song anymore.")) },
          ...names.map((a) => ({ label: `Songs by ${(t.artists?.find((x) => x.name.toLowerCase() === a)?.name ?? a)}`, run: () => (hideArtist(a), notify("Glint won't recommend this artist anymore.")) })),
        ],
      },
    );
    if (window.glint && useAccount.getState().token)
      items.push({
        label: "Set as page song",
        icon: <AudioLines />,
        run: () => {
          void notify("Sending this song to your page…");
          setPageSong(t).then(
            () => notify(`${t.title} now plays on your page.`),
            (e: Error) => notify(e.message),
          );
        },
      });
    if (window.glint)
      items.push({
        label: "Remove from cache",
        icon: <HardDriveDownload />,
        run: () => void window.glint!.cache.remove(t.id).then((gone) => notify(gone ? "Removed from the cache." : "This song wasn't in the cache.")),
      });
  }
  if (streamed(t))
    items.push(
      { divider: true },
      {
        label: "Share",
        icon: <Share2 />,
        hint: "S",
        sub: [
          { label: "Copy link to song", icon: <Link2 />, run: () => copyLink(t) },
          { label: "Embed track", icon: <Code2 />, run: () => shareTrack(t) },
        ],
      },
    );
  if (t.kind === "local") {
    items.push({ divider: true });
    if (t.path && window.glint) items.push({ label: "Show in folder", icon: <FolderOpen />, run: () => window.glint!.reveal(t.path!) });
    items.push({ label: "Remove from library", icon: <Trash2 />, danger: true, run: () => lib.removeTracks([t.id]) });
  }
  return items;
}

async function notify(notice: string) {
  const { usePlayer } = await import("./player");
  usePlayer.setState({ notice });
  setTimeout(() => usePlayer.getState().notice === notice && usePlayer.setState({ notice: null }), 2500);
}

async function copyLink(t: Track) {
  await shareTrack(t);
  const open = useShareDialog.getState().open;
  if (!open) return;
  await navigator.clipboard.writeText(open.url).catch(() => {});
  useShareDialog.setState({ open: null });
  const { usePlayer } = await import("./player");
  usePlayer.setState({ notice: "Link copied." });
  setTimeout(() => usePlayer.getState().notice === "Link copied." && usePlayer.setState({ notice: null }), 2500);
}

export function sidebarPin(pid: string): MenuItem {
  const { sidebarPinned, sidebarHidden, set } = useSettings.getState();
  const pinned = sidebarPinned.includes(pid);
  return {
    label: pinned ? "Unpin from sidebar" : "Pin to sidebar",
    icon: pinned ? <PinOff /> : <Pin />,
    run: () => set({
      sidebarPinned: pinned ? sidebarPinned.filter((id) => id !== pid) : [pid, ...sidebarPinned],
      sidebarHidden: sidebarHidden.filter((id) => id !== pid),
    }),
  };
}

export function playlistMenu(pid: string, tracks: Track[]): MenuItem[] {
  const lib = useLibrary.getState();
  return [
    { label: "Play", icon: <Play />, run: () => playTracks(tracks, 0, { shuffle: false }) },
    { label: "Shuffle", icon: <Shuffle />, run: () => playTracks(tracks, 0, { shuffle: true }) },
    { divider: true },
    { label: "Customize", icon: <Palette />, hint: "E", run: () => editPlaylist(pid) },
      sidebarPin(pid),
    lib.playlists.find((x) => x.id === pid)?.private
      ? { label: "Make public", icon: <Globe />, run: () => lib.updatePlaylist(pid, { private: false }) }
      : { label: "Make private", icon: <Lock />, run: () => lib.updatePlaylist(pid, { private: true }) },
    { label: "Share", icon: <Share2 />, hint: "S", run: () => sharePlaylist(pid) },
    { divider: true },
    {
      label: "Delete playlist",
      icon: <Trash2 />,
      danger: true,
      run: () => {
        const p = lib.playlists.find((x) => x.id === pid);
        if (p)
          void askConfirm({ title: `Delete “${p.name}”?`, body: "This can't be undone.", action: "Delete", danger: true }).then(
            (ok) => ok && lib.removePlaylist(pid),
          );
      },
    },
  ];
}

export function refMenu(r: Ref): MenuItem[] {
  const lib = useLibrary.getState();
  const saved = lib.saved.some((x) => x.id === r.id);
  return [
    { label: "Play", icon: <Play />, run: () => void playRef(r) },
    { label: saved ? "Remove from library" : "Add to library", icon: saved ? <BookmarkCheck /> : <Bookmark />, run: () => lib.toggleSave(r) },
    { divider: true },
    {
      label: r.type === "artist" ? "Go to artist" : r.type === "album" ? "Go to album" : "Open playlist",
      icon: r.type === "artist" ? <User /> : <Disc3 />,
      run: () => openRef(r),
    },
  ];
}
