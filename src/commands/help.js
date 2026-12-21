const {
  SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
} = require('discord.js');
const { embed } = require('../utils');

const ADMIN_ONLY = 'setup'; // this page is only shown to Administrators

const PAGES = {
  home: {
    label: 'Home', emoji: '🏠', description: 'Overview',
    build: (client, isAdmin) =>
      embed(
        'Your server\'s all-in-one bot.\n\n**Pick a category** from the menu below.\n\n' +
          '🎵  **Music**  ·  songs, and sitting in voice 24/7\n' +
          '🛡️  **Moderation**  ·  warn, ban, kick, timeout, purge, slow mode, DM\n' +
          '🚨  **Anti-nuke**  ·  stops mass kicks, bans and deletes\n' +
          '⬆️  **Levels**  ·  XP for chatting and voice, role rewards\n' +
          '🎫  **Tickets**  ·  private support channels\n' +
          '🚫  **Word filter & logs**  ·  banned words, and what happened\n' +
          '🌐  **Dashboard**  ·  edit everything in your browser\n' +
          '🏠  **Rooms**  ·  join-to-create voice rooms\n' +
          (isAdmin ? '⚙️  **Setup**  ·  admins only' : ''),
        '⚡  Voltun',
      ).setThumbnail(client.user.displayAvatarURL({ size: 256 })),
  },
  general: {
    label: 'General', emoji: '✨', description: 'Avatar and help',
    build: () => embed('`/avatar [user]`  ·  profile picture\n`/help`  ·  this menu', '✨  General'),
  },
  music: {
    label: 'Music', emoji: '🎵', description: 'Songs and voice',
    build: () =>
      embed(
        '`/play <song or link>`  ·  playlists add up to 100 tracks\n' +
          '`/pause`  ·  `/resume`  ·  `/skip`  ·  `/stop`\n`/queue`  ·  `/volume <1-100>`\n\n' +
          '`/stay on`  ·  `/stay off`\nModerators only: `channel:` picks the voice channel (or yours). I sit there 24/7 and do not play anything unless someone uses `/play`. I come back after a restart or if I get kicked from voice. `/stop` keeps me there while `/stay` is on.',
        '🎵  Music',
      ),
  },
  mod: {
    label: 'Moderation', emoji: '🛡️', description: 'Mod roles only',
    build: () =>
      embed(
        '**Members**\n`/warn <user> <reason>`  ·  `/warnings <user>`\n' +
          '`/kick`  ·  `/ban`  ·  `/unban`  ·  `/timeout <user> <10m|2h|1d>`  ·  `/untimeout`\n' +
          '`/dm <user> <message> [anonymous]`\n\n**Channel**\n`/purge <amount> [user]`  ·  last 14 days only\n`/slowmode <seconds>`  ·  `0` turns it off',
        '🛡️  Moderation',
      ),
  },
  antinuke: {
    label: 'Anti-nuke', emoji: '🚨', description: 'Stop mass kicks, bans, deletes',
    build: () =>
      embed(
        'If one person does **3 mass actions in 60 seconds** (kicks, bans, channel or role deletes), I remove all their roles and post an alert in the moderation log.\n\n' +
          '`/antinuke on`  ·  `/antinuke off`  ·  `/antinuke status`\n`/antinuke whitelist add|remove|list`\n\nThe owner and the bot are always exempt. Change the numbers on the dashboard.',
        '🚨  Anti-nuke',
      ),
  },
  levels: {
    label: 'Levels', emoji: '⬆️', description: 'XP and rewards',
    build: () =>
      embed(
        'Chatting and time in voice give XP. Level n needs 100 × n² XP.\n\n' +
          '`/level [user]`  ·  your level and progress\n`/leaderboard`  ·  top 10\n\n' +
          'Admins: `/levels on|off`, `/levelrole add|remove|list`. Also on the dashboard.',
        '⬆️  Levels',
      ),
  },
  tickets: {
    label: 'Tickets', emoji: '🎫', description: 'Support channels',
    build: () =>
      embed(
        'Admins: `/ticket setup [category]` posts the "Open a ticket" panel in the current channel.\n\n' +
          'Members press the button and get a private channel with staff. `/ticket close` or the button closes it, and a transcript goes to the tickets log.',
        '🎫  Tickets',
      ),
  },
  filter: {
    label: 'Word filter & logs', emoji: '🚫', description: 'Banned words and logging',
    build: () =>
      embed(
        '`/filter add <word> [exact]`  ·  `/filter remove <word>`\n`/filter list`  ·  `/filter test <text>`\n`/filter modbypass <on/off>`\n\n' +
          '**Logs** can go to different channels: messages, members, voice, server, moderation, tickets. Set them with `/logs set`, or on the dashboard.',
        '🚫  Word filter & logs',
      ),
  },
  dashboard: {
    label: 'Dashboard', emoji: '🌐', description: 'Edit in your browser',
    build: () =>
      embed(
        'Moderators can log in with Discord on the bot\'s website and change log channels, anti-nuke, levels, rewards, mod roles and tickets. Only Administrators and mod roles can see a server there.',
        '🌐  Dashboard',
      ),
  },
  rooms: {
    label: 'Rooms', emoji: '🏠', description: 'Join-to-create voice rooms',
    build: () =>
      embed(
        'Join the lobby voice channel and you get your own room, named after you. Its chat has a **control panel**:\n\n' +
          '✏️ Rename  ·  👥 User limit  ·  🔒 Lock or unlock\nKick or mute anyone in the room.\n\n' +
          'A room is deleted 10 seconds after its owner leaves, or when it is empty. Admins set it up with `/rooms setup`.',
        '🏠  Rooms',
      ),
  },
  setup: {
    label: 'Setup', emoji: '⚙️', description: 'Admins only',
    build: () =>
      embed(
        '`/modrole add|remove|list`  ·  who can use mod commands\n`/logchannel set|off`  ·  fallback log channel\n' +
          '`/logs set|off|list`  ·  one channel per kind of log\n`/antinuke on|off|status|whitelist`\n' +
          '`/levels on|off [channel]`  ·  `/levelrole add|remove|list`\n`/welcome set|off|test`  ·  welcome new members\n`/autorole set|off|status`  ·  role on join\n`/rooms setup|off|status`\n`/ticketsetup`  ·  post the ticket panel',
        '⚙️  Setup',
      ),
  },
};

