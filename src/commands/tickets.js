const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const tickets = require('../tickets');
const { ok, fail } = require('../utils');

module.exports = [
  {
    // Everyone who is in a ticket (or staff): close, add and remove people
    data: new SlashCommandBuilder()
      .setName('ticket')
      .setDescription('Manage this ticket')
      .setDMPermission(false)
      .addSubcommand((s) => s.setName('close').setDescription('Close this ticket and send the transcript'))
      .addSubcommand((s) =>
        s.setName('add').setDescription('Let someone see this ticket')
          .addUserOption((o) => o.setName('user').setDescription('Who to add').setRequired(true)),
      )
      .addSubcommand((s) =>
        s.setName('remove').setDescription('Remove someone from this ticket')
          .addUserOption((o) => o.setName('user').setDescription('Who to remove').setRequired(true)),
      ),
    async execute(i) {
      const sub = i.options.getSubcommand();
      if (sub === 'close') return tickets.askClose(i);
      if (sub === 'add') return tickets.addMember(i, i.options.getUser('user'));
      return tickets.removeMember(i, i.options.getUser('user'));
    },
  },
  {
    // Admins only: post the support panel in this channel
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
