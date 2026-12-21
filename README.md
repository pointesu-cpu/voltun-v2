# Voltun

Discord bot for the Voltun community: avatar, music, moderation (ban / kick / timeout / DM),
word filter, and logs. Everything is a slash command, with a `/help` menu.

## 1. Create the bot (Discord Developer Portal)

1. https://discord.com/developers/applications -> **New Application** -> name it `Voltun`.
2. **Bot** tab -> **Reset Token** -> copy it (this is `DISCORD_TOKEN`).
3. Same tab, under **Privileged Gateway Intents**, turn ON:
   - **Server Members Intent**
   - **Message Content Intent** (needed for the word filter and deleted-message logs)
4. **OAuth2 -> URL Generator**: scopes `bot` and `applications.commands`.
   Permissions: View Channels, Send Messages, Embed Links, Manage Messages, Kick Members,
   Ban Members, Moderate Members, View Audit Log, Connect, Speak.
   Open the generated link and add the bot to your server.
5. In your server, drag the **Voltun role above** every role it should be able to moderate
   (Server Settings -> Roles), otherwise ban/kick/timeout will be refused.

## 2. Deploy on Railway

1. Put this folder in a GitHub repo (`.gitignore` keeps `.env`, `data` and `bin` out).
2. Railway -> **New Project -> Deploy from GitHub repo** -> pick it.
3. **Variables** tab: add `DISCORD_TOKEN` = your token.
4. **Keep your settings across restarts:** add a **Volume** mounted at `/data`, then add the
   variable `DATA_DIR` = `/data`. Without it, mod roles, log channel and word list reset on redeploy.
5. Deploy. The logs should say `Voltun is online as ...` and then `yt-dlp ready.`

Run locally instead: copy `.env.example` to `.env`, fill it in, then `npm install` and `npm start`.

## 3. First-time setup (in Discord)

| Command | What it does |
| --- | --- |
| `/modrole add @role` | That role can now use ban / kick / timeout / dm / filter. |
| `/modrole remove @role` | Takes it away. `/modrole list` shows all. |
| `/logchannel set #channel` | Logs go to that channel. `/logchannel off` stops them. |
| `/filter add word` | Messages containing it are deleted instantly. |

`/modrole` and `/logchannel` are Administrator-only. Administrators can always use the
moderator commands.

## Commands

- **General:** `/avatar [user]`, `/help` (menu)
- **Music:** `/play <name or link>`, `/pause`, `/resume`, `/skip`, `/stop`, `/queue`, `/volume`
  (plus buttons under the "Now playing" message)
- **Moderation (mod roles):** `/ban`, `/unban`, `/kick`, `/timeout <user> <10m|2h|1d>`, `/untimeout`,
  `/dm <user> <message> [anonymous]`
- **Filter (mod roles):** `/filter add|remove|list|test|modbypass`

Ban, kick and timeout also DM the person the reason (if their DMs are open).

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
kicks / timeouts, DMs sent with `/dm`, word-filter removals and word list changes.
Messages sent before the bot started show as "unknown content".

## Music notes

Music is powered by yt-dlp (downloaded automatically on first start). Type a song name or paste a
YouTube / SoundCloud link. Spotify links are not supported.

If `/play` shows an error like "Sign in to confirm you're not a bot", YouTube is blocking Railway's
servers. Fix: export `cookies.txt` (Netscape format) from a **throwaway** YouTube account and paste its
contents into a Railway variable called `YT_COOKIES`. Never use your main account.

The embed color is white. To change it, set `BRAND_COLOR` (hex, e.g. `7C5CFF`).
