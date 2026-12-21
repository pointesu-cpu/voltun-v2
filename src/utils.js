const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('./store');

const BRAND = parseInt((process.env.BRAND_COLOR || '7C5CFF').replace('#', ''), 16) || 0x7c5cff;
const RED = 0xed4245;
const GREEN = 0x57f287;
const AMBER = 0xfee75c;
const BLUE = 0x5865f2;

// Each log kind can post to its own channel. Anything not set falls back to the /logchannel channel.
const LOG_CATEGORIES = {
  moderation: 'Moderation (bans, kicks, warnings, anti-nuke)',
  messages: 'Messages (deleted and edited)',
  members: 'Members (joins, leaves, role changes)',
  voice: 'Voice (join, leave, move)',
  server: 'Server (channels and roles created or deleted)',
  tickets: 'Tickets (transcripts)',
};

let brandIcon = null;
function setBrandIcon(url) {
  brandIcon = url;
}

// Base embed with the Voltun look
function embed(description, title, color = BRAND) {
  const e = new EmbedBuilder()
    .setColor(color)
    .setFooter({ text: 'Voltun', iconURL: brandIcon || undefined })
    .setTimestamp();
  if (description) e.setDescription(description);
  if (title) e.setTitle(title);
  return e;
}

// Discord rejects fields over 1024 characters and descriptions over 4096. Cut long text so the message still sends.
const clip = (text, max = 1000) => {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

// Embed with the person's name and profile picture at the top (works for a User or a GuildMember)
function personEmbed(user, description, title, color = BRAND) {
  const u = user.user ?? user;
  const avatar = (typeof u.displayAvatarURL === 'function' && u.displayAvatarURL({ size: 128 })) || undefined;
  const e = embed(description ? clip(description, 4000) : null, title, color);
  e.setAuthor({ name: clip(user.displayName || u.username || 'Unknown', 250), iconURL: avatar });
  if (avatar) e.setThumbnail(avatar);
  return e;
}

// Embed with the server name and icon at the top (for DMs about a server)
function serverEmbed(guild, description, title, color = BRAND) {
  const e = embed(description, title, color);
  e.setAuthor({ name: guild.name, iconURL: guild.iconURL({ size: 128 }) || undefined });
  return e;
}

const ok = (text, title) => embed(`✅  ${text}`, title, GREEN);
const fail = (text, title) => embed(`❌  ${text}`, title, RED);
const info = (text, title) => embed(text, title, BRAND);

// A "moderator" = server Administrator OR has one of the roles chosen with /modrole
function isMod(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  const cfg = store.guild(member.guild.id);
  return member.roles.cache.some((r) => cfg.modRoles.includes(r.id));
}

async function sendLog(guild, e, category = 'moderation', files = []) {
  const cfg = store.guild(guild.id);
  const channelId = cfg.logs?.[category] || cfg.logChannel;
  if (!channelId) return;
  const ch = guild.channels.cache.get(channelId);
  if (!ch || !ch.isTextBased()) return;
  try {
    await ch.send({ embeds: [e], files });
  } catch (err) {
    console.error('Log send failed:', err.message);
  }
}

// "10m", "2h", "1d", "30s" -> milliseconds
function parseDuration(input) {
  const m = /^(\d+)\s*([smhd])$/i.exec(input.trim());
  if (!m) return null;
  const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2].toLowerCase()];
  return Number(m[1]) * unit;
}

function fmtTime(sec) {
  if (!sec || !isFinite(sec)) return 'LIVE';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

module.exports = {
  embed, personEmbed, serverEmbed, ok, fail, info, isMod, sendLog, parseDuration, fmtTime, setBrandIcon, LOG_CATEGORIES, clip,
  BRAND, RED, GREEN, AMBER, BLUE,
};
