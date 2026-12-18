import { MotionConfig } from "framer-motion";
import { PageTransition } from "./components/Transitions";
import { MusicVideo } from "./components/MusicVideo";
import { ArtworkWarmup } from "./components/ArtworkWarmup";
import { PANEL_PAGES } from "./components/PlayerBar";
import { useEffect } from "react";
import { modKey, phone } from "./platform/os";
import { MobileApp } from "./mobile/MobileApp";
import { TitleBar } from "./components/TitleBar";
import { ThemeLayer } from "./components/ThemeLayer";
import { Sidebar } from "./components/Sidebar";
import { NowPanel } from "./components/NowPanel";
import { AccountDialog } from "./components/AccountDialog";
import { Toasts } from "./components/ImportToast";
import { TrackToasts } from "./components/TrackToasts";
import { YoutubeSignIn } from "./components/YoutubeSignIn";
import { PlaylistEditor } from "./components/PlaylistEditor";
import { ShareDialog } from "./components/ShareDialog";
import { ContextMenu } from "./components/ContextMenu";
import { Tooltips } from "./components/Tooltips";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ImportDialog } from "./components/Import";
import { UpdateDialog } from "./components/UpdateDialog";
import { PlayerBar } from "./components/PlayerBar";
import { NowPlaying } from "./components/NowPlaying";
import { Welcome } from "./components/Welcome";
import { TasteSetup } from "./components/TasteSetup";
import { SaveSheet } from "./components/SaveSheet";
import { DiscordGate } from "./components/DiscordGate";
import { useSettings } from "./lib/settings";
import { Page } from "./Page";
import { next, prev, seek, getTime, toggle, usePlayer, setVolume, toggleMute, setNowPlayingOpen } from "./lib/player";
import { useRadioNowPlaying } from "./lib/radio";
import { startStats } from "./lib/stats";

function DesktopApp() {
  const route = useSettings((s) => s.route);
  const video = usePlayer((s) => s.video);
  const home = route.page === "home" && !video;
  const hasTrack = usePlayer((s) => s.index >= 0);
  const nowPanel = useSettings((s) => s.nowPanel);
  const sidebar = useSettings((s) => s.sidebar);
  useRadioNowPlaying();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === "F11") {
        e.preventDefault();
        return void window.glint?.fullscreen();
      }
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight" && modKey(e)) next();
      else if (e.key === "ArrowLeft" && modKey(e)) prev();
      else if (e.key === "ArrowRight") seek(getTime() + 5);
      else if (e.key === "ArrowLeft") seek(getTime() - 5);
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : modKey(e) ? useSettings.getState().volumeStep * 2 : useSettings.getState().volumeStep;
        setVolume(usePlayer.getState().volume + (e.key === "ArrowUp" ? step : -step));
      } else if (e.key.toLowerCase() === "m" && !modKey(e)) toggleMute();
      else if (e.key.toLowerCase() === "q" && !modKey(e)) window.dispatchEvent(new Event("glint-toggle-queue"));
      else if (e.key.toLowerCase() === "f" && !modKey(e) && !usePlayer.getState().video) setNowPlayingOpen(!usePlayer.getState().nowPlayingOpen);
    };
    const onMenu = (e: MouseEvent) => !(e.target as HTMLElement).closest?.("input, textarea, [contenteditable=true]") && e.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("contextmenu", onMenu);
    const stopStats = startStats();
    const stopKeys = window.glint?.hotkeys.onKey((action) => {
      const step = useSettings.getState().volumeStep;
      if (action === "toggle") toggle();
      else if (action === "next") next();
      else if (action === "prev") prev();
      else if (action === "mute") toggleMute();
      else setVolume(usePlayer.getState().volume + (action === "louder" ? step : -step));
    });
    window.glint?.hotkeys.set(useSettings.getState().hotkeys);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("contextmenu", onMenu);
      stopStats();
      stopKeys?.();
    };
  }, []);

  const key = `${route.page}:${"id" in route ? route.id : ""}`;
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-bg">
      {!video && <ThemeLayer />}
      <ArtworkWarmup />
      {route.page !== "home" && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(255,255,255,0.045),transparent)]" />
      )}
      <div className={home ? "absolute inset-x-0 top-0 z-40" : "relative z-40"}>
        <TitleBar />
      </div>
      <div className="flex min-h-0 flex-1">
        {sidebar && !video && (
          <div className={home ? "flex pt-16" : "flex"}>
            <Sidebar />
          </div>
        )}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          <div hidden={!!video}>
            <PageTransition page={key}>
              <Page route={route} />
            </PageTransition>
          </div>
          {video && <MusicVideo key={video.id} track={video} />}
        </main>
        {hasTrack && !video && nowPanel && PANEL_PAGES.includes(route.page) && <NowPanel />}
      </div>
      {hasTrack && <PlayerBar />}
      <Toasts />
      <TrackToasts />
      <YoutubeSignIn />
      <PlaylistEditor />
      <ShareDialog />
      <ContextMenu />
      <Tooltips />
      <ConfirmDialog />
      <ImportDialog />
      <UpdateDialog />
      <NowPlaying />
      <TasteSetup />
      <SaveSheet />
      <AccountDialog />
      <Welcome />
      <DiscordGate />
    </div>
  );
}

if (phone) document.documentElement.classList.add("phone");

export default function App() {
  return <MotionConfig reducedMotion="user">{phone ? <MobileApp /> : <DesktopApp />}</MotionConfig>;
}
