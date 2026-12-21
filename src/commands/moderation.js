const { SlashCommandBuilder } = require('discord.js');
const { embed, isMod, sendLog, parseDuration } = require('../utils');

const MAX_TIMEOUT = 28 * 24 * 60 * 60 * 1000;

async function guard(i) {
  if (!isMod(i.member)) {
    await i.reply({ embeds: [embed('You are not allowed to use this command.')], ephemeral: true });
    return false;
  }
  return true;
}

// Checks role hierarchy when the target is in the server. Returns an error text or null.
function hierarchyError(i, target) {
  if (!target) return null;
  if (target.id === i.user.id) return "You can't do that to yourself.";
  if (target.id === i.guild.ownerId) return "You can't do that to the server owner.";
  if (target.id === i.client.user.id) return "I can't do that to myself.";
  const me = i.guild.members.me;
  if (i.user.id !== i.guild.ownerId && i.member.roles.highest.position <= target.roles.highest.position)
    return 'That member has a role equal to or higher than yours.';
  if (me.roles.highest.position <= target.roles.highest.position)
    return 'That member has a role equal to or higher than mine. Move my role higher in Server Settings > Roles.';
  return null;
}

function logAction(i, action, target, reason, extra) {
  const e = embed(null, action)
    .addFields(
      { name: 'User', value: `${target} (${target.id})`, inline: true },
      { name: 'Moderator', value: `${i.user}`, inline: true },
      { name: 'Reason', value: reason },
    );
  if (extra) e.addFields({ name: 'Duration', value: extra, inline: true });
  return sendLog(i.guild, e);
}

const reasonOpt = (o) => o.setName('reason').setDescription('Reason').setMaxLength(400);

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Ban a user')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to ban').setRequired(true))
      .addStringOption(reasonOpt)
      .addIntegerOption((o) =>
        o.setName('delete_days').setDescription('Delete their messages from the last X days (0-7)').setMinValue(0).setMaxValue(7),
      ),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const reason = i.options.getString('reason') || 'No reason given';
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      const err = hierarchyError(i, member);
      if (err) return i.reply({ embeds: [embed(err)], ephemeral: true });
      try {
        await i.guild.members.ban(user, {
          reason: `${i.user.tag}: ${reason}`,
          deleteMessageSeconds: (i.options.getInteger('delete_days') || 0) * 86400,
        });
      } catch (e) {
        return i.reply({ embeds: [embed(`Could not ban: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [embed(`Banned **${user.username}**.\nReason: ${reason}`)] });
      logAction(i, 'Member banned', user, reason);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('unban')
      .setDescription('Unban a user by ID')
      .setDMPermission(false)
      .addStringOption((o) => o.setName('user_id').setDescription('The user ID').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(i) {
      if (!(await guard(i))) return;
      const id = i.options.getString('user_id').trim();
      const reason = i.options.getString('reason') || 'No reason given';
      try {
        const user = await i.guild.members.unban(id, `${i.user.tag}: ${reason}`);
        await i.reply({ embeds: [embed(`Unbanned **${user.username}**.`)] });
        logAction(i, 'Member unbanned', user, reason);
      } catch {
        await i.reply({ embeds: [embed('That user is not banned (or the ID is wrong).')], ephemeral: true });
      }
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('kick')
      .setDescription('Kick a member')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to kick').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const reason = i.options.getString('reason') || 'No reason given';
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (!member) return i.reply({ embeds: [embed('That user is not in the server.')], ephemeral: true });
      const err = hierarchyError(i, member);
      if (err) return i.reply({ embeds: [embed(err)], ephemeral: true });
      try {
        await member.kick(`${i.user.tag}: ${reason}`);
      } catch (e) {
        return i.reply({ embeds: [embed(`Could not kick: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [embed(`Kicked **${user.username}**.\nReason: ${reason}`)] });
      logAction(i, 'Member kicked', user, reason);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('timeout')
      .setDescription('Timeout (mute) a member')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to timeout').setRequired(true))
      .addStringOption((o) =>
        o.setName('duration').setDescription('Examples: 30s, 10m, 2h, 1d (max 28d)').setRequired(true),
      )
      .addStringOption(reasonOpt),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const raw = i.options.getString('duration');
      const reason = i.options.getString('reason') || 'No reason given';
      const ms = parseDuration(raw);
      if (!ms || ms > MAX_TIMEOUT)
        return i.reply({ embeds: [embed('Duration must look like `30s`, `10m`, `2h` or `1d` and be at most 28 days.')], ephemeral: true });
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (!member) return i.reply({ embeds: [embed('That user is not in the server.')], ephemeral: true });
      const err = hierarchyError(i, member);
      if (err) return i.reply({ embeds: [embed(err)], ephemeral: true });
      try {
        await member.timeout(ms, `${i.user.tag}: ${reason}`);
      } catch (e) {
        return i.reply({ embeds: [embed(`Could not timeout: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [embed(`Timed out **${user.username}** for ${raw}.\nReason: ${reason}`)] });
      logAction(i, 'Member timed out', user, reason, raw);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('untimeout')
      .setDescription('Remove a timeout from a member')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who').setRequired(true)),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (!member) return i.reply({ embeds: [embed('That user is not in the server.')], ephemeral: true });
      try {
        await member.timeout(null, `${i.user.tag}: untimeout`);
      } catch (e) {
        return i.reply({ embeds: [embed(`Could not remove timeout: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [embed(`Removed the timeout from **${user.username}**.`)] });
      logAction(i, 'Timeout removed', user, '-');
    },
  },
];
