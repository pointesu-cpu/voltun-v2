const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const tickets = require('../tickets');
const { ok, fail } = require('../utils');

module.exports = [
  {
    // Everyone: close the ticket they are in
    data: new SlashCommandBuilder()
      .setName('ticket')
      .setDescription('Close this ticket')
      .setDMPermission(false)
      .addSubcommand((s) => s.setName('close').setDescription('Close this ticket')),
    async execute(i) {
      return tickets.close(i);
    },
  },
  {
    // Admins only: post the "Open a ticket" panel in this channel
    data: new SlashCommandBuilder()
      .setName('ticketsetup')
      .setDescription('Post the support ticket panel here')
      .setDMPermission(false)
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addChannelOption((o) => o.setName('category').setDescription('Category to create ticket channels in').addChannelTypes(ChannelType.GuildCategory)),
    async execute(i) {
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
  },
];
