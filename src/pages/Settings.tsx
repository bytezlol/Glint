import { AnimatePresence, motion } from "framer-motion";
import { createPortal } from "react-dom";
import { Select } from "../components/Select";
import { PageTransition, SelectionHighlight } from "../components/Transitions";
import {
  Database,
  FolderOpen,
  Gamepad2,
  Heart,
  HardDrive,
  Info,
  Keyboard,
  Music4,
  Play,
  Search,
  SlidersHorizontal,
  Trash2,
  User,
  MonitorPlay as Youtube,
  RefreshCw,
  Palette,
  Check,
  Plus,
  RotateCcw,
  X,
  AtSign,
  KeyRound,
  LogOut,
  Mail,
  PenLine,
  Rocket,
  MonitorSmartphone,
  HardDriveDownload,
  EyeOff,
} from "lucide-react";
import { changeEmail, changePassword, chooseImage, deleteAccount, devices, logout, removeAvatar, signOutDevice, updateMe, uploadAvatar, useAccount, type Device } from "../lib/account";
import { openAccount } from "../components/AccountDialog";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ALT, MOD } from "../platform/os";
import { GlintMark } from "../components/Logo";
import { openYoutubeSignIn, useYoutube } from "../components/YoutubeSignIn";
import { DISCORD_LOOK, useSettings, type DiscordLook } from "../lib/settings";
import { DEFAULT_CUSTOM, FONTS, THEMES, themeOf, type CustomTheme } from "../lib/themes";
import { selectTheme } from "../lib/themeTransition";
import { ColorPicker } from "../components/ColorPicker";
import { useLibrary } from "../lib/library";
import { getAutoplay, setAutoplay, setOutputDevice, toggleSpatial, usePlayer } from "../lib/player";
import { discordAccounts, discordOn, refreshDiscord, selectDiscordAccounts, setDiscordOn, signOutDiscord } from "../lib/discord";
import { useFx } from "../lib/effects";
import { pickImage } from "../lib/images";
import { forgetLyricsCache } from "../lib/lyrics";
import { syncDownloads } from "../lib/downloads";
import { media } from "../lib/media";
import { askConfirm } from "../components/ConfirmDialog";
import { checkForUpdates } from "../components/UpdateDialog";

type Section = "profile" | "appearance" | "playback" | "sound" | "shortcuts" | "youtube" | "discord" | "storage" | "about";
const NAV: { group: string; items: { id: Section; label: string; icon: ReactNode; keywords: string }[] }[] = [
  {
    group: "You",
    items: [
      { id: "profile", label: "Profile", icon: <User />, keywords: "account name picture avatar profile" },
      { id: "appearance", label: "Appearance", icon: <Palette />, keywords: "theme style look colors christmas snow dark white light modern spotify sidebar pinned playlists cached songs files device" },
    ],
  },
  {
    group: "Player",
    items: [
      { id: "playback", label: "Playback", icon: <Play />, keywords: "autoplay double click queue resume output device speakers headphones lyrics" },
      { id: "sound", label: "Sound", icon: <SlidersHorizontal />, keywords: "equalizer eq 3d audio reverb speed pitch" },
      { id: "shortcuts", label: "Shortcuts", icon: <Keyboard />, keywords: "keyboard keys hotkeys volume step" },
    ],
  },
  {
    group: "Integrations",
    items: [
      { id: "youtube", label: "YouTube", icon: <Youtube />, keywords: "sign in account age restricted" },
      { id: "discord", label: "Discord", icon: <Gamepad2 />, keywords: "rich presence status activity listening accounts switch sign out logout link" },
    ],
  },
  {
    group: "Application",
    items: [
      { id: "storage", label: "Cache & Storage", icon: <Database />, keywords: "cache storage downloads offline disk space clear liked" },
      { id: "about", label: "About", icon: <Info />, keywords: "version about update data folder" },
    ],
  },
];
const TITLES: Record<Section, [string, string]> = {
  profile: ["Profile", "Your name and picture, shown on your playlists and shares."],
  appearance: ["Appearance", "Pick a style for Glint."],
  playback: ["Playback", "Queue behavior, click actions and audio output."],
  sound: ["Sound", "Equalizer, 3D audio and effects."],
  shortcuts: ["Shortcuts", "Keyboard shortcuts in Glint."],
  youtube: ["YouTube", "Use your account for songs that require sign-in."],
  discord: ["Discord", "Show what you're listening to on your Discord status."],
  storage: ["Cache & Storage", "What Glint keeps on this computer, and how much."],
  about: ["About", "Glint, a clean desktop music player."],
};

export function Settings() {
  const [section, setSection] = useState<Section>("playback");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const groups = useMemo(
    () =>
      NAV.map((g) => ({ ...g, items: g.items.filter((i) => !needle || `${i.label} ${i.keywords}`.toLowerCase().includes(needle)) })).filter(
        (g) => g.items.length,
      ),
    [needle],
  );
  useEffect(() => {
    const first = groups[0]?.items[0];
    if (needle && first && !groups.some((g) => g.items.some((i) => i.id === section))) setSection(first.id);
  }, [groups, needle, section]);
  const [title, sub] = TITLES[section];

  return (
    <div className="flex h-full gap-4 px-6 pb-4">
      <aside className="flex w-60 shrink-0 flex-col">
        <label className="flex h-10 items-center gap-2 rounded-xl bg-white/[0.06] px-3 ring-1 ring-inset ring-white/[0.08] focus-within:ring-white/25">
          <Search className="size-4 text-white/40" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search settings…"
            className="w-full bg-transparent text-sm outline-none placeholder:text-white/35"
          />
        </label>
        <motion.nav layoutScroll className="mt-4 flex-1 overflow-y-auto">
          {groups.map((g) => (
            <div key={g.group} className="mb-4">
              <p className="mb-1 px-3 text-xs font-semibold text-white/35">{g.group}</p>
              {g.items.map((i) => (
                <button
                  key={i.id}
                  onClick={() => setSection(i.id)}
                  aria-current={section === i.id ? "page" : undefined}
                  className={clsx(
                    "relative isolate flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors [&_svg]:size-4",
                    section === i.id ? "text-white" : "text-white/60 hover:bg-white/[0.04] hover:text-white",
                  )}
                >
                  {section === i.id && <SelectionHighlight id="settings-active" />}
                  {i.icon}
                  {i.label}
                </button>
              ))}
            </div>
          ))}
          {!groups.length && <p className="px-3 text-sm text-white/40">Nothing matches “{q}”.</p>}
        </motion.nav>
        <ProfileChip onClick={() => setSection("profile")} />
      </aside>

      <main className="relative min-w-0 flex-1 overflow-hidden rounded-3xl border border-white/[0.06] bg-surface">
        <PageTransition page={section} className="overflow-y-auto p-7">
          <h1 className="text-2xl font-bold tracking-[-0.02em]">{title}</h1>
          <p className="mt-1 text-sm text-white/45">{sub}</p>
          <div className="mt-6">
            {section === "profile" && <ProfileSection />}
            {section === "appearance" && <AppearanceSection />}
            {section === "playback" && <PlaybackSection />}
            {section === "sound" && <SoundSection />}
            {section === "shortcuts" && <ShortcutsSection />}
            {section === "youtube" && <YoutubeSection />}
            {section === "discord" && <DiscordSection />}
            {section === "storage" && <StorageSection />}
            {section === "about" && <AboutSection />}
          </div>
        </PageTransition>
      </main>
    </div>
  );
}

