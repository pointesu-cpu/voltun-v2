const { SlashCommandBuilder } = require('discord.js');
const { personEmbed, serverEmbed, embed, ok, fail, isMod, sendLog, parseDuration, RED, AMBER, GREEN, BLUE } = require('../utils');

const MAX_TIMEOUT = 28 * 24 * 60 * 60 * 1000;

async function guard(i) {
  if (!isMod(i.member)) {
    await i.reply({ embeds: [fail('You are not allowed to use this command.')], ephemeral: true });
    return false;
  }
  return true;
}

// Returns an error text, or null if the action is allowed
function hierarchyError(i, target) {
  if (!target) return null;
  if (target.id === i.user.id) return "You can't do that to yourself.";
  if (target.id === i.guild.ownerId) return "You can't do that to the server owner.";
  if (target.id === i.client.user.id) return "I can't do that to myself.";
  if (i.user.id !== i.guild.ownerId && i.member.roles.highest.position <= target.roles.highest.position)
    return 'That member has a role equal to or higher than yours.';
  if (i.guild.members.me.roles.highest.position <= target.roles.highest.position)
    return 'That member has a role equal to or higher than mine. Move my role higher in Server Settings > Roles.';
  return null;
}

// Tell the person what happened (silently ignored if their DMs are closed)
async function notify(user, guild, title, reason, color, extra) {
  const e = serverEmbed(guild, null, title, color)
    .setThumbnail(guild.iconURL({ size: 128 }) || undefined)
    .addFields({ name: '🏠  Server', value: guild.name, inline: true }, { name: '📝  Reason', value: reason });
  if (extra) e.addFields({ name: '⏱️  Duration', value: extra, inline: true });
  return user.send({ embeds: [e] }).then(() => true).catch(() => false);
}

// Log entry: shows the person it happened to, with their picture and name
function logAction(i, title, target, reason, color, extra) {
  const e = personEmbed(target, null, title, color).addFields(
    { name: '👤  User', value: `${target} (${target.id})`, inline: true },
    { name: '🛡️  Moderator', value: `${i.user}`, inline: true },
    { name: '📝  Reason', value: reason },
  );
  if (extra) e.addFields({ name: '⏱️  Duration', value: extra, inline: true });
  return sendLog(i.guild, e, 'moderation');
}

