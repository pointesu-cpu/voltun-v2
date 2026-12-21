// Web dashboard for moderators. Log in with Discord; you only see servers where you are an Administrator or a mod role.
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const { isMod, LOG_CATEGORIES } = require('./utils');
const tickets = require('./tickets');

const API = 'https://discord.com/api/v10';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, min, max, def) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

const CSS = `
:root{--bg:#0f1117;--card:#171a23;--line:#262a36;--text:#e7e9ee;--muted:#8b90a0;--acc:#7c5cff;--danger:#ed4245;--ok:#2f6b44}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,sans-serif}
header{display:flex;justify-content:space-between;align-items:center;padding:14px 24px;border-bottom:1px solid var(--line)}
.brand{color:var(--text);font-weight:700;text-decoration:none;font-size:18px}
.who{color:var(--muted);font-size:14px;display:flex;align-items:center;gap:8px}.av{width:28px;height:28px;border-radius:50%}
main{max-width:1000px;margin:0 auto;padding:24px}
h1{font-size:22px;margin:0 0 16px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:16px}
.card h2{margin:0 0 4px;font-size:17px}.muted{color:var(--muted);font-size:13px}
label{display:block;margin:12px 0 4px;font-size:13px;color:var(--muted)}
select,input,textarea{width:100%;background:#0c0e14;color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit}
textarea{min-height:70px}
button,.btn{background:var(--acc);color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;font-weight:600;font:inherit;text-decoration:none;display:inline-block;margin-top:12px}
button.danger{background:var(--danger)}button.link{background:none;color:var(--muted);padding:0;margin:0;font-weight:400}
.row{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}.row>*{flex:1;min-width:130px}
.item{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
.item form{margin:0}.item button{margin:0;padding:4px 10px}
.notice{background:#1d3324;border:1px solid var(--ok);padding:10px 14px;border-radius:10px;margin-bottom:16px}
.error{background:#3a1d1f;border:1px solid var(--danger);padding:10px 14px;border-radius:10px;margin-bottom:16px}
.toggle{display:flex;align-items:center;gap:10px;margin-top:12px}.toggle input{width:auto}
`;

