import { useEffect, useRef } from "react";
import { getLevels } from "../lib/player";

export function drawWaveDots(ctx: CanvasRenderingContext2D, time: number, bass = 0, energy = 0) {
  const swell = Math.sin(time * 1.18);
  const drift = Math.sin(time * 0.73);
  const tilt = Math.cos(time * 0.87);
  const width = 33.5 + 2.2 * swell + 2.5 * bass;
  const height = 16.8 - 1.5 * swell + 1.3 * bass;
  const lightX = Math.cos(time * 1.4);
  const lightY = Math.sin(time * 1.4);
  const hole = 0.32 + 0.055 * Math.sin(time * 1.6) + 0.08 * bass;
  ctx.clearRect(0, 0, 480, 252);
  ctx.beginPath();
  for (let col = -39; col <= 39; col++) {
    const x = col / width - 0.055 * drift;
    const ridge = Math.sin(x * 4.6 - time * 1.35);
    const center = 0.1 * ridge - 0.4 * tilt * x;
    const bend = 0.09 * Math.cos(x * 5 + time * 1.4);
    const px = 240 + 6 * col + 1.2 * ridge;
    for (let row = -20; row <= 20; row++) {
      const y = row / height - center;
      const distance = Math.sqrt(x * x + y * y);
      if (distance > 1.08) continue;
      const inner = Math.sqrt((1.36 * x - drift * 0.14) ** 2 + (y + bend) ** 2);
      const rim = Math.max(0, Math.min(1, (inner - hole) * 3.8, (1.08 - distance) * 2.3));
      const light = 0.83 + 0.24 * (x * lightX + y * lightY);
      const ripple = Math.cos(15 * distance - time * 3.6 + 2 * ridge);
      const echo = Math.max(0, 1 - Math.abs(inner - hole * 0.62) * 12);
      const size = Math.min(2.36, Math.sqrt(rim) * (2.24 * light + ripple * 0.31 + energy * 0.65) + echo * 0.77);
      if (size < 0.34) continue;
      const py = 126 + 6 * row + ripple * (1.25 + bass);
      ctx.moveTo(px + size, py);
      ctx.arc(px, py, size, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

export function WaveDots({ light }: { light: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(480 * scale);
    el.height = Math.round(252 * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = light ? "#161619" : "#fafafa";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    let bass = 0;
    let energy = 0;
    const animate = (now: number) => {
      if (now - last >= 1000 / 30 - 1) {
        elapsed += Math.min(now - last, 80) / 1000;
        last = now;
        const levels = getLevels();
        bass += (levels.bass - bass) * (levels.bass > bass ? 0.4 : 0.14);
        energy += (levels.energy - energy) * 0.25;
        drawWaveDots(ctx, elapsed, bass, energy);
      }
      frame = requestAnimationFrame(animate);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      if (!visible || document.hidden) return;
      drawWaveDots(ctx, elapsed);
      if (!reduced.matches) frame = requestAnimationFrame(animate);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(el);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [light]);
  return (
    <canvas
      aria-hidden="true"
      ref={canvas}
      width="480"
      height="252"
      className="pointer-events-none absolute right-0 top-1/2 h-auto w-[46%] max-w-[clamp(0px,100%_-_180px,270px)] -translate-y-1/2 @3xl:right-[3%] @3xl:max-w-[500px]"
    />
  );
}
