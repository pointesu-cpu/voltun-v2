const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { embed } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription("Show someone's profile picture")
    .addUserOption((o) => o.setName('user').setDescription('Who? (default: you)')),
  async execute(i) {
    const user = i.options.getUser('user') || i.user;
    const png = user.displayAvatarURL({ size: 1024, extension: 'png' });
    const jpg = user.displayAvatarURL({ size: 1024, extension: 'jpg' });
    const webp = user.displayAvatarURL({ size: 1024, extension: 'webp' });
    const e = embed(`${user}`, `🖼️  ${user.displayName}'s avatar`).setImage(png);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('PNG').setStyle(ButtonStyle.Link).setURL(png),
      new ButtonBuilder().setLabel('JPG').setStyle(ButtonStyle.Link).setURL(jpg),
      new ButtonBuilder().setLabel('WEBP').setStyle(ButtonStyle.Link).setURL(webp),
    );
    await i.reply({ embeds: [e], components: [row] });
  },
};
