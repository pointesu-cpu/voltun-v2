const { SlashCommandBuilder } = require('discord.js');
const store = require('../store');
const { personEmbed, serverEmbed, ok, fail, isMod, sendLog, clip, AMBER, RED, GREEN } = require('../utils');

const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;

async function guard(i) {
  if (!isMod(i.member)) {
    await i.reply({ embeds: [fail('You are not allowed to use this command.')], ephemeral: true });
    return false;
  }
  return true;
}

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('warn')
      .setDescription('Give a member a warning (saved, DM’d and logged)')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who to warn').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Why').setRequired(true).setMaxLength(400)),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const reason = i.options.getString('reason');
      if (user.bot) return i.reply({ embeds: [fail("You can't warn a bot.")], ephemeral: true });
      if (user.id === i.user.id) return i.reply({ embeds: [fail("You can't warn yourself.")], ephemeral: true });

      const cfg = store.guild(i.guild.id);
      const list = (cfg.warnings[user.id] ??= []);
      list.push({ reason, by: i.user.id, at: Date.now() });
      store.save();
      const count = list.length;

      await user
        .send({
          embeds: [
            serverEmbed(i.guild, `**Reason:** ${reason}\n**Warnings so far:** ${count}`, `⚠️  Warning from ${i.guild.name}`, AMBER)
              .setThumbnail(i.guild.iconURL({ size: 128 }) || undefined),
          ],
        })
        .catch(() => {});

      await i.reply({
        embeds: [personEmbed(user, `**${user.username}** was warned (**${count}** total).\n**Reason:** ${reason}`, '⚠️  Member warned', AMBER)],
      });
      sendLog(
        i.guild,
        personEmbed(user, null, '⚠️  Member warned', AMBER).addFields(
          { name: '👤  User', value: `${user} (${user.id})`, inline: true },
          { name: '🛡️  Moderator', value: `${i.user}`, inline: true },
          { name: '🔢  Total warnings', value: `${count}`, inline: true },
          { name: '📝  Reason', value: reason },
        ),
        'moderation',
      );
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('warnings')
      .setDescription('Show a member’s warnings')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who').setRequired(true)),
    async execute(i) {
      if (!(await guard(i))) return;
      const user = i.options.getUser('user');
      const list = store.guild(i.guild.id).warnings[user.id] || [];
      if (!list.length) return i.reply({ embeds: [personEmbed(user, `**${user.username}** has no warnings. ✨`, '⚠️  Warnings', GREEN)], ephemeral: true });

      const shown = list.slice(-10);
      const start = list.length - shown.length;
      const lines = shown.map((w, n) => `\`${start + n + 1}.\` <t:${Math.floor(w.at / 1000)}:d> · ${clip(w.reason, 150)}`);
      return i.reply({
        embeds: [personEmbed(user, lines.join('\n'), `⚠️  ${list.length} warning(s)`, AMBER)],
        ephemeral: true,
      });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('purge')
      .setDescription('Delete recent messages in this channel')
      .setDMPermission(false)
      .addIntegerOption((o) => o.setName('amount').setDescription('How many to look through (1-100)').setMinValue(1).setMaxValue(100).setRequired(true))
      .addUserOption((o) => o.setName('user').setDescription('Only delete this person’s messages')),
    async execute(i) {
      if (!(await guard(i))) return;
      const me = i.guild.members.me;
      if (!i.channel.permissionsFor(me)?.has('ManageMessages'))
        return i.reply({ embeds: [fail('I need **Manage Messages** in this channel to purge.')], ephemeral: true });

      await i.deferReply({ ephemeral: true });
      const amount = i.options.getInteger('amount');
      const target = i.options.getUser('user');

      const fetched = await i.channel.messages.fetch({ limit: amount });
      const old = Date.now() - TWO_WEEKS;
      const picked = [...fetched.values()].filter((m) => m.createdTimestamp > old && (!target || m.author.id === target.id));

      if (!picked.length) return i.editReply({ embeds: [fail('No messages to delete (Discord only allows bulk-deleting messages from the last 14 days).')] });

      const deleted = await i.channel.bulkDelete(picked, true).catch((e) => {
        console.error('purge error:', e.message);
        return null;
      });
      if (!deleted) return i.editReply({ embeds: [fail("I couldn't delete those messages.")] });

      await i.editReply({ embeds: [ok(`Deleted **${deleted.size}** message(s).`)] });
      sendLog(
        i.guild,
        personEmbed(i.user, null, '🧹  Messages purged', RED).addFields(
          { name: '💬  Channel', value: `${i.channel}`, inline: true },
          { name: '🛡️  Moderator', value: `${i.user}`, inline: true },
          { name: '🔢  Deleted', value: `${deleted.size}`, inline: true },
          { name: '👤  Only from', value: target ? `${target}` : 'Anyone' },
        ),
        'moderation',
      );
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('slowmode')
      .setDescription('Set a slow mode delay in this channel')
      .setDMPermission(false)
      .addIntegerOption((o) =>
        o.setName('seconds').setDescription('0 turns it off. Max 21600 (6 hours).').setMinValue(0).setMaxValue(21600).setRequired(true),
      ),
    async execute(i) {
      if (!(await guard(i))) return;
      const seconds = i.options.getInteger('seconds');
      if (!i.channel.permissionsFor(i.guild.members.me)?.has('ManageChannels'))
        return i.reply({ embeds: [fail('I need **Manage Channel** here to set slow mode.')], ephemeral: true });
      try {
        await i.channel.setRateLimitPerUser(seconds, `${i.user.tag}: slowmode`);
      } catch (e) {
        return i.reply({ embeds: [fail(`Could not set slow mode: ${e.message}`)], ephemeral: true });
      }
      await i.reply({
        embeds: [ok(seconds ? `Slow mode is **${seconds}s** in this channel.` : 'Slow mode is off in this channel.')],
      });
      sendLog(
        i.guild,
        personEmbed(i.user, null, '🐢  Slow mode changed', GREEN).addFields(
          { name: '💬  Channel', value: `${i.channel}`, inline: true },
          { name: '⏱️  Delay', value: seconds ? `${seconds}s` : 'Off', inline: true },
        ),
        'moderation',
      );
    },
  },
];