function Card({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-6">
      {title && (
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[15px] font-bold">{title}</h2>
          {action}
        </div>
      )}
      <div className="divide-y divide-white/[0.05] rounded-2xl bg-white/[0.035] ring-1 ring-inset ring-white/[0.05]">{children}</div>
    </section>
  );
}

function Row({ icon, title, hint, children }: { icon?: ReactNode; title: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-[64px] items-center gap-4 px-5 py-3">
      {icon && <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-white/75 [&_svg]:size-[18px]">{icon}</span>}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        {hint && <p className="mt-0.5 text-xs text-white/45">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange(v: boolean): void; label?: string }) {
  return (
    <button
      role="switch"
      aria-label={label}
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={clsx("relative h-7 w-12 shrink-0 rounded-full transition", on ? "bg-white" : "bg-white/15")}
    >
      <span className={clsx("absolute top-1 size-5 rounded-full transition-all", on ? "left-6 bg-inverse" : "left-1 bg-white/70")} />
    </button>
  );
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange(v: T): void }) {
  return (
    <div className="flex shrink-0 gap-1 rounded-xl bg-black/30 p-1 ring-1 ring-inset ring-white/[0.06]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={clsx(
            "h-8 rounded-lg px-3 text-[13px] font-semibold transition",
            value === o.value ? "bg-white/[0.14] text-white" : "text-white/50 hover:text-white",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Pill = ({ children }: { children: ReactNode }) => (
  <span className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-semibold tabular-nums">{children}</span>
);
const Small = ({ onClick, children, danger }: { onClick(): void; children: ReactNode; danger?: boolean }) => (
  <button
    onClick={onClick}
    className={clsx("h-9 shrink-0 rounded-xl bg-white/[0.08] px-4 text-[13px] font-semibold transition hover:bg-white/[0.14]", danger && "text-red-300")}
  >
    {children}
  </button>
);

function fmtBytes(n: number) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${u[i]}`;
}

function ProfileChip({ onClick }: { onClick(): void }) {
  const name = useSettings((s) => s.profileName) || "You";
  const avatar = useSettings((s) => s.profileAvatar);
  return (
    <button
      onClick={onClick}
      className="mt-2 flex items-center gap-3 rounded-2xl bg-white/[0.04] p-2.5 text-left ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.07]"
    >
      {avatar ? (
        <img src={media(avatar)} alt="" className="size-10 rounded-full object-cover" />
      ) : (
        <span className="grid size-10 place-items-center rounded-full bg-white/15 font-bold">{name.slice(0, 1).toUpperCase()}</span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold">{name}</span>
        <span className="block text-xs text-white/40">Glint profile</span>
      </span>
    </button>
  );
}

const notify = (notice: string) => {
  usePlayer.setState({ notice });
  setTimeout(() => usePlayer.getState().notice === notice && usePlayer.setState({ notice: null }), 3500);
};
const failed = (e: unknown) => notify(e instanceof Error ? e.message : "Something went wrong.");

function SaveField({
  value,
  onSave,
  clean = (v: string) => v,
  wide,
  multiline,
}: {
  value: string;
  onSave(v: string): Promise<void>;
  clean?(v: string): string;
  wide?: boolean;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft.trim() !== value && onSave(draft.trim()).catch((e) => (failed(e), setDraft(value)));
  const Tag = multiline ? "textarea" : "input";
  return (
    <Tag
      value={draft}
      onChange={(e) => setDraft(clean(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && !multiline && (e.currentTarget as HTMLElement).blur()}
      rows={multiline ? 2 : undefined}
      className={clsx(
        "rounded-lg bg-white/[0.07] px-3 py-2 text-sm outline-none ring-1 ring-inset ring-white/10 focus:ring-white/35",
        wide ? "w-72 resize-none" : "w-48",
      )}
    />
  );
}

function PasswordDialog({ onClose }: { onClose(): void }) {
  const [form, setForm] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof form, label: string, auto: string) => (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-bold text-white/60">{label}</span>
      <input
        type="password"
        autoComplete={auto}
        value={form[k]}
        onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
        className="h-11 w-full rounded-xl bg-white/[0.07] px-3.5 text-sm outline-none ring-1 ring-inset ring-white/10 transition focus:ring-white/35"
        required
      />
    </label>
  );
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.next !== form.again) return setError("The new passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await changePassword(form.current, form.next);
      notify("Password changed.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
    setBusy(false);
  };
  return createPortal(
    <motion.div
      className="fixed inset-0 z-[90] grid place-items-center bg-black/60"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.form
        onSubmit={save}
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ type: "spring", bounce: 0.25, duration: 0.4 }}
        className="w-[400px] space-y-4 rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/70"
      >
        <div>
          <h2 className="text-lg font-bold tracking-[-0.02em]">Change password</h2>
          <p className="mt-1 text-sm text-white/55">You'll stay signed in here. Other devices get signed out.</p>
        </div>
        {field("current", "Current password", "current-password")}
        {field("next", "New password", "new-password")}
        {field("again", "New password again", "new-password")}
        {error && <p className="rounded-xl bg-red-500/10 px-3.5 py-2.5 text-sm font-medium text-red-300">{error}</p>}
        <div className="grid grid-cols-2 gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-11 rounded-xl bg-white/[0.08] text-sm font-semibold ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.14]">
            Cancel
          </button>
          <button disabled={busy} className="h-11 rounded-xl bg-white text-sm font-bold text-black transition hover:scale-[1.02] disabled:opacity-60">
            Save password
          </button>
        </div>
      </motion.form>
    </motion.div>,
    document.body,
  );
}

function Devices() {
  const [list, setList] = useState<Device[] | null>(null);
  const load = () => void devices().then(setList, failed);
  useEffect(load, []);
  if (!list) return <p className="px-5 pb-4 pl-[76px] text-sm text-white/45">Loading…</p>;
  return (
    <div className="flex flex-col gap-1.5 px-5 pb-4 pl-[76px]">
      {list.map((d) => (
        <div key={d.id} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{deviceName(d.agent)}</p>
            <p className="text-xs text-white/45">{d.current ? "This device" : `Last used ${new Date(d.seen).toLocaleDateString()}`}</p>
          </div>
          {!d.current && (
            <Small danger onClick={() => void signOutDevice(d.id).then(load, failed)}>
              Sign out
            </Small>
          )}
        </div>
      ))}
    </div>
  );
}

const deviceName = (agent: string) =>
  /Glint/i.test(agent) || /tauri/i.test(agent)
    ? `Glint app${/Windows/.test(agent) ? " on Windows" : /Mac/.test(agent) ? " on Mac" : /Linux/.test(agent) ? " on Linux" : ""}`
    : /iPhone|iPad/.test(agent)
      ? "iPhone or iPad"
      : /Android/.test(agent)
        ? "Android"
        : /Windows|Mac|Linux/.test(agent)
          ? `Browser on ${/Windows/.test(agent) ? "Windows" : /Mac/.test(agent) ? "Mac" : "Linux"}`
          : agent || "Unknown device";

function SecretForm({ fields, types, action, danger, onDone }: { fields: string[]; types?: string[]; action: string; danger?: boolean; onDone(values: string[]): Promise<void> }) {
  const [values, setValues] = useState(fields.map(() => ""));
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onDone(values).catch(failed);
        setBusy(false);
      }}
      className="flex flex-wrap items-center gap-2 px-5 pb-4 pl-[76px]"
    >
      {fields.map((label, i) => (
        <input
          key={label}
          type={types?.[i] ?? "password"}
          placeholder={label}
          value={values[i]}
          onChange={(e) => setValues((v) => v.map((x, k) => (k === i ? e.target.value : x)))}
          className="h-9 w-52 rounded-lg bg-white/[0.07] px-3 text-sm outline-none ring-1 ring-inset ring-white/10 focus:ring-white/35"
          required
        />
      ))}
      <button
        disabled={busy}
        className={clsx(
          "h-9 rounded-full px-4 text-sm font-bold transition hover:scale-[1.03] disabled:opacity-50",
          danger ? "bg-red-500/15 text-red-300" : "bg-white text-black",
        )}
      >
        {action}
      </button>
    </form>
  );
}

function AccountCard() {
  const me = useAccount((s) => s.me);
  const [discord, setDiscord] = useState<string | null>(null);
  useEffect(() => void window.glint?.discord?.status().then((s) => setDiscord(s.state === "connected" ? (s.user ?? null) : null)), []);
  const [open, setOpen] = useState<"password" | "delete" | "email" | "devices" | null>(null);
  const signOutDownloads = useSettings((s) => s.signOutDownloads);
  const set = useSettings((s) => s.set);
  if (!me)
    return (
      <Card title="Glint account">
        <Row icon={<User />} title="Not signed in" hint="Sign in to get a profile with a username people can find.">
          <div className="flex gap-2">
            <Small onClick={() => openAccount("login")}>Sign in</Small>
            <Small onClick={() => openAccount("register")}>Create account</Small>
          </div>
        </Row>
      </Card>
    );
  return (
    <Card title="Glint account">
      <Row
        icon={<AtSign />}
        title="Username"
        hint="1 to 10 small letters, numbers or underscores, with at least one letter. Each username can only be taken once, and you can change it every 5 hours."
      >
        <SaveField
          value={me.handle}
          clean={(v) =>
            v
              .toLowerCase()
              .replace(/[^a-z0-9_]/g, "")
              .slice(0, 10)
          }
          onSave={(handle) => updateMe({ handle })}
        />
      </Row>
      <Row icon={<PenLine />} title="Bio" hint="Shown on your profile.">
        <SaveField value={me.bio} wide multiline clean={(v) => v.slice(0, 300)} onSave={(bio) => updateMe({ bio })} />
      </Row>
      <Row icon={<Mail />} title="Email" hint={me.email}>
        <Small onClick={() => setOpen(open === "email" ? null : "email")}>Change</Small>
      </Row>
      {open === "email" && (
        <SecretForm
          fields={["New email", "Your password"]}
          types={["email", "password"]}
          action="Save email"
          onDone={async ([email, password]) => {
            await changeEmail(email, password);
            setOpen(null);
            notify("Email changed.");
          }}
        />
      )}
      {discord ? (
        <Row icon={<Rocket />} title="Discord" hint={`Found @${discord} automatically. Boost the Glint server to get the Server Booster badge.`} />
      ) : (
        window.glint?.gate && (
          <Row
            icon={<Rocket />}
            title="Discord"
            hint="Open Discord on this computer, or link it to get the Server Booster badge when you boost the Glint server."
          >
            <Small onClick={() => void window.glint?.gate.start()}>Link</Small>
          </Row>
        )
      )}
      <Row icon={<KeyRound />} title="Password" hint="Change the password you sign in with.">
        <Small onClick={() => setOpen(open === "password" ? null : "password")}>Change</Small>
      </Row>
      <AnimatePresence>{open === "password" && <PasswordDialog onClose={() => setOpen(null)} />}</AnimatePresence>
      <Row icon={<MonitorSmartphone />} title="Signed-in devices" hint="See where your account is signed in and sign out the ones you don't use.">
        <Small onClick={() => setOpen(open === "devices" ? null : "devices")}>{open === "devices" ? "Hide" : "Show"}</Small>
      </Row>
      {open === "devices" && <Devices />}
      <Row icon={<LogOut />} title="Sign out" hint={`Signed in as @${me.handle}`}>
        <Small onClick={() => void logout()}>Sign out</Small>
      </Row>
      {window.glint && (
        <Row icon={<HardDriveDownload />} title="Downloads when you sign out" hint="Keep your offline songs on this computer or delete them when you sign out.">
          <Segmented
            value={signOutDownloads}
            onChange={(v) => set({ signOutDownloads: v })}
            options={[
              { value: "ask", label: "Ask" },
              { value: "keep", label: "Keep" },
              { value: "remove", label: "Delete" },
            ]}
          />
        </Row>
      )}
      <Row icon={<Trash2 />} title="Delete account" hint="Removes your Glint profile for good. Your music on this computer stays.">
        <Small danger onClick={() => setOpen(open === "delete" ? null : "delete")}>
          Delete
        </Small>
      </Row>
      {open === "delete" && <SecretForm fields={["Your password"]} action="Delete my account" danger onDone={([password]) => deleteAccount(password)} />}
    </Card>
  );
}

function ProfileSection() {
  const name = useSettings((s) => s.profileName);
  const avatar = useSettings((s) => s.profileAvatar);
  const set = useSettings((s) => s.set);
  const me = useAccount((s) => s.me);
  const liked = useLibrary((s) => s.liked.length);
  const playlists = useLibrary((s) => s.playlists.length);
  const yt = useYoutube((s) => s.status);
  return (
    <>
      <div className="mb-7 flex items-center gap-5">
        <button
          onClick={async () => {
            if (me) {
              const file = await chooseImage();
              if (file) await uploadAvatar(file).catch(failed);
              return;
            }
            const url = await pickImage(400, true);
            if (url) set({ profileAvatar: url });
          }}
          className="group relative size-20 shrink-0 overflow-hidden rounded-2xl bg-white/10"
          title="Change picture"
        >
          {avatar ? (
            <img src={media(avatar)} alt="" className="size-full object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-3xl font-bold">{(name || "You").slice(0, 1).toUpperCase()}</span>
          )}
          <span className="absolute inset-0 grid place-items-center bg-black/50 text-xs font-semibold opacity-0 transition group-hover:opacity-100">
            Change
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <input
            value={name}
            onChange={(e) => set({ profileName: e.target.value.slice(0, 10) })}
            onBlur={() =>
              me && name.trim() && name.trim() !== me.name && updateMe({ name: name.trim() }).catch((e) => (failed(e), set({ profileName: me.name })))
            }
            placeholder="Your name"
            className="w-full bg-transparent text-3xl font-bold tracking-[-0.02em] outline-none placeholder:text-white/25"
          />
          <p className="mt-1 text-sm text-white/45">
            {liked} liked songs · {playlists} playlists
          </p>
        </div>
        {avatar && <Small onClick={() => (me ? void removeAvatar().catch(failed) : set({ profileAvatar: null }))}>Remove picture</Small>}
      </div>
      <AccountCard />
      <Card title="Connected">
        <Row icon={<Youtube />} title="YouTube" hint={yt.state === "signed-in" ? `Signed in${yt.name ? ` as ${yt.name}` : ""}` : "Not signed in"}>
          {yt.state === "signed-in" ? (
            <Small onClick={() => window.glint?.youtube?.signOut()}>Sign out</Small>
          ) : (
            <Small onClick={openYoutubeSignIn}>Sign in</Small>
          )}
        </Row>
        <DiscordRow />
      </Card>
    </>
  );
}

function AppearanceSection() {
  const theme = useSettings((s) => s.theme);
  const snow = useSettings((s) => s.snowfall) ?? !!themeOf(theme).snow;
  const sidebar = useSettings((s) => s.sidebar);
  const hidden = useSettings((s) => s.sidebarHidden);
  const pinnedOnly = useSettings((s) => s.sidebarPinnedOnly);
  const set = useSettings((s) => s.set);
  const shortcut = (id: string, label: string) => (
    <Toggle label={label} on={!hidden.includes(id)} onChange={(on) => set({ sidebarHidden: on ? hidden.filter((item) => item !== id) : [...hidden, id] })} />
  );
  return (
    <>
      <div className="mb-6 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
        {THEMES.map((t) => (
          <button
            key={t.id}
            onClick={(event) => selectTheme(t.id, event)}
            aria-pressed={theme === t.id}
            className={clsx(
              "focus-ring group overflow-hidden rounded-2xl text-left ring-1 ring-inset transition duration-200 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.975]",
              theme === t.id ? "ring-2 ring-white" : "ring-white/[0.08] hover:ring-white/25",
            )}
          >
            <div className="relative h-24 p-3" style={{ background: t.bg }}>
              {t.glow && <div className="absolute inset-0" style={{ background: t.glow }} />}
              <div className="relative flex h-full gap-2">
                <div className="w-1/4 rounded-lg" style={{ background: t.panel }} />
                <div className="flex flex-1 flex-col gap-1.5 rounded-lg p-2" style={{ background: t.surface }}>
                  <div className="h-2 w-3/4 rounded-full" style={{ background: t.surface2 }} />
                  <div className="h-2 w-1/2 rounded-full" style={{ background: t.surface2 }} />
                  <div className="mt-auto size-4 rounded-full" style={{ background: t.accent }} />
                </div>
              </div>
              {theme === t.id && <Check className="absolute right-2 top-2 size-4 rounded-full bg-white p-0.5 text-black" />}
            </div>
            <div className="bg-white/[0.035] px-3 py-2.5">
              <p className="text-sm font-semibold" style={{ fontFamily: t.font }}>
                {t.name}
              </p>
              <p className="truncate text-xs text-white/45">{t.hint}</p>
            </div>
          </button>
        ))}
      </div>
      {theme === "custom" && <CustomEditor />}
      <Card title="Sidebar">
        <Row title="Show sidebar" hint="You can also toggle it from the top left corner.">
          <Toggle label="Show sidebar" on={sidebar} onChange={(v) => set({ sidebar: v })} />
        </Row>
        <Row title="Cached songs" hint="Show the cached songs shortcut in the sidebar.">
          {shortcut("cached", "Cached songs")}
        </Row>
        <Row title="Files on this device" hint="Show the local files shortcut in the sidebar.">
          {shortcut("local", "Files on this device")}
        </Row>
        <Row title="Only pinned playlists" hint="Right-click a playlist to pin it. You’ll always see Liked songs.">
          <Toggle label="Only pinned playlists" on={pinnedOnly} onChange={(sidebarPinnedOnly) => set({ sidebarPinnedOnly })} />
        </Row>
      </Card>
      <Card>
        <Row title="Snowfall" hint="Gentle snow drifting over Glint, on any appearance.">
          <Toggle on={snow} onChange={(v) => set({ snowfall: v })} />
        </Row>
      </Card>
    </>
  );
}

const CUSTOM_COLORS: { key: Exclude<keyof CustomTheme, "font" | "glow">; label: string; hint: string }[] = [
  { key: "bg", label: "Background", hint: "Behind everything" },
  { key: "panel", label: "Panels", hint: "Sidebar and side areas" },
  { key: "surface", label: "Cards", hint: "Player bar, dialogs and settings" },
  { key: "surface2", label: "Raised cards", hint: "Things on top of cards" },
  { key: "accent", label: "Accent", hint: "Highlights" },
  { key: "text", label: "Text", hint: "Titles and labels" },
];

function CustomEditor() {
  const custom = useSettings((s) => s.custom);
  const set = useSettings((s) => s.set);
  const [editing, setEditing] = useState<string | null>("bg");
  const patch = (p: Partial<CustomTheme>) => set({ custom: { ...custom, ...p } });
  const swatch = (color: string, key: string, label: string, onRemove?: () => void) => (
    <div key={key} className="group relative">
      <button
        onClick={() => setEditing(editing === key ? null : key)}
        aria-label={label}
        title={label}
        className={clsx(
          "size-9 rounded-xl ring-2 ring-offset-2 ring-offset-surface transition",
          editing === key ? "ring-white" : "ring-transparent hover:ring-white/30",
        )}
        style={{ background: color }}
      />
      {onRemove && (
        <button
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          className="absolute -right-1.5 -top-1.5 hidden size-5 place-items-center rounded-full bg-white text-black group-hover:grid"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  );
  const glowIndex = editing?.startsWith("glow:") ? Number(editing.slice(5)) : -1;
  const editingColor = glowIndex >= 0 ? custom.glow[glowIndex] : editing && editing in custom ? (custom[editing as keyof CustomTheme] as string) : null;

  return (
    <div className="mb-6 grid grid-cols-[minmax(0,1fr)_280px] gap-4 rounded-2xl bg-white/[0.035] p-5 ring-1 ring-inset ring-white/[0.05]">
      <div className="min-w-0 space-y-5">
        <div>
          <p className="mb-2 text-xs font-semibold text-white/45">Colors</p>
          <div className="space-y-1">
            {CUSTOM_COLORS.map((c) => (
              <button
                key={c.key}
                onClick={() => setEditing(c.key)}
                className={clsx(
                  "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition",
                  editing === c.key ? "bg-white/[0.08]" : "hover:bg-white/[0.04]",
                )}
              >
                <span className="size-7 shrink-0 rounded-lg ring-1 ring-inset ring-white/15" style={{ background: custom[c.key] }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{c.label}</span>
                  <span className="block text-xs text-white/45">{c.hint}</span>
                </span>
                <span className="font-mono text-xs uppercase text-white/45">{custom[c.key]}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-white/45">Glow colors</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {custom.glow.map((g, i) =>
              swatch(g, `glow:${i}`, `Glow color ${i + 1}`, () => (patch({ glow: custom.glow.filter((_, j) => j !== i) }), setEditing(null))),
            )}
            {custom.glow.length < 6 && (
              <button
                onClick={() => (patch({ glow: [...custom.glow, custom.accent] }), setEditing(`glow:${custom.glow.length}`))}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-sm font-semibold transition hover:bg-white/[0.1]"
              >
                <Plus className="size-4" /> Add color
              </button>
            )}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-white/45">Font</p>
          <div className="flex flex-wrap gap-2">
            {FONTS.map((f) => (
              <button
                key={f.name}
                onClick={() => patch({ font: f.name })}
                style={{ fontFamily: f.css }}
                className={clsx(
                  "h-9 rounded-xl px-3 text-sm transition",
                  custom.font === f.name ? "bg-white text-black" : "bg-white/[0.06] hover:bg-white/[0.1]",
                )}
              >
                {f.name}
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={() => (set({ custom: DEFAULT_CUSTOM }), setEditing("bg"))}
          className="flex h-9 items-center gap-2 rounded-xl bg-white/[0.06] px-3.5 text-sm font-semibold text-white/75 transition hover:bg-white/[0.1] hover:text-white"
        >
          <RotateCcw className="size-4" /> Reset to default
        </button>
      </div>
      <div>
        {editingColor ? (
          <ColorPicker
            value={editingColor}
            onChange={(hex) => (glowIndex >= 0 ? patch({ glow: custom.glow.map((g, j) => (j === glowIndex ? hex : g)) }) : patch({ [editing as string]: hex }))}
          />
        ) : (
          <p className="pt-2 text-sm text-white/45">Pick a color on the left to change it.</p>
        )}
      </div>
    </div>
  );
}

function PlaybackSection() {
  const s = useSettings();
  const [autoplay, setAuto] = useState(getAutoplay);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((d) => setDevices(d.filter((x) => x.kind === "audiooutput" && x.deviceId !== "default" && x.deviceId !== "communications")));
  }, []);
  return (
    <Card>
      <Row title="Autoplay similar tracks" hint="When your queue ends, keep playing songs with the same vibe.">
        <Toggle on={autoplay} onChange={(v) => (setAutoplay(v), setAuto(v))} />
      </Row>
      <Row title="Double-click on track" hint="What double-clicking a song does.">
        <Segmented
          value={s.doubleClick}
          onChange={(v) => s.set({ doubleClick: v })}
          options={[
            { value: "play", label: "Play instantly" },
            { value: "queue", label: "Add to queue" },
          ]}
        />
      </Row>
      <Row title="When Glint starts" hint="Pick up your last queue, or start empty.">
        <Segmented
          value={s.startEmpty ? "empty" : "resume"}
          onChange={(v) => s.set({ startEmpty: v === "empty" })}
          options={[
            { value: "resume", label: "Resume last queue" },
            { value: "empty", label: "Start empty" },
          ]}
        />
      </Row>
      <Row title="Intro when Glint opens" hint="Show the Glint intro animation when the app starts.">
        <Toggle on={s.welcome} onChange={(v) => s.set({ welcome: v })} />
      </Row>
      <Row title="Music taste" hint="Your genres, artists and favorite versions shape autoplay and My Wave.">
        <Small onClick={() => s.set({ tasteAsked: false })}>Redo setup</Small>
      </Row>
      <Row title="Play when Glint opens" hint="Keep listening to your last song, start something new you may like, or stay quiet.">
        <Segmented
          value={s.openPlay}
          onChange={(v) => s.set({ openPlay: v })}
          options={[
            { value: "last", label: "Last song" },
            { value: "new", label: "Something new" },
            { value: "off", label: "Off" },
          ]}
        />
      </Row>
      <Row title="Start Glint when your PC starts" hint="Opens Glint when you sign in to your computer (the installed app).">
        <Toggle on={s.openAtLogin} onChange={(v) => (s.set({ openAtLogin: v }), void window.glint?.autostart(v))} />
      </Row>
      <Row title="Audio output device" hint="Where Glint plays.">
        <Select
          value={s.outputDevice}
          onChange={(v) => (s.set({ outputDevice: v }), void setOutputDevice(v))}
          options={[{ value: "", label: "System default" }, ...devices.map((d) => ({ value: d.deviceId, label: d.label || "Output device" }))]}
        />
      </Row>
      <Row title="Pause on device change" hint="Pause when headphones are unplugged or the output changes.">
        <Toggle on={s.pauseOnDeviceChange} onChange={(v) => s.set({ pauseOnDeviceChange: v })} />
      </Row>
      <Row title="Find lyrics online" hint="LRCLIB first, Genius when it has none. Your .lrc files always win.">
        <Toggle on={s.onlineLyrics} onChange={s.setOnlineLyrics} />
      </Row>
      <Row
        icon={<EyeOff />}
        title="Hidden from recommendations"
        hint={
          s.hiddenSongs.length || s.hiddenArtists.length
            ? `${s.hiddenSongs.length} songs and ${s.hiddenArtists.length} artists won't show up in mixes, radio or My Wave.`
            : "Right-click a song and pick Don't recommend to keep it out of mixes, radio and My Wave."
        }
      >
        {(s.hiddenSongs.length > 0 || s.hiddenArtists.length > 0) && <Small onClick={() => s.set({ hiddenSongs: [], hiddenArtists: [] })}>Show again</Small>}
      </Row>
    </Card>
  );
}

