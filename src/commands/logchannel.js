const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const { ok, fail, embed } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('logchannel')
    .setDescription('Choose where Voltun posts logs (deleted messages, bans, etc.)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addSubcommand((s) =>
      s.setName('set').setDescription('Set the log channel').addChannelOption((o) =>
        o.setName('channel').setDescription('The channel')
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true),
      ),
    )
    .addSubcommand((s) => s.setName('off').setDescription('Turn logs off')),
  async execute(i) {
    const cfg = store.guild(i.guild.id);
    if (i.options.getSubcommand() === 'off') {
      cfg.logChannel = null;
      store.save();
      return i.reply({ embeds: [ok('Logs are turned off.')] });
    }
    const ch = i.options.getChannel('channel');
    if (!ch.permissionsFor(i.guild.members.me)?.has(['ViewChannel', 'SendMessages', 'EmbedLinks'])) {
      return i.reply({
        embeds: [fail(`I can't send messages in ${ch}. Give me **View Channel**, **Send Messages** and **Embed Links** there.`)],
        ephemeral: true,
      });
    }
    cfg.logChannel = ch.id;
    store.save();
    await i.reply({ embeds: [ok(`Logs will be posted in ${ch}.`)] });
    ch.send({ embeds: [embed('This channel will now receive Voltun logs.', '📋  Logging enabled')] }).catch(() => {});
  },
};
