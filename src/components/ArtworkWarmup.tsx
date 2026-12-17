import { useEffect, useState } from "react";
import { preloadArtwork, saveData, whenIdle } from "../lib/artwork";
import { useLibrary } from "../lib/library";
import { useStations } from "../lib/radio";
import { useVisible } from "../lib/visible";

export function ArtworkWarmup() {
  const [started, setStarted] = useState(false);
  const visible = useVisible();
  useEffect(() => {
    if (started || !visible || saveData()) return;
    return whenIdle(() => {
      setStarted(true);
      const { saved, playlists, recent, remote, history, liked, tracks } = useLibrary.getState();
      preloadArtwork([
        ...playlists.slice(0, 10).map((p) => p.cover),
        ...saved.slice(0, 12).map((r) => r.cover),
        ...recent.slice(0, 8).map((r) => r.cover),
        ...liked.slice(0, 12).map((id) => remote[id]?.cover),
        ...history.slice(0, 12).map((h) => remote[h.id]?.cover),
        ...tracks.slice(0, 12).map((t) => t.cover),
      ]);
    });
  }, [started, visible]);
  const { stations } = useStations(started);
  useEffect(() => {
    if (stations) preloadArtwork(stations.map((s) => s.image), true);
  }, [stations]);
  return null;
}
