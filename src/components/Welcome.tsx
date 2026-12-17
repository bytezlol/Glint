import { useEffect, useState } from "react";
import clsx from "clsx";
import { GLINT_PATH } from "./Logo";
import { useLibrary } from "../lib/library";
import { useSettings } from "../lib/settings";
import { play, playbackRevision, playTracks, usePlayer } from "../lib/player";
import { recommend } from "../lib/smart";
import type { Track } from "../lib/types";

const SEEN = "glint-welcomed";
const HOLD = 2600;
const FADE = 1100;

async function pickSongs(): Promise<Track[]> {
  const lib = useLibrary.getState();
  const index = new Map([...Object.values(lib.remote), ...lib.tracks].map((t) => [t.id, t]));
  const recent = lib.history
    .map((h) => index.get(h.id))
    .filter((t): t is Track => !!t && t.kind !== "radio")
    .slice(0, 12);
  if (!recent.length) return [];
  const seed = recent[Math.floor(Math.random() * Math.min(4, recent.length))];
  const exclude = new Set(lib.history.slice(0, 40).map((h) => h.id));
  const timeout = new Promise<Track[]>((r) => setTimeout(() => r([]), 7000));
  const recs = await Promise.race([recommend(seed, exclude, 6).catch(() => []), timeout]);
  if (recs.length) return recs;
  const older = recent.slice(1);
  return older.length ? [older[Math.floor(Math.random() * older.length)]] : [];
}

function startMusic() {
  if (sessionStorage.getItem("glint-opened")) return;
  sessionStorage.setItem("glint-opened", "1");
  if (!useLibrary.getState().history.length || !useSettings.getState().tasteAsked) return;
  const mode = useSettings.getState().openPlay;
  const last = usePlayer.getState().current();
  if (mode === "last" && last) play();
  else if (mode === "new") {
    const revision = playbackRevision();
    void pickSongs().then((tracks) => {
      if (tracks.length && playbackRevision() === revision) playTracks(tracks, 0);
    });
  }
}

export function Welcome() {
  const enabled = useSettings((s) => s.welcome);
  useEffect(startMusic, []);
  const [phase, setPhase] = useState<"in" | "out" | "done">(() => (enabled && !sessionStorage.getItem(SEEN) ? "in" : "done"));

  useEffect(() => {
    if (phase !== "in") return;
    sessionStorage.setItem(SEEN, "1");
    const skip = () => setPhase((current) => current === "in" ? "out" : current);
    const timer = setTimeout(skip, HOLD);
    window.addEventListener("keydown", skip, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", skip);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "out") return;
    const timer = setTimeout(() => setPhase("done"), FADE);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "done") return null;
  return (
    <div
      onClick={() => setPhase("out")}
      className={clsx(
        "intro fixed inset-0 z-[100] grid place-items-center overflow-hidden",
        phase === "out" ? "intro-out pointer-events-none" : "cursor-pointer",
      )}
    >
      <div className="intro-veil absolute inset-0" />
      <div className="drag absolute inset-x-0 top-0 h-10" />
      <div className="intro-glow" />
      <div className="intro-orb">
        <svg viewBox="384 384 470 420" className="intro-mark" aria-hidden>
          <path className="intro-flare" d={GLINT_PATH} />
          <path className="intro-fill" d={GLINT_PATH} />
          <path className="intro-trace" d={GLINT_PATH} />
        </svg>
      </div>
    </div>
  );
}
