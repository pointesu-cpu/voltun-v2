# Voltun

Discord bot for the Voltun community: **music** (Lavalink), **moderation** (warn / ban / kick / timeout / purge / slow mode / DM),
**anti-nuke**, **levels** with role rewards, **tickets**, **logs** (one channel per kind), word filter, and a **web dashboard** for moderators.

## 1. Create the bot (Discord Developer Portal)

1. https://discord.com/developers/applications -> **New Application** -> name it `Voltun`.
2. **Bot** tab -> **Reset Token** -> copy it (`DISCORD_TOKEN`).
3. Same tab, under **Privileged Gateway Intents**, turn ON **Server Members Intent** and **Message Content Intent**.
4. **OAuth2 -> URL Generator**: scopes `bot` and `applications.commands`.
   Permissions: View Channels, Send Messages, Embed Links, Attach Files, Manage Messages, Manage Channels, Manage Roles,
   Kick Members, Ban Members, Moderate Members, View Audit Log, Connect, Speak.
   Open the link and add the bot to your server.
5. In your server, drag the **Voltun role above** every role it should manage (Server Settings -> Roles).
   Anti-nuke and level rewards need Voltun above the roles they change.
6. **OAuth2 -> General**: copy **Client ID** and **Client Secret** (for the dashboard). Under **Redirects**, add
   `https://YOUR-BOT-URL/callback` (the value you use for `DASHBOARD_URL`, plus `/callback`).

## 2. Music server (Lavalink)

Music runs on a separate **Lavalink v4** server. The `lavalink/` folder in this project has its config.

1. In Railway, add a **new service** from the same repo. Set **Root Directory** to `lavalink`. Railway builds `lavalink/Dockerfile`.
2. Add the variable `LAVALINK_SERVER_PASSWORD` to that service (pick a long password). It overrides the one in `application.yml`.
3. Turn off the public domain for this service (it only needs private networking). Note its private host name, e.g. `lavalink.railway.internal`.
4. Check the youtube plugin version: `lavalink/application.yml` says `1.18.0`. Compare it with the newest tag at
   https://github.com/lavalink-devs/youtube-source/releases and update it if needed.
   The plugin needs Lavalink v4. Lavalink downloads it on start.
5. In the **bot** service, set `LAVALINK_HOST` (the private host name), `LAVALINK_PORT=2333`, and `LAVALINK_PASSWORD` (the same password).

If `/play` says the music server is offline, check the Lavalink service logs first. It should say the youtube plugin loaded.

## 3. Deploy the bot on Railway

1. Put this folder in a GitHub repo (`.gitignore` keeps `.env` and `data` out).
2. Railway -> **New service from the repo** (this is the bot service).
3. **Variables**: `DISCORD_TOKEN`, `DATA_DIR=/data`, the `LAVALINK_*` variables, and the dashboard variables below.
4. Add a **Volume** to the bot service mounted at `/data`. Without it, settings reset on every redeploy.
5. Under **Settings -> Networking**, generate a public domain. Put that URL in `DASHBOARD_URL` (with `https://`, no trailing slash).
6. Deploy. The logs should show `Voltun is online as ...`, `Lavalink node "main" is connected.` and `Dashboard running on port ...`.

Run it locally instead: copy `.env.example` to `.env`, fill it in, then `npm install` and `npm start`.

## 4. Dashboard

Open `DASHBOARD_URL` in a browser and log in with Discord. You see only the servers where you are an Administrator or have a mod role.
In a server you can change:

- **Log channels**: pick one channel for each kind of log (moderation, messages, members, voice, server, tickets).
- **Anti-nuke**: on/off, the limit, the time window, and the whitelist.
- **Levels**: on/off, the announcement channel, XP amounts, the cooldown, and role rewards per level.
- **Mod roles** and **tickets** (panel channel and ticket category, and post the panel).

## 5. First-time setup (in Discord)

| Command | What it does |
| --- | --- |
| `/modrole add @role` | That role can use the moderator commands and the dashboard. |
| `/logs set <kind> #channel` | Send one kind of log to a channel. `/logs list` shows all. |
| `/antinuke status` | Shows the anti-nuke settings. |
| `/levels on` then `/levelrole add 5 @role` | Turn levels on and give a role at level 5. |
| `/ticket setup` | Posts the "Open a ticket" panel in the current channel. |
| `/stay on` | (Join a voice channel first.) The bot sits there 24/7. |

## Commands

- **General:** `/avatar`, `/help`
- **Music:** `/play`, `/pause`, `/resume`, `/skip`, `/stop`, `/queue`, `/volume`, `/stay on|off`
- **Moderation (mod roles):** `/warn`, `/warnings`, `/ban`, `/unban`, `/kick`, `/timeout`, `/untimeout`, `/dm`, `/purge`, `/slowmode`
- **Anti-nuke (admins):** `/antinuke on|off|status`, `/antinuke whitelist add|remove|list`
- **Levels:** `/level`, `/leaderboard` (everyone); `/levels`, `/levelrole` (admins)
- **Tickets:** `/ticket setup` (admins), `/ticket close`
- **Filter (mod roles):** `/filter add|remove|list|test|modbypass`
- **Logs and setup (admins):** `/logs`, `/logchannel`, `/modrole`

### Anti-nuke

If one person does **3 mass actions in 60 seconds** (kicks, bans, channel deletes, role deletes), Voltun removes all their roles
and posts an alert in the moderation log. The owner, the bot, and whitelisted users are never punished.
Kicks and bans done with Voltun's own `/kick` and `/ban` count too, so whitelist moderators who do lots of them.

### Levels

Chatting gives 15–25 XP per message (once a minute). Time in voice gives 10 XP per minute, but only when at least two people
are in the channel and nobody is deafened. Level n needs 100 × n² XP.

### Logs

Each kind of log has its own channel. Anything you don't set falls back to the `/logchannel` channel.

### Word filter

Applies to everyone by default, including admins. Use `/filter modbypass enabled:True` to let moderators say filtered words.

## Troubleshooting

- **Dashboard login fails:** check that `DASHBOARD_URL/callback` is in the OAuth2 redirects exactly.
- **Anti-nuke can't remove roles:** move Voltun's role above the person's roles.
- **Ticket panel posting fails:** set the panel channel on the dashboard first, and check that Voltun can send messages there.
