import { useEffect, useRef } from "react";

export function drawWaveDots(ctx: CanvasRenderingContext2D, time: number) {
  const swell = Math.sin(time * 1.12);
  const drift = Math.sin(time * 0.83);
  const tilt = Math.cos(time * 0.91);
  ctx.clearRect(0, 0, 480, 252);
  ctx.beginPath();
  for (let col = -39; col <= 39; col++) {
    const x = col / (35 + 2.9 * swell);
    const ridge = Math.sin(x * 4.2 - time * 1.36);
    const center = 0.15 * ridge + 0.11 * tilt * x;
    const height = 0.84 - 0.12 * swell + 0.06 * Math.sin(x * 5 + time);
    const bend = 0.25 * Math.cos(x * 3.2 + time * 1.45);
    for (let row = -20; row <= 20; row++) {
      const y = (row / 19 - center) / height;
      const distance = x * x + y * y;
      if (distance > 1.06) continue;
      const hollow = (x - 0.18 * drift) ** 2 * 5 + (y + bend) ** 2 * 8;
      const ring = Math.min(1, Math.max(0, hollow));
      const ripple = 0.83 + 0.17 * Math.cos(7 * y + 3 * x + time * 1.8);
      const size = 2.36 * Math.min(1, (1.06 - distance) * 2.4) * (0.12 + 0.88 * ring) * ripple;
      if (size < 0.38) continue;
      const px = 240 + 6 * col;
      const py = 126 + 6 * row;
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
    const animate = (now: number) => {
      if (now - last >= 1000 / 24) {
        elapsed += Math.min(now - last, 80) / 1000;
        last = now;
        drawWaveDots(ctx, elapsed);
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
  return <canvas aria-hidden="true" ref={canvas} width="480" height="252" className="pointer-events-none absolute right-[3%] top-1/2 w-[46%] max-w-[500px] -translate-y-1/2" />;
}
