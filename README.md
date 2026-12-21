# Voltun

Discord bot for the Voltun community: avatar, music, moderation (ban / kick / timeout),
word filter, and logs. White embed theme. All commands are slash commands.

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

1. Put this folder in a GitHub repo (the `.gitignore` keeps `.env` and `data` out).
2. Railway -> **New Project -> Deploy from GitHub repo** -> pick it.
3. **Variables** tab: add `DISCORD_TOKEN` = your token.
4. **Keep your settings across restarts** (important): in the service, add a **Volume**
   mounted at `/data`, then add the variable `DATA_DIR` = `/data`.
   Without a volume, Railway wipes the mod roles, log channel and word list on every redeploy.
5. Deploy. The logs should say `Voltun is online as ...`. Commands appear in your server
   within seconds (they are registered per server on startup).

Run locally instead: copy `.env.example` to `.env`, fill it in, then `npm install` and `npm start`.

## 3. First-time setup (in Discord)

| Command | What it does |
| --- | --- |
| `/modrole add @role` | That role can now use ban / kick / timeout / filter. |
| `/modrole remove @role` | Takes it away. `/modrole list` shows all. |
| `/logchannel set #channel` | Logs go to that channel. `/logchannel off` stops them. |
| `/filter add word` | Messages containing it are deleted instantly. |

`/modrole` and `/logchannel` are Administrator-only. Administrators can always use the
moderator commands, and moderators (and admins) are never hit by the word filter.

## Commands

- **General:** `/avatar [user]`, `/help`
- **Music:** `/play <name or link>`, `/pause`, `/resume`, `/skip`, `/stop`, `/queue`, `/volume`
- **Moderation (mod roles):** `/ban`, `/unban`, `/kick`, `/timeout <user> <10m|2h|1d>`, `/untimeout`
- **Filter (mod roles):** `/filter add <word> [exact]`, `/filter remove`, `/filter list`

### About the word filter

- It ignores capitals, accents, repeated letters (`fuuuck`) and swaps like `a$$`.
- By default a word is caught anywhere, even inside another word. For short words that
  appear in normal words (like `ass` inside `class`), use `/filter add ass exact:True`
  so only the whole word is caught.
- It cannot catch every trick (spaced-out letters, other symbols). Treat it as a strong first layer.

### What gets logged (in your log channel)

Deleted messages (with text, author, attachments, and who deleted it when Discord's audit
log shows it), edited messages, bans / unbans / kicks / timeouts, word-filter removals,
and changes to the word list. Messages sent before the bot started can't be recovered, so
those show as "unknown content".

## Music notes

Music uses YouTube search/links plus SoundCloud, and Spotify links (matched to YouTube).
YouTube sometimes blocks traffic from cloud servers like Railway. If `/play` starts failing:
update the packages (`npm update`), and if that doesn't help, set `YT_COOKIE` in Railway
Variables to a cookie string from a throwaway YouTube account (never your main account).
