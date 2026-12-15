import { Check, Copy, Crown, Headphones, LogOut, Search, UserMinus, Users } from "lucide-react";
import { useState } from "react";
import { openAccount } from "../components/AccountDialog";
import { askConfirm } from "../components/ConfirmDialog";
import { Cover } from "../components/Cover";
import { useAccount } from "../lib/account";
import { partyAction, shareable, useParty } from "../lib/party";
import { usePlayer } from "../lib/player";
import { go } from "../lib/settings";

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:opacity-40";
const primary = button + " bg-accent text-black hover:brightness-110";
const secondary = button + " bg-white/[0.08] hover:bg-white/[0.14]";

export function Party() {
  const signedIn = useAccount((s) => !!s.token);
  const { room, pending, error } = useParty();
  const track = usePlayer((s) => s.current());
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState("");
  const hosting = room && room.owner === room.self;
  const owner = room?.members.find((m) => m.id === room.owner);
  const song = room?.playback?.track;

  async function confirm(action: "transfer" | "remove" | "end", target?: string) {
    const name = room?.members.find((m) => m.id === target)?.name;
    const prompt = action === "transfer"
      ? { title: "Make " + name + " the host?", body: "They’ll control playback and manage listeners. You’ll keep listening.", action: "Make host" }
      : action === "remove"
        ? { title: "Remove " + name + "?", body: "They won’t be able to rejoin this party.", action: "Remove", danger: true }
        : { title: "End the party for everyone?", action: "End party", danger: true };
    if (await askConfirm(prompt) && useParty.getState().room?.self === room?.self) await partyAction(action, target);
  }

  return (
    <div className="h-full overflow-y-auto px-5 pt-14 pb-12 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight">Listening party</h1>
        <p className="mt-2 text-sm text-muted">
          {hosting ? "You’re hosting. Play a song anywhere in Glint to share it." :
           room ? "Listening with @" + owner?.handle + ". Pause on your device and press play to catch up." :
           "Listen together in real time. One host picks the music and can pass control to anyone in the party."}
        </p>
        <section className="mt-6 rounded-3xl p-5 ring-1 ring-inset ring-line sm:p-7"
          style={{ background: "radial-gradient(ellipse at top right, color-mix(in srgb, var(--color-accent) 17%, transparent), transparent 80%), #ffffff06" }}>
          {!room ? <>
            <Users className="mb-5 size-9 text-accent" />
            <h2 className="text-xl font-bold">Start a party</h2>
            <p className="mt-1 mb-5 text-sm text-muted">Share your current song and whatever you play next from YouTube Music, SoundCloud or Glint.</p>
            {!signedIn ? <button className={primary} onClick={() => openAccount()}>Sign in to host or join</button> : <>
              <button className={primary} disabled={pending} onClick={() => void partyAction("create")}>Create party</button>
              <form className="mt-7 border-t border-line pt-6" onSubmit={(e) => { e.preventDefault(); void partyAction("join", code); }}>
                <label htmlFor="party-code" className="font-bold">Have an invite code?</label>
                <div className="mt-3 flex gap-2">
                  <input id="party-code" autoComplete="off" spellCheck={false} required pattern="[0-9A-F]{10}" placeholder="Enter code"
                    value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))}
                    className="min-w-0 flex-1 rounded-xl bg-black/30 px-4 font-mono tracking-widest ring-1 ring-line focus:ring-accent" />
                  <button className={secondary} disabled={pending || !/^[0-9A-F]{10}$/.test(code)}>Join</button>
                </div>
              </form>
            </>}
          </> : <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-muted">Invite code</p>
                <p className="mt-1 select-text font-mono text-2xl font-bold tracking-widest">{room.code}</p>
              </div>
              <button className={secondary} onClick={() => void navigator.clipboard.writeText(room.code).then(() => setCopied(room.code), () => setCopied("failed"))}>
                {copied === room.code ? <><Check className="size-4" /> Copied</> : <><Copy className="size-4" /> Copy code</>}
              </button>
            </div>
            {copied === "failed" && <p className="mt-2 text-sm">Select the code above to copy it manually.</p>}
            <div className="mt-6 flex items-center gap-4 border-t border-line pt-5">
              {song ? <Cover src={song.cover} className="size-14 shrink-0" rounded="rounded-xl" /> : <Headphones className="size-8 shrink-0 text-accent" />}
              <div className="min-w-0 flex-1">
                {song ? <>
                  <p className="text-xs font-semibold text-accent">{room.playback?.playing ? "Now playing" : "Paused"}</p>
                  <p className="truncate font-bold">{song.title}</p>
                  <p className="truncate text-sm text-muted">{song.artist}</p>
                </> : <p className="text-sm">{hosting && track && !shareable(track) ? "Only you can hear this source. Pick a YouTube Music, SoundCloud or Glint song." : "Waiting for the host to play a song."}</p>}
              </div>
              {hosting && <button className={primary} onClick={() => go({ page: "search" })}><Search className="size-4" /> Search</button>}
            </div>
          </>}
        </section>
        {error && <p className="mt-4 text-sm text-red-300" role="alert">{error}</p>}
        {room && <>
          <h2 className="mt-8 mb-2 text-lg font-bold">In the party · {room.members.length}</h2>
          {room.members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 border-b border-line py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{m.name}{m.id === room.self && " (you)"}</p>
                <p className="truncate text-xs text-muted">@{m.handle}</p>
              </div>
              {m.id === room.owner ? <span className="flex items-center gap-2 text-sm font-bold text-accent"><Crown className="size-4" /> Host</span> : hosting && <>
                <button className={secondary} disabled={pending} onClick={() => void confirm("transfer", m.id)}>Make host</button>
                <button aria-label={"Remove " + m.handle} className="rounded-lg p-2 text-muted hover:text-red-300" disabled={pending} onClick={() => void confirm("remove", m.id)}><UserMinus className="size-5" /></button>
              </>}
            </div>
          ))}
          <div className="mt-6 flex flex-wrap gap-3">
            <button className={secondary} disabled={pending} onClick={() => void partyAction("leave")}><LogOut className="size-4" /> Leave party</button>
            {hosting && <button className={button + " text-red-300 hover:bg-red-400/10"} disabled={pending} onClick={() => void confirm("end")}>End party</button>}
          </div>
          {hosting && room.members.length > 1 && <p className="mt-3 text-xs text-muted">Leaving passes control to the first remaining listener.</p>}
        </>}
      </div>
    </div>
  );
}
