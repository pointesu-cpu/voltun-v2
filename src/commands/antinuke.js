const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('../store');
const { ok, info, fail } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('antinuke')
    .setDescription('Anti-nuke: remove roles from someone who does too many mass actions')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) => s.setName('on').setDescription('Turn anti-nuke on'))
    .addSubcommand((s) => s.setName('off').setDescription('Turn anti-nuke off'))
    .addSubcommand((s) => s.setName('status').setDescription('Show the current settings'))
    .addSubcommandGroup((g) =>
      g.setName('whitelist').setDescription('People anti-nuke never punishes')
        .addSubcommand((s) => s.setName('add').setDescription('Whitelist a user').addUserOption((o) => o.setName('user').setDescription('Who').setRequired(true)))
        .addSubcommand((s) => s.setName('remove').setDescription('Remove from the whitelist').addUserOption((o) => o.setName('user').setDescription('Who').setRequired(true)))
        .addSubcommand((s) => s.setName('list').setDescription('Show the whitelist')),
    ),
  async execute(i) {
    const a = store.guild(i.guild.id).antiNuke;
    const group = i.options.getSubcommandGroup(false);
    const sub = i.options.getSubcommand();

    if (group === 'whitelist') {
      if (sub === 'list') {
        const text = a.whitelist.length ? a.whitelist.map((id) => `<@${id}>`).join('\n') : 'Nobody is whitelisted. The owner and the bot are always exempt.';
        return i.reply({ embeds: [info(text, '🛡️  Anti-nuke whitelist')], ephemeral: true });
      }
      const user = i.options.getUser('user');
      if (sub === 'add') {
        if (!a.whitelist.includes(user.id)) a.whitelist.push(user.id);
        store.save();
        return i.reply({ embeds: [ok(`${user} is whitelisted.`)], ephemeral: true });
      }
      a.whitelist = a.whitelist.filter((id) => id !== user.id);
      store.save();
      return i.reply({ embeds: [ok(`${user} is no longer whitelisted.`)], ephemeral: true });
    }

    if (sub === 'on' || sub === 'off') {
      a.enabled = sub === 'on';
      store.save();
      return i.reply({ embeds: [ok(`Anti-nuke is **${sub}**.`)], ephemeral: true });
    }

    return i.reply({
      embeds: [
        info(
          `**Status:** ${a.enabled ? 'on' : 'off'}\n**Limit:** ${a.limit} mass actions\n**Window:** ${a.windowSec} seconds\n` +
            '**Counts:** kicks, bans, channel deletes, role deletes\n**Action:** remove all roles from the person\n' +
            '**Exempt:** the owner, the bot, and whitelisted users\n\nChange the numbers on the dashboard.',
          '🚨  Anti-nuke',
        ),
      ],
      ephemeral: true,
    });
  },
};
