const {
  SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
} = require('discord.js');
const { embed } = require('../utils');

const PAGES = {
  home: {
    label: 'Home', emoji: '🏠', description: 'Overview',
    build: (client) =>
      embed(
        'Your server\'s all-in-one bot: **music**, **moderation**, **word filter** and **logs**.\n\n' +
          '**Pick a category** from the menu below to see its commands.\n\n' +
          '🎵  **Music**  ·  play songs, and sit in voice 24/7\n' +
          '🛡️  **Moderation**  ·  warn, ban, kick, timeout, purge, slow mode, DM\n' +
          '🚫  **Word filter**  ·  auto-delete banned words\n' +
          '📋  **Logs**  ·  deleted & edited messages\n' +
          '⚙️  **Setup**  ·  choose mod roles & log channel',
        '⚡  Voltun',
      ).setThumbnail(client.user.displayAvatarURL({ size: 256 })),
  },
  general: {
    label: 'General', emoji: '✨', description: 'Avatar and help',
    build: () =>
      embed(
        '`/avatar [user]`\nShow someone\'s profile picture, with download links.\n\n`/help`\nOpen this menu.',
        '✨  General',
      ),
  },
  music: {
    label: 'Music', emoji: '🎵', description: 'Play songs in voice',
    build: () =>
      embed(
        '`/play <song or link>`\nType a song name or paste a link. Playlists add up to 100 tracks.\n\n' +
          '`/pause`  ·  `/resume`  ·  `/skip`  ·  `/stop`\n`/queue`  ·  `/volume <1-100>`\n\n' +
          '`/stay on`  ·  `/stay off`\nSit in **your** voice channel 24/7. I come back on my own after a restart or if I get kicked from voice. `/stop` keeps me there while `/stay` is on.\n\n' +
          'Tip: use the **buttons** under the "Now playing" card.',
        '🎵  Music',
      ),
  },
  mod: {
    label: 'Moderation', emoji: '🛡️', description: 'Mod roles only',
    build: () =>
      embed(
        '**Members**\n`/warn <user> <reason>`  ·  `/warnings <user>`\n' +
          '`/kick <user> [reason]`  ·  `/ban <user> [reason] [delete_days]`  ·  `/unban <user_id>`\n' +
          '`/timeout <user> <10m | 2h | 1d> [reason]`  ·  `/untimeout <user>`\n' +
          '`/dm <user> <message> [anonymous]`  ·  send a message to someone\'s DMs\n\n' +
          '**Channel**\n`/purge <amount> [user]`  ·  delete recent messages (last 14 days)\n' +
          '`/slowmode <seconds>`  ·  `0` turns it off\n\n' +
          'Only **moderator roles** (and admins) can use these.',
        '🛡️  Moderation',
      ),
  },
  filter: {
    label: 'Word filter & logs', emoji: '🚫', description: 'Banned words and logging',
    build: () =>
      embed(
        '`/filter add <word> [exact]`  ·  `/filter remove <word>`\n`/filter list`  ·  `/filter test <text>`\n' +
          '`/filter modbypass <on/off>`  ·  let mods say filtered words\n\n' +
          'Deleted & edited messages, bans, kicks, timeouts, warnings, purges and filter hits are posted in your **log channel**.',
        '🚫  Word filter & logs',
      ),
  },
  setup: {
    label: 'Setup', emoji: '⚙️', description: 'Admins only',
    build: () =>
      embed(
        '`/modrole add <role>`  ·  `/modrole remove <role>`  ·  `/modrole list`\nChoose which roles can use moderator commands.\n\n' +
          '`/logchannel set <channel>`  ·  `/logchannel off`\nChoose where logs are posted.',
        '⚙️  Setup',
      ),
  },
};

function menu(selected) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('help:menu')
      .setPlaceholder('Choose a category…')
      .addOptions(
        Object.entries(PAGES).map(([value, p]) =>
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

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Open the Voltun help menu'),
  async execute(i) {
    await i.reply({ embeds: [PAGES.home.build(i.client)], components: [menu('home')] });
  },
  // called from index.js when someone uses the menu
  async handleMenu(i) {
    const owner = i.message.interactionMetadata?.user?.id;
    if (owner && owner !== i.user.id)
      return i.reply({ content: 'Run `/help` yourself to get your own menu.', ephemeral: true });
    const key = i.values[0];
    await i.update({ embeds: [PAGES[key].build(i.client)], components: [menu(key)] });
  },
};
