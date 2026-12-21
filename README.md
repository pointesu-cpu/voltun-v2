# Voltun

Discord bot for the Voltun community: avatar, music (Lavalink), moderation (warn / ban / kick /
timeout / purge / slow mode / DM), word filter, and logs. Everything is a slash command, with a `/help` menu.

## 1. Create the bot (Discord Developer Portal)

1. https://discord.com/developers/applications -> **New Application** -> name it `Voltun`.
2. **Bot** tab -> **Reset Token** -> copy it (this is `DISCORD_TOKEN`).
3. Same tab, under **Privileged Gateway Intents**, turn ON:
   - **Server Members Intent**
   - **Message Content Intent** (needed for the word filter and deleted-message logs)
4. **OAuth2 -> URL Generator**: scopes `bot` and `applications.commands`.
   Permissions: View Channels, Send Messages, Embed Links, Manage Messages, Manage Channels,
   Kick Members, Ban Members, Moderate Members, View Audit Log, Connect, Speak.
   Open the generated link and add the bot to your server.
5. In your server, drag the **Voltun role above** every role it should be able to moderate
   (Server Settings -> Roles), otherwise ban/kick/timeout will be refused.

## 2. Music server (Lavalink)

Music no longer uses yt-dlp. Audio and search run on a **Lavalink v4** server, which is a separate
Java app you run next to the bot.

- Run Lavalink v4 (image `ghcr.io/lavalink-devs/lavalink:4`) as its own Railway service, or on any host.
  Give it a `password` and port `2333` in its `application.yml`.
- **YouTube search needs a plugin.** Lavalink v4 does not search YouTube on its own. Add the
  `youtube-source` (or `LavaSrc`) plugin to Lavalink, as described in its docs, then check it loads.
- Keep the Lavalink service private if you can. The bot connects to it over the Railway private network.
- Then set the bot variables `LAVALINK_HOST`, `LAVALINK_PORT`, `LAVALINK_PASSWORD` (and `LAVALINK_SECURE=true` only for HTTPS).

If these variables are missing, the bot still starts, but music commands say music is not set up.

## 3. Deploy on Railway

1. Put this folder in a GitHub repo (`.gitignore` keeps `.env` and `data` out).
2. Railway -> **New Project -> Deploy from GitHub repo** -> pick it.
3. **Variables** tab: add `DISCORD_TOKEN`, plus the `LAVALINK_*` variables from section 2.
4. **Keep your settings across restarts:** add a **Volume** mounted at `/data`, then add the
   variable `DATA_DIR` = `/data`. Without it, mod roles, log channel, word list, warnings and `/stay` reset on redeploy.
5. Deploy. The logs should say `Voltun is online as ...` and then `Lavalink node "main" is connected.`

Run locally instead: copy `.env.example` to `.env`, fill it in, then run `npm install` and `npm start`.
After this update, run `npm install` once so the new dependency (`shoukaku`) is installed and the old ones are removed.

## 4. First-time setup (in Discord)

| Command | What it does |
| --- | --- |
| `/modrole add @role` | That role can now use the moderator commands. |
| `/modrole remove @role` | Takes it away. `/modrole list` shows all. |
| `/logchannel set #channel` | Logs go to that channel. `/logchannel off` stops them. |
| `/filter add word` | Messages containing it are deleted instantly. |
| `/stay on` | (Join a voice channel first.) The bot sits in that channel 24/7. |

`/modrole` and `/logchannel` are Administrator-only. Administrators can always use the
moderator commands.

## Commands

- **General:** `/avatar [user]`, `/help` (menu)
- **Music:** `/play <name or link>`, `/pause`, `/resume`, `/skip`, `/stop`, `/queue`, `/volume`, `/stay on|off`
  (plus buttons under the "Now playing" card)
- **Moderation (mod roles):** `/warn`, `/warnings`, `/ban`, `/unban`, `/kick`, `/timeout <user> <10m|2h|1d>`,
  `/untimeout`, `/dm <user> <message> [anonymous]`, `/purge <amount> [user]`, `/slowmode <seconds>`
- **Filter (mod roles):** `/filter add|remove|list|test|modbypass`

Warn, ban, kick and timeout also DM the person the reason (if their DMs are open).

### 24/7 voice (`/stay`)

- Join the voice channel you want, then run `/stay on`. The bot joins and stays.
- It rejoins on its own after a restart, and if someone kicks it or moves it out of voice.
- `/stop` clears the music but keeps the bot in voice while `/stay` is on. `/stay off` makes it leave.
- Without `/stay`, the bot leaves after 2 minutes with an empty queue.

### Word filter

- It applies to **everyone by default, including admins** (so you can test it with your own
  account). Use `/filter modbypass enabled:True` if you want moderators to be allowed to say those words.
- Use `/filter test text:...` to check what would be caught.
- It ignores capitals, accents, repeated letters (`fuuuck`) and swaps like `a$$`.
  Edited messages are checked too.
- By default a word is caught anywhere, even inside other words. For short words that appear
  in normal words (like `ass` in `class`), use `/filter add ass exact:True`.
- Voltun needs **Manage Messages** in the channel. If it doesn't have it, it warns you in the log channel.

### Logs

Deleted messages (text, author, attachments, who deleted it), edited messages, bans / unbans /
kicks / timeouts / warnings, purges, slow mode changes, DMs sent with `/dm`, word-filter removals and
word list changes. Messages sent before the bot started show as "unknown content".

The embed color is white. To change it, set `BRAND_COLOR` (hex, e.g. `7C5CFF`).
