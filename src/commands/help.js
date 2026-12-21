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
          '🎵  **Music**  ·  play songs in voice channels\n' +
          '🛡️  **Moderation**  ·  ban, kick, timeout, DM\n' +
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
        '`/play <song or link>`\nYouTube, SoundCloud and more. Just type a song name.\n\n' +
          '`/pause`  ·  `/resume`  ·  `/skip`  ·  `/stop`\n`/queue`  ·  `/volume <1-100>`\n\n' +
          'Tip: use the **buttons** under the "Now playing" message to control music.',
        '🎵  Music',
      ),
  },
  mod: {
    label: 'Moderation', emoji: '🛡️', description: 'Mod roles only',
    build: () =>
      embed(
        '`/ban <user> [reason] [delete_days]`\n`/unban <user_id>`\n`/kick <user> [reason]`\n' +
          '`/timeout <user> <10m | 2h | 1d> [reason]`\n`/untimeout <user>`\n' +
          '`/dm <user> <message> [anonymous]`  ·  send a message to someone\'s DMs\n\n' +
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
          'Deleted & edited messages, bans, kicks, timeouts and filter hits are posted in your **log channel**.',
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
