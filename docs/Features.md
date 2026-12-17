# Features

## Listening

- **Search** (`Ctrl+K` anywhere): songs, artists, albums and playlists from YouTube Music and SoundCloud, interleaved so neither drowns the other. Paste a YouTube, YouTube Music or SoundCloud link to open it directly.
- **Search by lyrics**: type a line of a song you heard (four words or more) and Glint looks it up in Genius' lyrics index, then matches the result to a playable song. It shows up first as *Found by lyrics*.
- **Pages**: artists (every song, album and single), albums and playlists, with play counts and monthly listeners.
- With **Autoplay similar tracks** on, picking a song in Search or Recent searches starts a radio based on that song. Glint ranks related tracks using your likes, playlists, listening history and Music taste settings.
- **Repeat** stays on when a song ends naturally. Skipping to another song turns it off.
- **Backup playback** checks YouTube Music, SoundCloud and Audius for a matching recording when a stream fails. Glint skips previews and checks the artist, title, edits and duration before playing an alternative.

## Listening parties

Sign in, open **Party** on desktop or **Listening party** on mobile Home, and choose **Create party**. Share the ten-character invite code privately. Up to 30 people can be in a party, including the host.

- Play a song from YouTube Music, SoundCloud or Glint. Each listener streams it on their device. Local files and live radio stay on the host’s device.
- Listeners can change their own volume or pause locally. Pressing play catches up with the host. Leaving restores the listener’s previous queue, paused.
- Use **Make host** to pass control of the current song and future picks. Only the host can remove a listener or choose **End party**. A removed listener cannot rejoin that party.
- If the host leaves or loses their connection for about 40 seconds, the first remaining listener becomes host. The last person leaving closes the party.

## Home

- A hero with what you played last and the albums, playlists and artists you come back to.
- **My Wave** finds new songs using your playlists, likes, listening history and music taste. Choose **Familiar** for more songs by artists you know or **Fresh** for more new artists. With autoplay enabled, Glint looks for more discoveries as the queue runs low.
- **Picked for you**: new songs from the last few artists you played.
- **Because you played …**: songs like your latest one.
- **From your searches**: songs from what you searched for lately.
- **More by …**: your most played artist's songs you haven't heard yet.
- **Jump back in**, **Your top artists**, **Recently played**.

## Now playing and lyrics

- Full-screen view with the cover, an audio-reactive glow and **synced lyrics**.
- Lyrics come from a `.lrc` file next to your song, else [LRCLIB](https://lrclib.net), else Genius (words only, spread over the song).
- **Music videos** are often longer than the song (a scene before it, a break in the middle). Glint finds the plain song, compares how both sound over time and moves every line to where it's sung in the video.
- Output latency (Bluetooth headphones) is taken into account, so lines light up with the voice.
- Lines early or late anyway? Nudge them, or click the line being sung (*Tap to sync*).
- **Lyric cards**: pick up to 8 lines and save or copy a picture of them.

## Sound

- **Equalizer** with 10 bands and presets (Hi-Fi, Bass, Vocal, Laptop…).
- **Speed and pitch**, linked (vinyl) or independent.
- **Reverb** and **3D audio**: the song circles your head (HRTF; best with headphones).
- Effects only run while they're on, so they cost nothing otherwise.

## Library

- Add **files or folders** (MP3, FLAC, M4A, AAC, OGG, Opus, WAV, WebM), or drop them on the window. Tags, cover art (embedded, or `cover.jpg` / `folder.jpg`) and lengths are read automatically; albums group themselves. Files stay where they are.
- **Liked songs**, your own **playlists** (cover, banner, colours, fonts) and history.
- **Smart shuffle** (click shuffle twice): each song flows from the last (genre, artist, era), no artist twice in a row, and a recommended song every few tracks.

## Offline

- Every song you play is cached on disk, so replays and the next song start instantly. The oldest go past the size limit (Settings → Storage).
- **Download liked songs** keeps them for offline listening, with their own limit.

## Windows and Discord

- **Taskbar buttons** in the preview: Like, Previous, Play/Pause, Next. Media keys work too.
- **Start with Windows** and a **welcome back** screen that starts a song picked from your recent listening (both can be turned off in Settings → Playback).
- **Discord** shows the song, artist, cover and progress bar. Friends can open the song with *Play on Glint*. In *Settings → Discord*, sign out or switch your linked account, or select multiple open desktop accounts to share activity.
- While Glint is minimized, playback and party synchronization continue in the background.

## Sharing

- Share a song or playlist: Glint makes a page with Open Graph tags (link previews), a 30-second preview player and an embeddable card (`<iframe>`). *Save on Glint* / *Play on Glint* open it in the app.

## YouTube account (optional)

- Sign in the way a TV does: Glint shows a code, you enter it at youtube.com/activate. Needed only for age-restricted songs.
