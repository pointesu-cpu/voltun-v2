const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('./store');

const BRAND = parseInt((process.env.BRAND_COLOR || 'FFFFFF').replace('#', ''), 16) || 0xffffff;
const RED = 0xed4245;
const GREEN = 0x57f287;
const AMBER = 0xfee75c;
const BLUE = 0x5865f2;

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

async function sendLog(guild, e) {
  const cfg = store.guild(guild.id);
  if (!cfg.logChannel) return;
  const ch = guild.channels.cache.get(cfg.logChannel);
  if (!ch || !ch.isTextBased()) return;
  try {
    await ch.send({ embeds: [e] });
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
  embed, ok, fail, info, isMod, sendLog, parseDuration, fmtTime, setBrandIcon,
  BRAND, RED, GREEN, AMBER, BLUE,
};
