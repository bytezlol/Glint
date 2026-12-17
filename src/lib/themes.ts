import { useSettings } from "./settings";

export type ThemeId = "glint" | "white" | "custom" | "cover" | "modern" | "spotify" | "midnight" | "amoled" | "sunset" | "ocean" | "rose" | "forest" | "retro" | "christmas";

export interface Theme {
  id: ThemeId;
  name: string;
  hint: string;
  bg: string;
  panel: string;
  surface: string;
  surface2: string;
  accent: string;
  muted?: string;
  faint?: string;
  font?: string;
  glow?: string;
  snow?: boolean;
  cover?: boolean;
  fg?: string;
}

export interface CustomTheme {
  bg: string;
  panel: string;
  surface: string;
  surface2: string;
  accent: string;
  text: string;
  font: string;
  glow: string[];
}

export const FONTS: { name: string; css: string }[] = [
  { name: "Plus Jakarta Sans", css: '"Plus Jakarta Sans Variable", ui-sans-serif, system-ui, sans-serif' },
  { name: "Space Grotesk", css: '"Space Grotesk Variable", ui-sans-serif, system-ui, sans-serif' },
  { name: "Unbounded", css: '"Unbounded Variable", ui-sans-serif, system-ui, sans-serif' },
  { name: "Playfair Display", css: '"Playfair Display Variable", ui-serif, Georgia, serif' },
  { name: "JetBrains Mono", css: '"JetBrains Mono Variable", ui-monospace, monospace' },
  { name: "Pixelify Sans", css: '"Pixelify Sans", ui-monospace, monospace' },
  { name: "Caveat", css: '"Caveat Variable", cursive' },
  { name: "System", css: 'system-ui, "Segoe UI", sans-serif' },
];

export const DEFAULT_CUSTOM: CustomTheme = {
  bg: "#0a0a0c",
  panel: "#0e0e10",
  surface: "#111114",
  surface2: "#17171b",
  accent: "#a6e46c",
  text: "#f4f4f6",
  font: FONTS[0].name,
  glow: ["#7c9cff"],
};

const SPOTS = ["15% 0%", "100% 100%", "85% 0%", "0% 100%", "50% 50%", "50% 0%"];

export function glowOf(colors: string[]) {
  return colors.slice(0, SPOTS.length).map((c, i) => `radial-gradient(60% 50% at ${SPOTS[i]}, color-mix(in oklab, ${c} 22%, transparent), transparent)`).join(", ") || undefined;
}

function customTheme(c: CustomTheme): Theme {
  return {
    id: "custom",
    name: "Your own",
    hint: "Make Glint look your way",
    bg: c.bg,
    panel: c.panel,
    surface: c.surface,
    surface2: c.surface2,
    accent: c.accent,
    fg: c.text,
    font: FONTS.find((f) => f.name === c.font)?.css,
    glow: glowOf(c.glow),
  };
}