function SoundSection() {
  const fx = useFx();
  const spatial = usePlayer((p) => p.spatial);
  return (
    <Card>
      <Row
        title="Equalizer"
        hint={
          fx.eqOn
            ? `On${fx.preset ? ` · ${fx.preset}` : " · custom"}. Tune it from the sound button in the player.`
            : "Off. Tune it from the sound button in the player."
        }
      >
        <Toggle on={fx.eqOn} onChange={(v) => useFx.setState({ eqOn: v })} />
      </Row>
      <Row title="3D audio" hint="The song circles your head. Best with headphones.">
        <Toggle on={spatial} onChange={() => toggleSpatial()} />
      </Row>
      <Row title="Reverb" hint="Atmospheric space and ambient depth.">
        <Toggle on={fx.reverb} onChange={(v) => useFx.setState({ reverb: v })} />
      </Row>
      <Row title="Speed & pitch" hint={`x${fx.speed.toFixed(2)} · ${fx.pitch > 0 ? "+" : ""}${fx.pitch.toFixed(1)} st${fx.link ? " · linked" : ""}`}>
        <Small onClick={() => useFx.setState({ speed: 1, pitch: 0 })}>Reset</Small>
      </Row>
      <Row title="Keep across tracks" hint="Keep speed and pitch for the next songs.">
        <Toggle on={fx.keep} onChange={(v) => useFx.setState({ keep: v })} />
      </Row>
    </Card>
  );
}

