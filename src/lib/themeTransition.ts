import { flushSync } from "react-dom";
import type { MouseEvent } from "react";
import { useSettings } from "./settings";
import type { ThemeId } from "./themes";

let active: ViewTransition | undefined;

export function selectTheme(theme: ThemeId, event: MouseEvent<HTMLButtonElement>) {
  const { theme: current, set } = useSettings.getState();
  if (!active && current === theme) return;
  active?.skipTransition();
  active = undefined;

  const root = document.documentElement;
  const reset = () => {
    delete root.dataset.themeReveal;
    root.style.removeProperty("--theme-origin");
    root.style.removeProperty("--theme-radius");
    active = undefined;
  };
  if (current === theme || !document.startViewTransition || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    reset();
    if (current !== theme) set({ theme });
    return;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  const x = event.detail ? event.clientX : rect.left + rect.width / 2;
  const y = event.detail ? event.clientY : rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = document.startViewTransition(() => {
    if (active !== transition) return;
    root.dataset.themeReveal = "";
    flushSync(() => set({ theme }));
    root.style.setProperty("--theme-origin", `${x}px ${y}px`);
    root.style.setProperty("--theme-radius", `${Math.ceil(radius) + 1}px`);
  });
  active = transition;
  const finish = () => {
    if (active === transition) reset();
  };
  transition.ready.catch(() => {});
  transition.finished.then(finish, finish);
}