function menu(selected, isAdmin) {
  const entries = Object.entries(PAGES).filter(([value]) => value !== ADMIN_ONLY || isAdmin);
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('help:menu')
      .setPlaceholder('Choose a category…')
      .addOptions(
        entries.map(([value, p]) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(p.label)
            .setValue(value)
            .setEmoji(p.emoji)
            .setDescription(p.description)
            .setDefault(value === selected),
        ),
      ),
  );
}

const isAdminMember = (member) => !!member?.permissions.has('Administrator');

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Open the Voltun help menu'),
  async execute(i) {
    const isAdmin = isAdminMember(i.member);
    await i.reply({ embeds: [PAGES.home.build(i.client, isAdmin)], components: [menu('home', isAdmin)], ephemeral: false });
  },
  // called from index.js when someone uses the menu
  async handleMenu(i) {
    const owner = i.message.interactionMetadata?.user?.id;
    if (owner && owner !== i.user.id)
      return i.reply({ content: 'Run `/help` yourself to get your own menu.', ephemeral: true });
    const isAdmin = isAdminMember(i.member);
    const key = i.values[0];
    if (key === ADMIN_ONLY && !isAdmin) return i.reply({ content: 'Admins only.', ephemeral: true });
    await i.update({ embeds: [PAGES[key].build(i.client, isAdmin)], components: [menu(key, isAdmin)] });
  },
};
