import { useEffect, useRef } from "react";
import { connectVideo, toggle } from "../lib/player";
import { media } from "../lib/media";
import { videoQuality, youtubeId } from "../lib/video";
import type { Track } from "../lib/types";
import { os } from "../platform/os";

type Props = {
  track: Track;
  quality(label: string): void;
  ready(): void;
};

const frameUrl = os === "windows" ? "http://glint-video.localhost/" : "glint-video://localhost/";

function YouTube({ id, quality, ready }: Omit<Props, "track"> & { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = document.createElement("iframe");
    frame.title = "YouTube music video";
    frame.className = "block size-full border-0";
    frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.src = frameUrl;
    const { port1, port2 } = new MessageChannel();
    const send = (type: string, value?: number) => port1.postMessage({ type, value });
    let start = 0;
    const timeout = window.setTimeout(() => connection.fail("Video took too long to load. Switched to audio."), 15000);
    const connection = connectVideo({
      play: () => { connection.playing = true; send("play"); },
      pause: () => { connection.playing = false; send("pause"); },
      seek: (time) => { connection.time = time; send("seek", time); },
      volume: (level) => { connection.volume = level; send("volume", level); },
      stop() {
        clearTimeout(timeout);
        frame.onload = null;
        port1.close();
        frame.remove();
      },
    });
    frame.onload = () => {
      frame.onload = null;
      start = connection.time;
      frame.contentWindow?.postMessage({ id, start },
        os === "windows" ? "http://glint-video.localhost" : "*", [port2]);
    };
    port1.onmessage = ({ data: { type, value } }) => {
      if (type === "ready") {
        clearTimeout(timeout);
        ready();
        send("volume", connection.volume);
        if (connection.time !== start) send("seek", connection.time);
        if (connection.playing) {
          if (document.hidden) connection.state(2);
          else send("play");
        }
      }
      if (type === "time") connection.progress(value[0], value[1]);
      if (type === "volume") connection.volumeChange(value.volume, value.muted);
      if (type === "state") connection.state(value);
      if (type === "quality") quality(videoQuality(value));
      if (type === "blocked") connection.state(2);
      if (type === "error") connection.fail("YouTube couldn’t play this video in Glint. Switched to audio.");
    };
    ref.current!.append(frame);
    return connection.disconnect;
  }, [id, quality, ready]);
  return <div ref={ref} className="size-full" />;
}

function LocalVideo({ track, quality, ready }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    const fail = () => connection.fail("Glint couldn’t decode this video. Switched to audio.");
    const play = () => void video.play().catch((e) => {
      if (e.name === "NotAllowedError") connection.state(2);
      else if (e.name !== "AbortError") fail();
    });
    const connection = connectVideo({
      play,
      pause: () => video.pause(),
      volume: (value) => { video.volume = value; },
      seek: (time) => { video.currentTime = time; },
      stop() {
        video.onloadedmetadata = video.onplaying = video.onpause = video.onwaiting = video.onended = video.ontimeupdate = video.onerror = null;
        video.pause();
        video.removeAttribute("src");
        video.load();
      },
    });
    video.volume = connection.volume;
    video.onloadedmetadata = () => {
      if (!video.videoWidth) return fail();
      quality(video.videoHeight >= 2160 ? "4K" : `${video.videoHeight}p`);
      connection.progress(video.currentTime, video.duration);
      ready();
    };
    video.ontimeupdate = () => connection.progress(video.currentTime, video.duration);
    video.onplaying = () => connection.state(1);
    video.onpause = () => connection.state(2);
    video.onwaiting = () => !video.paused && connection.state(3);
    video.onended = () => connection.state(0);
    video.onerror = fail;
    video.src = media(track.src);
    if (connection.time) video.currentTime = connection.time;
    if (connection.playing) play();
    return connection.disconnect;
  }, [track, quality, ready]);
  return <video ref={ref} playsInline preload="auto" onClick={toggle} className="size-full cursor-pointer object-contain" />;
}

export function VideoSurface(props: Props) {
  const id = youtubeId(props.track);
  return id ? <YouTube id={id} quality={props.quality} ready={props.ready} /> : <LocalVideo {...props} />;
}
