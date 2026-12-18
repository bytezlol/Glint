import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
export const useVisible = () => useSyncExternalStore(subscribe, () => !document.hidden);

export function useFrozenWhileHidden<T>(value: T): T {
  const visible = useVisible();
  const last = useRef(value);
  if (visible) last.current = value;
  return last.current;
}

export function useIdle(ms: number, enabled = true) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), ms);
    };
    const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    wake();
    for (const e of events) window.addEventListener(e, wake, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wake);
    };
  }, [ms, enabled]);
  return idle;
}
