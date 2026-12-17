import "./lib/persist";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { initTaskbar } from "./lib/taskbar";
import { initDiscord } from "./lib/discord";
import { initLinks } from "./lib/links";
import { initShares } from "./lib/share";
import { initDownloads } from "./lib/downloads";
import { initAccount } from "./lib/account";
import { initBlocked } from "./lib/blocked";
import { initSync } from "./lib/sync";
import { initLibrarySync } from "./lib/librarySync";
import { useSettings } from "./lib/settings";
import { initThemes } from "./lib/themes";
import { installDragScroll } from "./lib/dragScroll";
import { revealWindow } from "./platform/tauri";

document.addEventListener(
  "click",
  (e) => {
    if (e.detail === 0) return;
    const el = document.activeElement as HTMLElement | null;
    if (el && el !== document.body && !el.matches("input, textarea, select, [contenteditable]")) el.blur();
  },
  true,
);

initThemes();
installDragScroll();
initTaskbar();
initDiscord();
initLinks();
initShares();
initDownloads();
initAccount();
initBlocked();
initSync();
initLibrarySync();

void window.glint?.autostart?.(useSettings.getState().openAtLogin);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

requestAnimationFrame(() => requestAnimationFrame(revealWindow));
