const { SlashCommandBuilder } = require('discord.js');
const { embed } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription("Show someone's profile picture")
    .addUserOption((o) => o.setName('user').setDescription('Who? (default: you)')),
  async execute(i) {
    const user = i.options.getUser('user') || i.user;
    const url = user.displayAvatarURL({ size: 1024 });
    const e = embed(`[Open full size](${url})`, `${user.username}'s avatar`).setImage(url);
    await i.reply({ embeds: [e] });
  },
};
