// Anti-nuke: if one person does too many mass actions in a short time (kicks, bans, channel or role deletes),
// their roles are removed. The server owner, the bot and whitelisted users are never punished.
const { AuditLogEvent } = require('discord.js');
const store = require('./store');
const { personEmbed, sendLog, RED } = require('./utils');

const hits = new Map(); // "guildId:userId" -> [{ type, at }]
const AUDIT_WINDOW_MS = 10_000;

async function findAudit(guild, type, targetId) {
  const logs = await guild.fetchAuditLogs({ type, limit: 5 }).catch(() => null);
  if (!logs) return null;
  return (
    logs.entries.find(
      (e) => Date.now() - e.createdTimestamp < AUDIT_WINDOW_MS && (!targetId || e.target?.id === targetId),
    ) || null
  );
}

async function track(guild, executor, type) {
  if (!executor || executor.id === guild.client.user.id || executor.id === guild.ownerId) return;
  const cfg = store.guild(guild.id).antiNuke;
  if (!cfg.enabled || cfg.whitelist.includes(executor.id)) return;

  const key = `${guild.id}:${executor.id}`;
  const now = Date.now();
  const windowMs = cfg.windowSec * 1000;
  const list = (hits.get(key) || []).filter((h) => now - h.at < windowMs);
  list.push({ type, at: now });
  hits.set(key, list);
  if (list.length < cfg.limit) return;

  hits.delete(key);
  await punish(guild, executor, list);
}

async function punish(guild, executor, list) {
  const counts = {};
  for (const h of list) counts[h.type] = (counts[h.type] || 0) + 1;
  const summary = Object.entries(counts).map(([t, n]) => `${n} × ${t}`).join(', ');

  let result;
  const member = await guild.members.fetch(executor.id).catch(() => null);
  if (!member) {
    result = 'Not in the server anymore, nothing to remove.';
  } else if (!member.manageable) {
    result = "I can't remove this member's roles. Move my role above theirs in Server Settings > Roles.";
  } else {
    try {
      await member.roles.set([], `Anti-nuke: ${summary} in ${store.guild(guild.id).antiNuke.windowSec}s`);
      result = 'All roles removed.';
    } catch (e) {
      result = `Could not remove roles: ${e.message}`;
    }
  }

  sendLog(
    guild,
    personEmbed(executor, null, '🚨  Anti-nuke triggered', RED).addFields(
      { name: 'User', value: `${executor} (${executor.id})`, inline: true },
      { name: 'Actions', value: summary, inline: true },
      { name: 'Result', value: result },
      { name: 'Fix it', value: 'Whitelist them with `/antinuke whitelist add` if this was a mistake.' },
    ),
    'moderation',
  );
}

async function onMemberRemove(member) {
  const entry = await findAudit(member.guild, AuditLogEvent.MemberKick, member.id);
  if (entry) await track(member.guild, entry.executor, 'kick');
}

async function onBan(ban) {
  const entry = await findAudit(ban.guild, AuditLogEvent.MemberBanAdd, ban.user.id);
  if (entry) await track(ban.guild, entry.executor, 'ban');
}

async function onChannelDelete(channel) {
  if (!channel.guild) return;
  const entry = await findAudit(channel.guild, AuditLogEvent.ChannelDelete, channel.id);
  if (entry) await track(channel.guild, entry.executor, 'channel delete');
}

async function onRoleDelete(role) {
  const entry = await findAudit(role.guild, AuditLogEvent.RoleDelete, role.id);
  if (entry) await track(role.guild, entry.executor, 'role delete');
}

module.exports = { onMemberRemove, onBan, onChannelDelete, onRoleDelete };