export const THEMES: Theme[] = [
  { id: "glint", name: "Glint", hint: "The original", bg: "#0a0a0c", panel: "#0e0e10", surface: "#111114", surface2: "#17171b", accent: "#a6e46c" },
  { id: "white", name: "White", hint: "Soft grays and black ink", bg: "#ffffff", panel: "#f7f7f8", surface: "#f4f4f6", surface2: "#e5e5e9", accent: "#141417", fg: "#151518", muted: "#575861", faint: "#70717b" },
  { id: "custom", name: "Your own", hint: "Make Glint look your way", bg: "#0a0a0c", panel: "#0e0e10", surface: "#111114", surface2: "#17171b", accent: "#a6e46c", glow: glowOf(["#7c9cff", "#ff7aa8"]) },
  {
    id: "cover", name: "Match song", hint: "Colors follow the cover art", bg: "#1f1712", panel: "#191310", surface: "#241b15", surface2: "#30241c", accent: "#e0a878",
    glow: "radial-gradient(70% 60% at 20% 0%, rgb(224 168 120 / 0.22), transparent)", cover: true,
  },
  {
    id: "modern", name: "Modern", hint: "Cool glass and soft blue", bg: "#0b0d12", panel: "#0f1218", surface: "#131720", surface2: "#1a1f2b", accent: "#7c9cff",
    font: '"Space Grotesk Variable", ui-sans-serif, system-ui, sans-serif',
    glow: "radial-gradient(70% 55% at 15% 0%, rgb(124 156 255 / 0.14), transparent), radial-gradient(60% 50% at 100% 100%, rgb(186 120 255 / 0.10), transparent)",
  },
  { id: "spotify", name: "Spotify style", hint: "Deep black and green", bg: "#121212", panel: "#000000", surface: "#181818", surface2: "#282828", accent: "#1ed760", muted: "#b3b3b3", faint: "#727272" },
  { id: "midnight", name: "Midnight", hint: "Late night navy", bg: "#070b1a", panel: "#0a1024", surface: "#0e152e", surface2: "#151e3d", accent: "#8ab4ff", glow: "radial-gradient(70% 60% at 50% 0%, rgb(80 110 255 / 0.16), transparent)" },
  { id: "amoled", name: "AMOLED", hint: "Pure black, easy on batteries", bg: "#000000", panel: "#000000", surface: "#0a0a0a", surface2: "#121212", accent: "#ffffff" },
  { id: "sunset", name: "Sunset", hint: "Warm orange and plum", bg: "#140a10", panel: "#190d14", surface: "#1e1018", surface2: "#2a1521", accent: "#ff8a5c", glow: "radial-gradient(70% 55% at 0% 0%, rgb(255 120 80 / 0.16), transparent), radial-gradient(60% 50% at 100% 100%, rgb(200 60 140 / 0.12), transparent)" },
  { id: "ocean", name: "Ocean", hint: "Teal depths", bg: "#04121a", panel: "#061820", surface: "#081f29", surface2: "#0d2b38", accent: "#4fd1c5", glow: "radial-gradient(70% 55% at 50% 0%, rgb(60 200 200 / 0.12), transparent)" },
  { id: "rose", name: "Rose", hint: "Soft pink on wine", bg: "#12080c", panel: "#170a10", surface: "#1c0d14", surface2: "#28121d", accent: "#ff7aa8", glow: "radial-gradient(70% 55% at 100% 0%, rgb(255 110 160 / 0.13), transparent)" },
  { id: "forest", name: "Forest", hint: "Moss and pine", bg: "#08110b", panel: "#0b160e", surface: "#0e1a12", surface2: "#15261a", accent: "#7bd88f", glow: "radial-gradient(70% 55% at 0% 0%, rgb(110 210 130 / 0.10), transparent)" },
  { id: "retro", name: "Retro", hint: "Arcade pixels", bg: "#0d0b1a", panel: "#110e22", surface: "#15122a", surface2: "#1e1a3a", accent: "#ffcc00", font: '"Pixelify Sans", ui-monospace, monospace', glow: "radial-gradient(70% 55% at 50% 0%, rgb(255 60 200 / 0.12), transparent)" },
  {
    id: "christmas", name: "Christmas", hint: "Snowfall, red and pine", bg: "#0a1410", panel: "#0c1712", surface: "#102019", surface2: "#162a21", accent: "#ff4d5a",
    glow: "radial-gradient(60% 50% at 0% 0%, rgb(230 57 70 / 0.16), transparent), radial-gradient(60% 50% at 100% 100%, rgb(40 160 90 / 0.14), transparent)", snow: true,
  },
];

export const themeOf = (id: ThemeId) => (id === "custom" ? customTheme(useSettings.getState().custom) : (THEMES.find((t) => t.id === id) ?? THEMES[0]));

export function applyTheme(id: ThemeId) {
  const t = themeOf(id);
  const root = document.documentElement;
  root.dataset.theme = t.id;
  if (t.id === "glint" || t.cover) {
    root.removeAttribute("style");
    return;
  }
  const vars: Record<string, string | undefined> = {
    "--color-bg": t.bg,
    "--color-panel": t.panel,
    "--color-surface": t.surface,
    "--color-surface-2": t.surface2,
    "--color-accent": t.accent,
    "--color-fg": t.fg,
    "--color-muted": t.muted,
    "--color-faint": t.faint,
    "--font-sans": t.font,
  };
  root.removeAttribute("style");
  for (const [k, v] of Object.entries(vars)) if (v) root.style.setProperty(k, v);
}

export function initThemes() {
  applyTheme(useSettings.getState().theme);
  useSettings.subscribe((s, prev) => (s.theme !== prev.theme || (s.theme === "custom" && s.custom !== prev.custom)) && applyTheme(s.theme));
}
