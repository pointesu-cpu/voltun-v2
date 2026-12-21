const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const { ok, info, fail } = require('../utils');

// Admins only: the rest of the room controls live in the panel inside each room
module.exports = {
  data: new SlashCommandBuilder()
    .setName('rooms')
    .setDescription('Join-to-create voice rooms')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s.setName('setup').setDescription('Pick the lobby channel people join to get a room')
        .addChannelOption((o) => o.setName('lobby').setDescription('The voice channel people join').addChannelTypes(ChannelType.GuildVoice).setRequired(true))
        .addChannelOption((o) => o.setName('category').setDescription('Category where rooms are created').addChannelTypes(ChannelType.GuildCategory)),
    )
    .addSubcommand((s) => s.setName('off').setDescription('Turn join-to-create off (existing rooms are kept until empty)'))
    .addSubcommand((s) => s.setName('status').setDescription('Show the current setup')),
  async execute(i) {
    const c = store.guild(i.guild.id).rooms;
    const sub = i.options.getSubcommand();

    if (sub === 'status') {
      return i.reply({
        embeds: [info(c.lobby ? `**Lobby:** <#${c.lobby}>\n**Category:** ${c.category ? `<#${c.category}>` : 'same as lobby'}\n**Rooms open now:** ${Object.keys(c.owners).length}` : 'Off.', '🏠  Rooms')],
        ephemeral: true,
      });
    }
    if (sub === 'off') {
      c.lobby = null;
      store.save();
      return i.reply({ embeds: [ok('Join-to-create is off. Open rooms are deleted when they are empty.')], ephemeral: true });
    }

    const lobby = i.options.getChannel('lobby');
    const me = i.guild.members.me;
    const need = ['ManageChannels', 'MoveMembers', 'MuteMembers', 'Connect'];
    if (!lobby.permissionsFor(me)?.has(need)) {
      return i.reply({ embeds: [fail(`I need **Manage Channels**, **Move Members**, **Mute Members** and **Connect** in ${lobby}.`)], ephemeral: true });
    }
    c.lobby = lobby.id;
    c.category = i.options.getChannel('category')?.id || null;
    store.save();
    return i.reply({ embeds: [ok(`When someone joins ${lobby}, they get their own room${c.category ? ` in <#${c.category}>` : ''}.`)], ephemeral: true });
  },
};
