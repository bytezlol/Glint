import { create } from "zustand";
import { persist } from "zustand/middleware";
import { media } from "./media";
import { useSettings } from "./settings";
import type { Track } from "./types";
import type { GlintUser, Me } from "./users";

const GLINT_URL = "https://useglint.lol";
const preview = import.meta.env.DEV && import.meta.env.VITE_GLINT_ACCOUNT_API;
export const API = preview || GLINT_URL;
export const ARTIST_API = (preview && import.meta.env.VITE_GLINT_ARTIST_API) || GLINT_URL;

export const MAX_ACCOUNTS = 3;

export interface SavedAccount {
  token: string;
  me: Me;
}

interface AccountState {
  token: string | null;
  me: Me | null;
  accounts: SavedAccount[];
}

export const useAccount = create<AccountState>()(
  persist<AccountState>(() => ({ token: null, me: null, accounts: [] }), { name: preview ? "glint-account-preview" : "glint-account" }),
);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}, origin = API, authenticated = true): Promise<T> {
  const token = authenticated ? useAccount.getState().token : null;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof init.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(origin + path, { ...init, headers }).catch(async () => {
    init.signal?.throwIfAborted();
    const { diagnose } = await import("./diagnose");
    throw new Error((await diagnose()) ?? "Can't reach Glint right now. Try again in a moment.");
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && token && !path.startsWith("/auth/")) signedOut(token);
  if (!res.ok || (data === null && path.startsWith("/artist-catalog/"))) {
    throw new ApiError(data?.error ?? "Something went wrong. Try again.", data?.code);
  }
  return (data ?? {}) as T;
}

export const artistRequest = <T>(path: string, init?: RequestInit, authenticated = true) =>
  call<T>(`/artist-catalog${path}`, init, ARTIST_API, authenticated);

export const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

function signedIn(me: Me, token = useAccount.getState().token) {
  if (!token) return;
  const others = useAccount.getState().accounts.filter((a) => a.token !== token && a.me.handle !== me.handle);
  useAccount.setState({ token, me, accounts: [{ token, me }, ...others].slice(0, MAX_ACCOUNTS) });
  useSettings.getState().set({ profileName: me.name, profileAvatar: me.avatar });
}

function use(account: SavedAccount | undefined) {
  useAccount.setState({ token: account?.token ?? null, me: account?.me ?? null });
  if (account) useSettings.getState().set({ profileName: account.me.name, profileAvatar: account.me.avatar });
}

function signedOut(token = useAccount.getState().token) {
  const accounts = useAccount.getState().accounts.filter((a) => a.token !== token);
  useAccount.setState({ accounts });
  if (useAccount.getState().token !== token) return;
  use(accounts[0]);
  void refreshMe().catch(() => {});
}

export function switchAccount(token: string) {
  const account = useAccount.getState().accounts.find((a) => a.token === token);
  if (!account || account.token === useAccount.getState().token) return;
  use(account);
  void refreshMe().catch(() => {});
}

export const partyEvents = new EventTarget();

let live: AbortController | null = null;
const BREAK = "\n\n";

async function listen(token: string, signal: AbortSignal) {
  const res = await fetch(`${API}/me/live`, { headers: { Authorization: `Bearer ${token}` }, signal });
  if (res.status === 401) return signedOut(token);
  if (!res.ok || !res.body) return;
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    for (let end = buffer.indexOf(BREAK); end >= 0; end = buffer.indexOf(BREAK)) {
      const chunk = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.+)$/m.exec(chunk)?.[1];
      const data = /^data: (.+)$/m.exec(chunk)?.[1];
      if (useAccount.getState().token !== token) return;
      if (event === "me" && data) signedIn(JSON.parse(data) as Me, token);
      if (event === "party" && data) partyEvents.dispatchEvent(new CustomEvent("state", { detail: JSON.parse(data) }));
      if (event === "gone") return signedOut(token);
    }
  }
}

function connect() {
  live?.abort();
  const token = useAccount.getState().token;
  if (!token) return;
  const ctrl = (live = new AbortController());
  const again = () => void (!ctrl.signal.aborted && window.setTimeout(() => live === ctrl && connect(), 5000));
  listen(token, ctrl.signal).then(again, again);
}

export async function register(input: { email: string; handle: string; name: string; password: string }): Promise<string | null> {
  const r = await call<{ token: string; user: Me } | { pending: true; email: string }>("/auth/register", json("POST", input));
  if ("pending" in r) return r.email;
  signedIn(r.user, r.token);
  return null;
}

export const resendConfirm = (login: string) => call("/auth/resend", json("POST", { login }));

export const forgotPassword = (login: string) => call("/auth/forgot", json("POST", { login }));

export interface TwoFactor {
  ticket: string;
  methods: ("app" | "email" | "backup")[];
  email: string | null;
}

type LoginResult = { token: string; user: Me } | { twofa: TwoFactor };

function finishLogin(r: LoginResult): TwoFactor | null {
  if ("twofa" in r) return r.twofa;
  signedIn(r.user, r.token);
  return null;
}

