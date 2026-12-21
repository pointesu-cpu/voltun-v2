const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const tickets = require('../tickets');
const { ok, fail } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Support tickets')
    .setDMPermission(false)
    .addSubcommand((s) =>
      s.setName('setup').setDescription('Post the "Open a ticket" panel here')
        .addChannelOption((o) => o.setName('category').setDescription('Category to create ticket channels in').addChannelTypes(ChannelType.GuildCategory)),
    )
    .addSubcommand((s) => s.setName('close').setDescription('Close this ticket')),
  async execute(i) {
    const sub = i.options.getSubcommand();
    if (sub === 'close') return tickets.close(i);

    if (!i.member.permissions.has(PermissionFlagsBits.Administrator))
      return i.reply({ embeds: [fail('Only admins can set up tickets.')], ephemeral: true });
    const cfg = store.guild(i.guild.id).tickets;
    cfg.panelChannel = i.channel.id;
    cfg.category = i.options.getChannel('category')?.id || cfg.category || null;
    store.save();
    try {
      await tickets.postPanel(i.guild);
      return i.reply({ embeds: [ok('The ticket panel is posted here.')], ephemeral: true });
    } catch (e) {
      return i.reply({ embeds: [fail(e.message)], ephemeral: true });
    }
  },
};
