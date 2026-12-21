const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const { ok, info, LOG_CATEGORIES } = require('../utils');

const kinds = Object.keys(LOG_CATEGORIES).map((k) => ({ name: k, value: k }));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('logs')
    .setDescription('Choose a log channel for each kind of log')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s.setName('set').setDescription('Send one kind of log to a channel')
        .addStringOption((o) => o.setName('type').setDescription('Which logs').setRequired(true).addChoices(...kinds))
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Where to post').setRequired(true)
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        ),
    )
    .addSubcommand((s) =>
      s.setName('off').setDescription('Stop one kind of log')
        .addStringOption((o) => o.setName('type').setDescription('Which logs').setRequired(true).addChoices(...kinds)),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Show where each log goes')),
  async execute(i) {
    const cfg = store.guild(i.guild.id);
    const sub = i.options.getSubcommand();

    if (sub === 'list') {
      const lines = Object.entries(LOG_CATEGORIES).map(([k, label]) => {
        const id = cfg.logs[k] || cfg.logChannel;
        return `**${label.split(' (')[0]}:** ${id ? `<#${id}>` : '_off_'}${cfg.logs[k] ? '' : id ? ' _(fallback)_' : ''}`;
      });
      return i.reply({ embeds: [info(lines.join('\n'), '📋  Log channels')], ephemeral: true });
    }

    const type = i.options.getString('type');
    if (sub === 'set') {
      const ch = i.options.getChannel('channel');
      cfg.logs[type] = ch.id;
      store.save();
      return i.reply({ embeds: [ok(`**${type}** logs now go to ${ch}.`)], ephemeral: true });
    }
    cfg.logs[type] = null;
    store.save();
    return i.reply({ embeds: [ok(`**${type}** logs are off${cfg.logChannel ? ' (they use the /logchannel fallback)' : ''}.`)], ephemeral: true });
  },
};
