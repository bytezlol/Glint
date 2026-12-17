# FAQ

**Is Glint free?**
Yes, and open source (MIT). There are no accounts or ads.

**Do I need a YouTube or SoundCloud account?**
No. Signing in to YouTube is optional and only needed for age-restricted songs.

**A song won't play.**
Glint tries your signed-in YouTube account when available and looks for the same recording on YouTube Music, SoundCloud and Audius. A match depends on the artist, title, version and available duration. Autoplay skips unavailable tracks. After three failures in a row it stops so you can retry without losing the rest of the queue.

**The lyrics are a little early or late.**
Open the timing button above the lyrics and nudge them, or use *Tap to sync* and click the line being sung. The fix is remembered for that song. If they're wrong entirely, use the flag button → *Wrong song* / *Wrong words* and Glint tries another version.

**Where are my songs and settings stored?**
In `%APPDATA%\glint`. See [Installation](Installation.md#where-your-data-lives).

**How much disk space does the cache use?**
At most what you set in *Settings → Storage* (3 GB by default). Downloads of liked songs have their own limit.

**Windows says the installer isn't safe.**
It isn't code-signed yet. Choose *More info → Run anyway*. You can also build it yourself ([Building](Building.md)).

**Discord doesn't show what I'm playing.**
Open Discord on your computer and enable activity sharing in Discord. In Glint, go to *Settings → Discord*, enable **Discord activity** and select the account. To share on several accounts, open each in a separate Discord desktop client and select each one. Click **Refresh** after switching accounts in Discord.

**How do I change my Discord account?**
In *Settings → Discord*, **Sign out** clears the link on this device and stops sharing. **Switch account** also opens Discord in your browser to link another account. You can then turn on activity for the desktop accounts you choose.

**Does Glint use a lot of CPU?**
No. While it plays minimized it uses a few percent of one core and draws nothing, and effects you don't use cost nothing.
