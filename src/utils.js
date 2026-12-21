const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('./store');

const WHITE = 0xffffff;

function embed(description, title) {
  const e = new EmbedBuilder().setColor(WHITE).setFooter({ text: 'Voltun' }).setTimestamp();
  if (description) e.setDescription(description);
  if (title) e.setTitle(title);
  return e;
}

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
  const n = Number(m[1]);
  const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2].toLowerCase()];
  return n * unit;
}

module.exports = { embed, isMod, sendLog, parseDuration, WHITE };