const reasonOpt = (o) => o.setName('reason').setDescription('Reason').setMaxLength(400);

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('ban').setDescription('Ban a user').setDMPermission(false)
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
      if (err) return i.reply({ embeds: [fail(err)], ephemeral: true });
      await notify(user, i.guild, '🔨  You were banned', reason, RED);
      try {
        await i.guild.members.ban(user, {
          reason: `${i.user.tag}: ${reason}`,
          deleteMessageSeconds: (i.options.getInteger('delete_days') || 0) * 86400,
        });
      } catch (e) {
        return i.reply({ embeds: [fail(`Could not ban: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [personEmbed(user, `**${user.username}** has been banned.\n**Reason:** ${reason}`, '🔨  Member banned', RED)] });
      logAction(i, '🔨  Member banned', user, reason, RED);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('unban').setDescription('Unban a user by ID').setDMPermission(false)
      .addStringOption((o) => o.setName('user_id').setDescription('The user ID').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(i) {
      if (!(await guard(i))) return;
      const id = i.options.getString('user_id').trim();
      const reason = i.options.getString('reason') || 'No reason given';
      try {
        const user = await i.guild.members.unban(id, `${i.user.tag}: ${reason}`);
        await i.reply({ embeds: [personEmbed(user, `**${user.username}** has been unbanned.`, '♻️  Member unbanned', GREEN)] });
        logAction(i, '♻️  Member unbanned', user, reason, GREEN);
      } catch {
        await i.reply({ embeds: [fail('That user is not banned (or the ID is wrong).')], ephemeral: true });
      }
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('kick').setDescription('Kick a member').setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to kick').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const reason = i.options.getString('reason') || 'No reason given';
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (!member) return i.reply({ embeds: [fail('That user is not in the server.')], ephemeral: true });
      const err = hierarchyError(i, member);
      if (err) return i.reply({ embeds: [fail(err)], ephemeral: true });
      await notify(user, i.guild, '👢  You were kicked', reason, AMBER);
      try {
        await member.kick(`${i.user.tag}: ${reason}`);
      } catch (e) {
        return i.reply({ embeds: [fail(`Could not kick: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [personEmbed(user, `**${user.username}** has been kicked.\n**Reason:** ${reason}`, '👢  Member kicked', AMBER)] });
      logAction(i, '👢  Member kicked', user, reason, AMBER);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('timeout').setDescription('Timeout (mute) a member').setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to timeout').setRequired(true))
      .addStringOption((o) => o.setName('duration').setDescription('Examples: 30s, 10m, 2h, 1d (max 28d)').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const raw = i.options.getString('duration');
      const reason = i.options.getString('reason') || 'No reason given';
      const ms = parseDuration(raw);
      if (!ms || ms > MAX_TIMEOUT)
        return i.reply({ embeds: [fail('Duration must look like `30s`, `10m`, `2h` or `1d` and be at most 28 days.')], ephemeral: true });
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (!member) return i.reply({ embeds: [fail('That user is not in the server.')], ephemeral: true });
      const err = hierarchyError(i, member);
      if (err) return i.reply({ embeds: [fail(err)], ephemeral: true });
      try {
        await member.timeout(ms, `${i.user.tag}: ${reason}`);
      } catch (e) {
        return i.reply({ embeds: [fail(`Could not timeout: ${e.message}`)], ephemeral: true });
      }
      await notify(user, i.guild, '🔇  You were timed out', reason, AMBER, raw);
      await i.reply({ embeds: [personEmbed(user, `**${user.username}** is timed out for **${raw}**.\n**Reason:** ${reason}`, '🔇  Member timed out', AMBER)] });
      logAction(i, '🔇  Member timed out', user, reason, AMBER, raw);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('untimeout').setDescription('Remove a timeout from a member').setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who').setRequired(true)),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (!member) return i.reply({ embeds: [fail('That user is not in the server.')], ephemeral: true });
      try {
        await member.timeout(null, `${i.user.tag}: untimeout`);
      } catch (e) {
        return i.reply({ embeds: [fail(`Could not remove timeout: ${e.message}`)], ephemeral: true });
      }
      await i.reply({ embeds: [personEmbed(user, `**${user.username}** can talk again.`, '🔊  Timeout removed', GREEN)] });
      logAction(i, '🔊  Timeout removed', user, '-', GREEN);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('dm').setDescription('Send a DM to a member (moderators only)').setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to message').setRequired(true))
      .addStringOption((o) => o.setName('message').setDescription('What to send').setRequired(true).setMaxLength(1500))
      .addBooleanOption((o) => o.setName('anonymous').setDescription("Hide your name (default: show it)")),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const text = i.options.getString('message');
      const anon = i.options.getBoolean('anonymous') ?? false;
      if (user.bot) return i.reply({ embeds: [fail("You can't DM a bot.")], ephemeral: true });

      const e = serverEmbed(i.guild, text, `📩  Message from ${i.guild.name}`, BLUE)
        .setThumbnail(i.guild.iconURL({ size: 128 }) || undefined)
        .setFooter({ text: `Sent by the ${i.guild.name} staff team • replies are not read here` });
      if (!anon) e.addFields({ name: '🛡️  From', value: i.user.tag, inline: true });

      try {
        await user.send({ embeds: [e] });
      } catch {
        return i.reply({ embeds: [fail(`I couldn't DM **${user.username}**. Their DMs are probably closed.`)], ephemeral: true });
      }
      await i.reply({ embeds: [ok(`Message sent to **${user.username}**.`)], ephemeral: true });
      sendLog(
        i.guild,
        personEmbed(user, null, '📩  DM sent', BLUE).addFields(
          { name: '📨  To', value: `${user} (${user.id})`, inline: true },
          { name: '🛡️  By', value: `${i.user}`, inline: true },
          { name: '📝  Message', value: text.slice(0, 1000) },
        ),
        'moderation',
      );
    },
  },
];