export async function login(login: string, password: string) {
  return finishLogin(await call<LoginResult>("/auth/login", json("POST", { login, password, twofa: true })));
}

export async function verifyTwoFactor(ticket: string, code: string) {
  const { token, user } = await call<{ token: string; user: Me }>("/auth/2fa", json("POST", { ticket, code }));
  signedIn(user, token);
}

export const emailTwoFactor = (ticket: string) => call("/auth/2fa/email", json("POST", { ticket }));

export async function logout() {
  const token = useAccount.getState().token;
  const mode = useSettings.getState().signOutDownloads;
  const drop =
    !!window.glint &&
    (mode === "remove" ||
      (mode === "ask" &&
        (await import("../components/ConfirmDialog").then(({ askConfirm }) =>
          askConfirm({ title: "Delete your downloads too?", body: "Songs you downloaded stay on this computer unless you delete them now.", action: "Delete downloads", danger: true }),
        ))));
  await call("/auth/logout", json("POST", {})).catch(() => {});
  signedOut(token);
  if (drop) await window.glint!.cache.clear(true);
}

export async function signInWith(provider: "google" | "discord", signal: AbortSignal) {
  const nonce = crypto.randomUUID();
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  signal.throwIfAborted();
  const url = `${API}/auth/oauth/${provider}?nonce=${nonce}`;
  await openUrl(url).catch(() => window.open(url, "_blank"));
  const until = Date.now() + 5 * 60_000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2000));
    signal.throwIfAborted();
    const r = await call<{ waiting: true } | LoginResult>("/auth/oauth/poll", { ...json("POST", { nonce, twofa: true }), signal }).catch((e) => {
      if (e instanceof ApiError || signal.aborted) throw e;
      return null;
    });
    signal.throwIfAborted();
    if (r && ("token" in r || "twofa" in r)) return finishLogin(r);
  }
  throw new Error("Sign-in took too long. Try again.");
}

export async function changeEmail(email: string, password: string) {
  await call("/me/email", json("PUT", { email, password }));
  await refreshMe();
}

export interface Device {
  id: string;
  agent: string;
  created: string;
  seen: string;
  current: boolean;
}

export const devices = () => call<Device[]>("/me/sessions");
export const signOutDevice = (id: string) => call(`/me/sessions/${id}`, { method: "DELETE" });

export async function refreshMe() {
  const token = useAccount.getState().token;
  if (!token) return;
  const me = await call<Me>("/me");
  if (token === useAccount.getState().token) signedIn(me, token);
}

export async function updateMe(patch: Partial<Pick<Me, "handle" | "name" | "bio">>) {
  signedIn(await call<Me>("/me", json("PATCH", patch)));
}

export async function uploadAvatar(file: File) {
  const form = new FormData();
  form.append("avatar", file);
  signedIn(await call<Me>("/me/avatar", { method: "POST", body: form }));
}

export async function removeAvatar() {
  signedIn(await call<Me>("/me/avatar", { method: "DELETE" }));
}

export async function changePassword(current: string, next: string) {
  const { token } = await call<{ token: string }>("/me/password", json("PUT", { current, next }));
  useAccount.setState({ token });
}

export async function deleteAccount(password: string) {
  await call("/me", json("DELETE", { password }));
  signedOut();
}

export interface SharedPlaylist {
  id: string;
  name: string;
  cover: string | null;
  count: number;
  tracks: { id: string; kind: string; title: string; artist: string; album?: string; duration: number; cover?: string | null; explicit?: boolean }[];
}

export const fetchPlaylists = (handle: string) => call<SharedPlaylist[]>(`/users/${encodeURIComponent(handle)}/playlists`);

export const fetchUser = (handle: string) => call<GlintUser>(`/users/${encodeURIComponent(handle)}`);
export const searchUsers = (q: string) => call<GlintUser[]>(`/users?q=${encodeURIComponent(q.replace(/^@/, ""))}`);

export function chooseImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function initAccount() {
  void refreshMe().catch(() => {});
  connect();
  useAccount.subscribe((s, prev) => s.token !== prev.token && connect());
}

export const report = (path: string, method: "POST" | "PUT", body: unknown) =>
  useAccount.getState().token ? call(path, json(method, body)).catch(() => {}) : Promise.resolve();

export const adminPanel = () => call<{ url: string }>("/admin/ticket", json("POST", {})).then((r) => r.url);

export async function setPageSong(t: Track) {
  const res = await fetch(media(t.src)).catch(() => null);
  const audio = res?.ok ? await res.blob() : null;
  if (!audio || audio.size < 50_000) throw new Error("Glint couldn't load this song. Play it once, then try again.");
  const form = new FormData();
  form.append("id", t.id.startsWith("yt:") ? t.id.slice(3) : "");
  form.append("title", t.title);
  form.append("artist", t.artist);
  form.append("cover", t.cover?.startsWith("https://") ? t.cover : "");
  form.append("file", audio, "song");
  return call<{ song: { title: string } }>("/page/song/upload", { method: "POST", body: form });
}

export const syncRequest = <T>(path: string, init?: RequestInit) => call<T>(path, init);