const SHORTCUTS: [string, string[]][] = [
  ["Play / Pause", ["Space"]],
  ["Next track", [MOD, "→"]],
  ["Previous track", [MOD, "←"]],
  ["Seek forward (+5 s)", ["→"]],
  ["Seek back (−5 s)", ["←"]],
  ["Volume up", ["↑"]],
  ["Volume down", ["↓"]],
  ["Mute / Unmute", ["M"]],
  ["Search", [MOD, "K"]],
  ["Queue", ["Q"]],
  ["Full player / lyrics", ["F"]],
  ["Back / Forward", [ALT, "← / →"]],
  ["Fine volume", ["Shift", "↑ / ↓"]],
  ["Full screen", ["F11"]],
];

function ShortcutsSection() {
  const step = useSettings((s) => s.volumeStep);
  const hotkeys = useSettings((s) => s.hotkeys);
  const set = useSettings((s) => s.set);
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-2">
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between rounded-2xl bg-white/[0.035] px-4 py-3 ring-1 ring-inset ring-white/[0.05]">
            <span className="text-sm font-semibold">{label}</span>
            <span className="flex gap-1">
              {keys.map((k) => (
                <kbd key={k} className="grid h-8 min-w-8 place-items-center rounded-lg bg-black/40 px-2 text-xs font-bold ring-1 ring-inset ring-white/10">
                  {k}
                </kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
      <Card title="Volume keys">
        <Row title="Volume step" hint="How much one press of ↑ / ↓ changes the volume.">
          <Segmented
            value={step}
            onChange={(v) => set({ volumeStep: v })}
            options={[0.01, 0.02, 0.05, 0.1].map((v) => ({ value: v, label: `${Math.round(v * 100)}%` }))}
          />
        </Row>
        <Row title="Bigger steps" hint={`Hold ${MOD} with ↑ / ↓ for double steps, or Shift for 1% at a time.`} />
      </Card>
      {window.glint && (
        <Card title="Anywhere on your computer">
          <Row title="Global shortcuts" hint="Ctrl + Alt + Space plays or pauses, ← / → skips, ↑ / ↓ changes the volume and M mutes, even while Glint is in the background.">
            <Toggle on={hotkeys} onChange={(v) => (set({ hotkeys: v }), window.glint?.hotkeys.set(v))} />
          </Row>
        </Card>
      )}
    </>
  );
}

function YoutubeSection() {
  const yt = useYoutube((s) => s.status);
  const { ytAskSignIn, ytQuality, set } = useSettings();
  return (
    <Card>
      <Row
        icon={yt.state === "signed-in" && yt.photo ? <img src={yt.photo} alt="" className="size-10 rounded-xl object-cover" /> : <Youtube />}
        title={yt.state === "signed-in" ? `Signed in${yt.name ? ` as ${yt.name}` : ""}` : "Not signed in"}
        hint={yt.state === "signed-in" ? "Glint can try your account if a song needs sign-in." : "Enter a short code on Google’s device page. Glint never sees your password."}
      >
        {yt.state === "signed-in" ? (
          <Small onClick={() => window.glint?.youtube?.signOut()}>Sign out</Small>
        ) : (
          <Small onClick={openYoutubeSignIn}>Sign in</Small>
        )}
      </Row>
      <Row title="Backup playback" hint="If a stream fails, Glint looks for the same recording on YouTube Music, SoundCloud and Audius." />
      <Row title="Ask to sign in" hint="Offer to sign in when a song you select needs your account. Autoplay continues without a prompt.">
        <Toggle on={ytAskSignIn} onChange={(v) => set({ ytAskSignIn: v })} />
      </Row>
      <Row title="Audio quality" hint="Data saver streams lighter audio and starts songs faster on slow connections.">
        <Segmented
          value={ytQuality}
          options={[
            { value: "high", label: "High" },
            { value: "saver", label: "Data saver" },
          ]}
          onChange={(v) => set({ ytQuality: v })}
        />
      </Row>
    </Card>
  );
}

function DiscordRow({ accounts = false }: { accounts?: boolean }) {
  const [on, setOn] = useState(discordOn);
  const [status, setStatus] = useState<DiscordStatus | null>(null);
  const [linked, setLinked] = useState<Pick<GateStatus, "user" | "verified" | "authorized"> | null>(null);
  const gate = window.glint?.gate;
  useEffect(() => {
    let alive = true;
    const read = () => window.glint?.discord?.status().then((s) => alive && setStatus(s)).catch(() => {});
    read();
    const timer = setInterval(read, 2000);
    const update = ({ user, verified, authorized }: GateStatus) => {
      if (alive) setLinked({ user, verified, authorized });
    };
    if (accounts) void gate?.status().then(update).catch(failed);
    const stop = accounts && gate?.onStatus(update);
    return () => {
      alive = false;
      clearInterval(timer);
      if (stop) stop();
    };
  }, [accounts, gate]);

  const clients = status?.accounts ?? [];
  const selected = clients.filter((a) => a.selected);
  const summary = !on ? "Off" : !clients.length ? "Open Discord on this computer" : selected.length ? selected.map((a) => `@${a.user}`).join(", ") : "No accounts selected";
  const choose = (ids: string[]) => {
    selectDiscordAccounts(ids);
    setStatus((s) => s && { ...s, accounts: s.accounts.map((a) => ({ ...a, selected: ids.includes(a.id) })) });
  };
  const disconnect = async (relink = false) => {
    await signOutDiscord();
    setOn(false);
    setStatus(null);
    setLinked(null);
    if (relink) await gate?.start();
  };
  const connected = linked?.verified || linked?.authorized;
  return (
    <>
      {accounts && gate && (
        <Row icon={<Gamepad2 />} title={linked?.user ? `Linked Discord · ${linked.user}` : "Discord account"}
          hint={connected ? "Signing out or switching clears the link on this device and stops activity sharing." : "Choose the account in your browser. Listening activity uses Discord on this computer."}>
          <div className="flex items-center gap-2">
            {(connected || on) && <Small onClick={() => void disconnect().catch(failed)}>Sign out</Small>}
            <Small onClick={() => void (connected ? disconnect(true) : gate.start()).catch(failed)}>{connected ? "Switch account" : "Link account"}</Small>
          </div>
        </Row>
      )}
      <Row icon={accounts ? undefined : <Gamepad2 />} title="Discord activity" hint={summary}>
        <Toggle on={on} onChange={(v) => (setDiscordOn(v), setOn(v))} />
      </Row>
      {accounts && on && (
        <>
          <Row title="Share listening activity" hint="Choose one or more accounts. Open each in a separate Discord desktop client. Refresh after switching accounts in Discord.">
            <Small onClick={() => { setStatus(null); refreshDiscord(); }}>Refresh</Small>
          </Row>
          {clients.map((account) => (
            <Row key={account.id} title={`@${account.user}`} hint={account.selected ? "Sharing enabled" : "Activity hidden"}>
              <div className="flex items-center gap-3">
                {clients.length > 1 && <Small onClick={() => choose([account.id])}>Only this account</Small>}
                <Toggle on={account.selected} onChange={(enable) => {
                  const ids = discordAccounts() ?? selected.map((a) => a.id);
                  choose(enable ? [...ids, account.id] : ids.filter((id) => id !== account.id));
                }} />
              </div>
            </Row>
          ))}
        </>
      )}
    </>
  );
}

const DISCORD_TOGGLES: { key: Exclude<keyof DiscordLook, "status">; title: string; hint: string }[] = [
  { key: "timeline", title: "Playback timeline", hint: "Show how far into the song you are." },
  { key: "artwork", title: "Track artwork", hint: "Use the song's cover instead of the Glint logo." },
  { key: "badge", title: "Glint badge", hint: "A small Glint logo on the corner of the cover." },
  { key: "paused", title: "Show when paused", hint: "Keep your status while paused instead of clearing it." },
  { key: "playButton", title: "Play on Glint button", hint: "Friends get a button that opens the song in their Glint." },
  { key: "getButton", title: "Get Glint button", hint: "Friends get a button to download Glint." },
];

function DiscordSection() {
  const { discord, set } = useSettings();
  const look = { ...DISCORD_LOOK, ...discord };
  const change = (patch: Partial<DiscordLook>) => set({ discord: { ...look, ...patch } });
  return (
    <Card>
      <DiscordRow accounts />
      <Row title="Status line" hint="What your Discord status shows next to your name.">
        <Segmented
          value={look.status}
          options={[
            { value: "title", label: "Song" },
            { value: "artist", label: "Artist" },
            { value: "app", label: "Glint" },
          ]}
          onChange={(v) => change({ status: v })}
        />
      </Row>
      {DISCORD_TOGGLES.map(({ key, title, hint }) => (
        <Row key={key} title={title} hint={hint}>
          <Toggle on={look[key]} onChange={(v) => change({ [key]: v })} />
        </Row>
      ))}
    </Card>
  );
}

const GB = 1024 ** 3;

function StorageSection() {
  const [st, setSt] = useState<CacheStats | null>(null);
  const liked = useLibrary((s) => s.liked.filter((id) => /^(yt:|sc:)/.test(id)).length);
  const refresh = () => window.glint?.cache?.stats().then(setSt);
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, []);
  if (!window.glint?.cache) return <p className="text-sm text-white/45">Storage settings need the Glint desktop app.</p>;
  if (!st) return null;
  const used = st.cache + st.downloads;
  const [num, unit] = fmtBytes(used).split(" ");
  const set = async (patch: Partial<CacheStats["settings"]>) => {
    await window.glint!.cache.set(patch);
    if ("downloadLiked" in patch) await syncDownloads(true);
    void refresh();
  };
  const songs = (bytes: number) => (bytes ? `About ${Math.round(bytes / (4.2 * 1024 ** 2)).toLocaleString()} songs` : "As much as fits");
  const share = (n: number) => (st.disk ? Math.max(n ? 1 : 0, (n / st.disk) * 100) : 0);
  const folder = (
    <button
      onClick={() => window.glint!.cache.open()}
      title="Open folder"
      className="grid size-8 place-items-center rounded-lg text-white/50 hover:bg-white/[0.08] hover:text-white"
    >
      <FolderOpen className="size-4" />
    </button>
  );
  return (
    <>
      <div className="mb-7">
        <div className="flex items-end justify-between">
          <p className="text-[40px] font-bold leading-none tracking-[-0.03em]">
            {num}
            <span className="ml-1.5 text-lg font-semibold text-white/50">{unit}</span>
          </p>
          {st.free > 0 && <p className="text-sm text-white/45">{fmtBytes(st.free)} free</p>}
        </div>
        <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="bg-white" style={{ width: `${share(st.downloads)}%` }} />
          <div className="bg-white/40" style={{ width: `${share(st.cache)}%` }} />
        </div>
        <div className="mt-2.5 flex gap-5 text-xs text-white/55">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-white" /> Downloads {fmtBytes(st.downloads)}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-white/40" /> Cache {fmtBytes(st.cache)}
          </span>
        </div>
      </div>

      <Card title="Downloads" action={folder}>
        <Row
          icon={<Heart />}
          title="Liked songs"
          hint={`${liked} songs · ${st.settings.downloadLiked ? `${st.downloadSongs} downloaded · new likes download too` : "keep them for offline listening"}`}
        >
          <Pill>{fmtBytes(st.downloads)}</Pill>
          <Toggle on={st.settings.downloadLiked} onChange={(v) => set({ downloadLiked: v })} />
        </Row>
        <Row icon={<HardDrive />} title="Music on this computer" hint="Files you added stay where they are; nothing is copied." />
        <Row title="Space for downloads" hint={`${songs(st.settings.maxDownloads)}. Downloading pauses when full.`}>
          <Segmented
            value={st.settings.maxDownloads}
            onChange={(v) => set({ maxDownloads: v })}
            options={[
              { value: 2 * GB, label: "2 GB" },
              { value: 5 * GB, label: "5 GB" },
              { value: 20 * GB, label: "20 GB" },
              { value: 0, label: "No limit" },
            ]}
          />
        </Row>
      </Card>

      <Card title="Cache" action={folder}>
        <Row icon={<Music4 />} title="Songs, lyrics and artwork" hint={`${st.cacheSongs} songs saved while you listen, so they start at once next time.`}>
          <Pill>{fmtBytes(st.cache)}</Pill>
          <Small
            onClick={async () => {
              await window.glint!.cache.clear(false);
              forgetLyricsCache();
              void refresh();
            }}
          >
            Clear
          </Small>
        </Row>
        <Row title="Maximum cache size" hint={`${songs(st.settings.maxCache)}. Oldest are removed first.`}>
          <Segmented
            value={st.settings.maxCache}
            onChange={(v) => set({ maxCache: v })}
            options={[
              { value: 1 * GB, label: "1 GB" },
              { value: 3 * GB, label: "3 GB" },
              { value: 10 * GB, label: "10 GB" },
              { value: 0, label: "No limit" },
            ]}
          />
        </Row>
        <Row icon={<Trash2 />} title="Remove everything" hint="Cache and downloads. Your library, likes and playlists stay.">
          <Small
            danger
            onClick={async () => {
              if (
                !(await askConfirm({
                  title: "Remove all cached and downloaded songs?",
                  body: "Your library, likes and playlists stay.",
                  action: "Remove",
                  danger: true,
                }))
              )
                return;
              await window.glint!.cache.clear(true);
              forgetLyricsCache();
              void refresh();
            }}
          >
            Remove
          </Small>
        </Row>
      </Card>
    </>
  );
}

function AboutSection() {
  const [info, setInfo] = useState<{ version: string; build: number; runtime: string; webview: string; data: string } | null>(null);
  const [checking, setChecking] = useState<"idle" | "busy" | "latest">("idle");
  useEffect(() => void window.glint?.appInfo().then(setInfo), []);
  const check = async () => {
    setChecking("busy");
    try {
      const update = await checkForUpdates(true);
      setChecking(update ? "idle" : "latest");
    } catch {
      setChecking("idle");
      notify("Couldn’t check for updates. Try again in a moment.");
    }
  };
  return (
    <>
      <div className="relative mb-6 overflow-hidden rounded-3xl bg-white/[0.035] p-7 ring-1 ring-inset ring-white/[0.05]">
        <GlintMark className="pointer-events-none absolute -right-10 -top-6 size-72 text-white/[0.04]" />
        <div className="flex items-start justify-between">
          <div>
            <GlintMark className="size-10 text-white" />
            <p className="mt-3 text-3xl font-bold tracking-[-0.03em]">Glint</p>
          </div>
          {info && (
            <span className="flex items-center gap-2 rounded-full bg-white/[0.08] px-3 py-1.5 text-sm font-bold">
              <span className="size-2 rounded-full bg-emerald-400" /> v{info.version}
              <span className="font-medium text-white/40">· {info.build > 0 ? `Build ${info.build}` : "Development"}</span>
            </span>
          )}
        </div>
        <p className="mt-10 max-w-md text-sm text-white/55">
          Every song, one app: YouTube Music, SoundCloud and your own files, lyrics, 3D audio and friends listening along.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Small onClick={check}>
            <span className="inline-flex items-center gap-2">
              <RefreshCw className={checking === "busy" ? "size-4 animate-spin" : "size-4"} />{" "}
              {checking === "latest" ? "You're up to date" : "Check for updates"}
            </span>
          </Small>
          <Small onClick={() => window.glint?.openDataFolder()}>
            <span className="inline-flex items-center gap-2">
              <FolderOpen className="size-4" /> Data folder
            </span>
          </Small>
        </div>
      </div>
      {info && (
        <Card>
          <Row title="Engine" hint={`WebView2 ${info.webview}`}>
            <Pill>{info.runtime}</Pill>
          </Row>
          <Row title="Data folder" hint={info.data} />
        </Card>
      )}
    </>
  );
}
