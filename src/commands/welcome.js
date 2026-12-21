const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const welcome = require('../welcome');
const { ok, fail, info } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Welcome messages for new members')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s.setName('set').setDescription('Post a welcome message in a channel')
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Where to welcome people').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true),
        )
        .addStringOption((o) =>
          o.setName('message').setDescription('The text under the title. Use {user} {name} {server} {count}. Empty = default.').setMaxLength(1000),
        ),
    )
    .addSubcommand((s) => s.setName('off').setDescription('Stop welcome messages'))
    .addSubcommand((s) => s.setName('test').setDescription('Send a test welcome to the welcome channel')),
  async execute(i) {
    const cfg = store.guild(i.guild.id).welcome;
    const sub = i.options.getSubcommand();

    if (sub === 'off') {
      cfg.channel = null;
      store.save();
      return i.reply({ embeds: [ok('Welcome messages are off.')], ephemeral: true });
    }

    if (sub === 'test') {
      const ch = cfg.channel && i.guild.channels.cache.get(cfg.channel);
      if (!ch) return i.reply({ embeds: [fail('Set a welcome channel first with `/welcome set`.')], ephemeral: true });
      await welcome.postWelcome(i.member, ch).catch((e) => console.error('Welcome test failed:', e.message));
      return i.reply({ embeds: [ok(`Test sent to ${ch}.`)], ephemeral: true });
    }

    const ch = i.options.getChannel('channel');
    if (!ch.permissionsFor(i.guild.members.me)?.has(['ViewChannel', 'SendMessages', 'EmbedLinks'])) {
      return i.reply({ embeds: [fail(`I need **View Channel**, **Send Messages** and **Embed Links** in ${ch}.`)], ephemeral: true });
    }
    cfg.channel = ch.id;
    const message = i.options.getString('message');
    if (message) cfg.message = message.trim();
    store.save();
    return i.reply({
      embeds: [info(`New members will be welcomed in ${ch}.\n\n**Message:** ${cfg.message || welcome.DEFAULT_MESSAGE}`, '👋  Welcome set')],
      ephemeral: true,
    });
  },
};
