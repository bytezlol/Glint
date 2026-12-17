import { useState } from "react";
import clsx from "clsx";
import { artwork, media } from "../lib/media";
import { artworkDecoded, artworkReady, rememberArtwork } from "../lib/artwork";

export function Cover({ src, className, rounded = "rounded-xl" }: { src: string | null | undefined; seed?: string; className?: string; rounded?: string; mark?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [direct, setDirect] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const url = src && direct !== src ? artwork(src) : media(src);
  const shown = src && (loaded === src || artworkReady(src));
  return src && failed !== src ? (
    <img
      src={url}
      alt=""
      draggable={false}
      decoding="async"
      loading={artworkDecoded(src) ? "eager" : "lazy"}
      onLoad={() => {
        rememberArtwork(src);
        if (!shown) setLoaded(src);
      }}
      onError={() => url !== media(src) ? setDirect(src) : setFailed(src)}
      className={clsx("bg-white/[0.04] object-cover transition-opacity duration-300", shown ? "opacity-100" : "opacity-0", rounded, className)}
    />
  ) : (
    <div className={clsx("bg-white/[0.04]", rounded, className)} />
  );
}