function layout(title, body, user) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Voltun</title><style>${CSS}</style></head><body>
<header><a class="brand" href="/dashboard">⚡ Voltun</a>${
    user
      ? `<span class="who">${user.avatar ? `<img class="av" src="https://cdn.discordapp.com/avatars/${esc(user.id)}/${esc(user.avatar)}.png?size=64" alt="">` : ''}${esc(user.name)} · <form method="post" action="/logout" style="display:inline"><button class="link">Log out</button></form></span>`
      : ''
  }</header><main>${body}</main></body></html>`;
}

const notice = (q) => (q.saved ? `<div class="notice">Saved: ${esc(q.saved)}</div>` : '') + (q.err ? `<div class="error">${esc(q.err)}</div>` : '');

function channelSelect(name, guild, selected, kind = 'text', blank = 'Off') {
  const types =
    kind === 'category'
      ? [ChannelType.GuildCategory]
      : [ChannelType.GuildText, ChannelType.GuildAnnouncement];
  const chans = guild.channels.cache.filter((c) => types.includes(c.type)).sort((a, b) => a.position - b.position);
  const opts = [`<option value="">${esc(blank)}</option>`]
    .concat([...chans.values()].map((c) => `<option value="${c.id}"${String(c.id) === String(selected || '') ? ' selected' : ''}>${esc(kind === 'category' ? c.name : '#' + c.name)}</option>`))
    .join('');
  return `<select name="${name}">${opts}</select>`;
}

function roleSelect(name, guild, exclude = [], selected = null, blank = 'Choose a role…') {
  const roles = guild.roles.cache
    .filter((r) => r.id !== guild.id && !r.managed && !exclude.includes(r.id))
    .sort((a, b) => b.position - a.position);
  return `<select name="${name}"><option value="">${esc(blank)}</option>${[...roles.values()]
    .map((r) => `<option value="${r.id}"${r.id === selected ? ' selected' : ''}>@${esc(r.name)}</option>`)
    .join('')}</select>`;
}

function start(client) {
  const { DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DASHBOARD_URL, SESSION_SECRET } = process.env;
  if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET || !DASHBOARD_URL) {
    console.log('Dashboard is off. Set DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and DASHBOARD_URL to turn it on.');
    return;
  }
  const redirect = `${DASHBOARD_URL.replace(/\/$/, '')}/callback`;
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.urlencoded({ extended: false }));
  app.use(
    session({
      secret: SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', secure: DASHBOARD_URL.startsWith('https'), maxAge: 7 * 24 * 3600 * 1000 },
    }),
  );

  const csrfToken = (req) => (req.session.csrf ??= crypto.randomBytes(16).toString('hex'));

  app.get('/', (req, res) => res.redirect('/dashboard'));

  app.get('/login', (req, res) => {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.state = state;
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      redirect_uri: redirect,
      response_type: 'code',
      scope: 'identify guilds',
      state,
    }).toString();
    res.redirect(url.toString());
  });

  app.get('/callback', async (req, res) => {
    try {
      if (!req.query.code || req.query.state !== req.session.state) return res.status(400).send('Login expired. Go to /login again.');
      const tok = await fetch(`${API}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: DISCORD_CLIENT_ID,
          client_secret: DISCORD_CLIENT_SECRET,
          grant_type: 'authorization_code',
          code: req.query.code,
          redirect_uri: redirect,
        }),
      }).then((r) => r.json());
      if (!tok.access_token) throw new Error('No access token from Discord');
      const auth = { Authorization: `Bearer ${tok.access_token}` };
      const me = await fetch(`${API}/users/@me`, { headers: auth }).then((r) => r.json());
      const guilds = await fetch(`${API}/users/@me/guilds`, { headers: auth }).then((r) => r.json());
      req.session.user = { id: me.id, name: me.global_name || me.username, avatar: me.avatar };
      req.session.guilds = Array.isArray(guilds) ? guilds.map((g) => g.id) : [];
      req.session.state = null;
      res.redirect('/dashboard');
    } catch (e) {
      console.error('Dashboard login failed:', e.message);
      res.status(500).send('Login failed. Try again.');
    }
  });

  app.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

  // Only logged-in moderators of a server the bot is in
  async function guildAccess(req, res, next) {
    if (!req.session.user) return res.redirect('/login');
    const guild = client.guilds.cache.get(req.params.id);
    if (!guild || !(req.session.guilds || []).includes(guild.id))
      return res.status(404).send(layout('Not found', '<h1>Server not found</h1><p class="muted">Either the bot is not in it, or you are not in it.</p>', req.session.user));
    const member = await guild.members.fetch(req.session.user.id).catch(() => null);
    if (!isMod(member))
      return res.status(403).send(layout('No access', '<h1>Moderators only</h1><p class="muted">You need Administrator or a mod role here.</p>', req.session.user));
    if (req.method === 'POST' && req.body._csrf !== req.session.csrf) return res.status(403).send('Form expired. Go back and try again.');
    req.guild = guild;
    next();
  }

  app.get('/dashboard', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    const mine = [];
    for (const id of req.session.guilds || []) {
      const g = client.guilds.cache.get(id);
      if (!g) continue;
      const m = await g.members.fetch(req.session.user.id).catch(() => null);
      if (isMod(m)) mine.push(g);
    }
    const cards = mine.length
      ? mine
          .map((g) => {
            const icon = g.iconURL({ size: 128 });
            return `<a class="card" style="text-decoration:none;color:inherit;display:block" href="/guild/${g.id}">
              ${icon ? `<img src="${esc(icon)}" width="48" height="48" style="border-radius:12px">` : ''}
              <h2>${esc(g.name)}</h2><div class="muted">${g.memberCount} members</div></a>`;
          })
          .join('')
      : '<p class="muted">You are not a moderator in any server the bot is in.</p>';
    res.send(layout('Servers', `<h1>Your servers</h1><div class="grid">${cards}</div>`, req.session.user));
  });

  app.get('/guild/:id', guildAccess, (req, res) => {
    const g = req.guild;
    const cfg = store.guild(g.id);
    const csrf = csrfToken(req);
    const hidden = `<input type="hidden" name="_csrf" value="${csrf}">`;
    const logRows = Object.entries(LOG_CATEGORIES)
      .map(([key, label]) => `<label>${esc(label)}</label>${channelSelect(`log_${key}`, g, cfg.logs[key])}`)
      .join('');
    const rewards = Object.entries(cfg.levels.rewards)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(
        ([lvl, roleId]) => `<div class="item"><span>Level <b>${esc(lvl)}</b> → <span class="muted">${esc(g.roles.cache.get(roleId)?.name || 'deleted role')}</span></span>
        <form method="post" action="/guild/${g.id}/levels/reward/delete">${hidden}<input type="hidden" name="level" value="${esc(lvl)}"><button class="danger">Remove</button></form></div>`,
      )
      .join('') || '<p class="muted">No level rewards yet.</p>';
    const modRoles = cfg.modRoles
      .map((id) => {
        const r = g.roles.cache.get(id);
        return `<div class="item"><span>@${esc(r?.name || 'deleted role')}</span>
        <form method="post" action="/guild/${g.id}/modroles/remove">${hidden}<input type="hidden" name="role" value="${esc(id)}"><button class="danger">Remove</button></form></div>`;
      })
      .join('') || '<p class="muted">No mod roles yet. Admins can always use mod commands.</p>';

    const body = `
      <h1>${esc(g.name)}</h1>${notice(req.query)}
      <div class="grid">
        <form class="card" method="post" action="/guild/${g.id}/logs">${hidden}
          <h2>📋 Log channels</h2><p class="muted">Pick a channel for each kind of log. "Off" stops that log.</p>
          ${logRows}<button>Save logs</button></form>

        <form class="card" method="post" action="/guild/${g.id}/antinuke">${hidden}
          <h2>🚨 Anti-nuke</h2><p class="muted">If one person does too many kicks, bans, or deletes in the time window, all their roles are removed.</p>
          <div class="toggle"><input type="checkbox" name="enabled" value="on" id="an" ${cfg.antiNuke.enabled ? 'checked' : ''}><label for="an" style="margin:0;color:var(--text)">Anti-nuke on</label></div>
          <label>Actions allowed in the window</label><input type="number" name="limit" min="2" max="20" value="${cfg.antiNuke.limit}">
          <label>Window (seconds)</label><input type="number" name="windowSec" min="10" max="600" value="${cfg.antiNuke.windowSec}">
          <label>Whitelist (user IDs, separated by spaces or commas)</label><textarea name="whitelist">${esc(cfg.antiNuke.whitelist.join(' '))}</textarea>
          <button>Save anti-nuke</button></form>

        <form class="card" method="post" action="/guild/${g.id}/levels">${hidden}
          <h2>⬆️ Levels</h2><p class="muted">Text messages and time in voice give XP. Level n needs 100 × n² XP.</p>
          <div class="toggle"><input type="checkbox" name="enabled" value="on" id="lv" ${cfg.levels.enabled ? 'checked' : ''}><label for="lv" style="margin:0;color:var(--text)">Levels on</label></div>
          <label>Level-up announcements</label>${channelSelect('channel', g, cfg.levels.channel, 'text', 'Same channel as the message')}
          <div class="row"><div><label>XP per message (min)</label><input type="number" name="textMin" min="1" max="100" value="${cfg.levels.textMin}"></div>
          <div><label>XP per message (max)</label><input type="number" name="textMax" min="1" max="200" value="${cfg.levels.textMax}"></div></div>
          <div class="row"><div><label>XP per minute in voice</label><input type="number" name="voiceXp" min="0" max="100" value="${cfg.levels.voiceXp}"></div>
          <div><label>Message cooldown (seconds)</label><input type="number" name="cooldownSec" min="5" max="3600" value="${cfg.levels.cooldownSec}"></div></div>
          <button>Save levels</button></form>

        <form class="card" method="post" action="/guild/${g.id}/welcome">${hidden}
          <h2>👋 Welcome messages</h2><p class="muted">Posted when someone joins. Use {user}, {name}, {server} and {count}.</p>
          <label>Welcome channel</label>${channelSelect('channel', g, cfg.welcome.channel, 'text', 'Off')}
          <label>Message</label><textarea name="message" placeholder="Welcome {user} to {server}!">${esc(cfg.welcome.message || '')}</textarea>
          <button>Save welcome</button></form>

        <form class="card" method="post" action="/guild/${g.id}/autorole">${hidden}
          <h2>🎭 Auto role</h2><p class="muted">Given to everyone when they join.</p>
          <label>Role</label>${roleSelect('role', g, [], cfg.autoRole, 'No auto role')}
          <button>Save auto role</button></form>

        <div class="card">
          <h2>🏅 Level rewards</h2><p class="muted">Give a role when someone reaches a level.</p>
          ${rewards}
          <form method="post" action="/guild/${g.id}/levels/reward" style="margin-top:12px">${hidden}
            <div class="row"><div><label>Level</label><input type="number" name="level" min="1" max="500" required></div>
            <div>${roleSelect('role', g)}</div></div><button>Add reward</button></form>
        </div>

        <div class="card">
          <h2>🛡️ Mod roles</h2><p class="muted">Members with these roles can use moderator commands and this dashboard.</p>
          ${modRoles}
          <form method="post" action="/guild/${g.id}/modroles/add" style="margin-top:12px">${hidden}
            <div class="row"><div>${roleSelect('role', g, cfg.modRoles)}</div></div><button>Add mod role</button></form>
        </div>

        <form class="card" method="post" action="/guild/${g.id}/tickets">${hidden}
          <h2>🎫 Tickets</h2><p class="muted">The panel is where people press "Open a ticket". Tickets are created in the category you pick.</p>
          <label>Panel channel</label>${channelSelect('panelChannel', g, cfg.tickets.panelChannel, 'text', 'Not set')}
          <label>Ticket category (optional)</label>${channelSelect('category', g, cfg.tickets.category, 'category', 'No category')}
          <button>Save tickets</button></form>
        <form class="card" method="post" action="/guild/${g.id}/tickets/post">${hidden}
          <h2>Post the ticket panel</h2><p class="muted">Posts (or reposts) the panel in the panel channel. Save tickets first.</p>
          <button>Post panel</button></form>
      </div>`;
    res.send(layout(g.name, body, req.session.user));
  });

  const done = (res, id, section) => res.redirect(`/guild/${id}?saved=${encodeURIComponent(section)}`);
  const validChannel = (guild, id) => (id && guild.channels.cache.has(id) ? id : null);

  app.post('/guild/:id/logs', guildAccess, (req, res) => {
    const cfg = store.guild(req.guild.id);
    for (const key of Object.keys(LOG_CATEGORIES)) cfg.logs[key] = validChannel(req.guild, req.body[`log_${key}`]);
    store.save();
    done(res, req.guild.id, 'log channels');
  });

  app.post('/guild/:id/antinuke', guildAccess, (req, res) => {
    const a = store.guild(req.guild.id).antiNuke;
    a.enabled = req.body.enabled === 'on';
    a.limit = clamp(req.body.limit, 2, 20, 3);
    a.windowSec = clamp(req.body.windowSec, 10, 600, 60);
    a.whitelist = [...new Set(String(req.body.whitelist || '').match(/\d{15,25}/g) || [])];
    store.save();
    done(res, req.guild.id, 'anti-nuke');
  });

  app.post('/guild/:id/levels', guildAccess, (req, res) => {
    const l = store.guild(req.guild.id).levels;
    l.enabled = req.body.enabled === 'on';
    l.channel = validChannel(req.guild, req.body.channel);
    l.textMin = clamp(req.body.textMin, 1, 100, 15);
    l.textMax = Math.max(l.textMin, clamp(req.body.textMax, 1, 200, 25));
    l.voiceXp = clamp(req.body.voiceXp, 0, 100, 10);
    l.cooldownSec = clamp(req.body.cooldownSec, 5, 3600, 60);
    store.save();
    done(res, req.guild.id, 'levels');
  });

  app.post('/guild/:id/levels/reward', guildAccess, (req, res) => {
    const level = clamp(req.body.level, 1, 500, 0);
    const role = req.guild.roles.cache.get(req.body.role);
    if (!level || !role) return res.redirect(`/guild/${req.guild.id}?err=${encodeURIComponent('Pick a level and a role.')}`);
    store.guild(req.guild.id).levels.rewards[String(level)] = role.id;
    store.save();
    done(res, req.guild.id, 'level reward');
  });

  app.post('/guild/:id/levels/reward/delete', guildAccess, (req, res) => {
    delete store.guild(req.guild.id).levels.rewards[String(req.body.level)];
    store.save();
    done(res, req.guild.id, 'level reward removed');
  });

  app.post('/guild/:id/modroles/add', guildAccess, (req, res) => {
    const role = req.guild.roles.cache.get(req.body.role);
    if (!role) return res.redirect(`/guild/${req.guild.id}?err=${encodeURIComponent('Pick a role.')}`);
    const cfg = store.guild(req.guild.id);
    if (!cfg.modRoles.includes(role.id)) cfg.modRoles.push(role.id);
    store.save();
    done(res, req.guild.id, 'mod roles');
  });

  app.post('/guild/:id/modroles/remove', guildAccess, (req, res) => {
    const cfg = store.guild(req.guild.id);
    cfg.modRoles = cfg.modRoles.filter((id) => id !== req.body.role);
    store.save();
    done(res, req.guild.id, 'mod roles');
  });

  app.post('/guild/:id/welcome', guildAccess, (req, res) => {
    const w = store.guild(req.guild.id).welcome;
    w.channel = validChannel(req.guild, req.body.channel);
    w.message = String(req.body.message || '').trim().slice(0, 1000) || null;
    store.save();
    done(res, req.guild.id, 'welcome');
  });

  app.post('/guild/:id/autorole', guildAccess, (req, res) => {
    const cfg = store.guild(req.guild.id);
    if (!req.body.role) {
      cfg.autoRole = null;
      store.save();
      return done(res, req.guild.id, 'auto role');
    }
    const role = req.guild.roles.cache.get(req.body.role);
    if (!role || role.managed || role.id === req.guild.id || role.position >= req.guild.members.me.roles.highest.position)
      return res.redirect(`/guild/${req.guild.id}?err=${encodeURIComponent("I can't give that role. Move my role above it.")}`);
    cfg.autoRole = role.id;
    store.save();
    done(res, req.guild.id, 'auto role');
  });

  app.post('/guild/:id/tickets', guildAccess, (req, res) => {
    const t = store.guild(req.guild.id).tickets;
    t.panelChannel = validChannel(req.guild, req.body.panelChannel);
    t.category = req.guild.channels.cache.get(req.body.category)?.type === ChannelType.GuildCategory ? req.body.category : null;
    store.save();
    done(res, req.guild.id, 'tickets');
  });

  app.post('/guild/:id/tickets/post', guildAccess, async (req, res) => {
    try {
      await tickets.postPanel(req.guild);
      done(res, req.guild.id, 'ticket panel posted');
    } catch (e) {
      res.redirect(`/guild/${req.guild.id}?err=${encodeURIComponent(e.message)}`);
    }
  });

  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Dashboard running on port ${port} (${DASHBOARD_URL}).`));
}

module.exports = { start };
