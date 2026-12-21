const { SlashCommandBuilder } = require('discord.js');
const { embed } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Show all Voltun commands'),
  async execute(i) {
    const e = embed(null, 'Voltun commands').addFields(
      { name: 'General', value: '`/avatar [user]`  `/help`' },
      {
        name: 'Music',
        value: '`/play`  `/pause`  `/resume`  `/skip`  `/stop`  `/queue`  `/volume`',
      },
      {
        name: 'Moderation (mod roles only)',
        value: '`/ban`  `/unban`  `/kick`  `/timeout`  `/untimeout`  `/filter add|remove|list`',
      },
      {
        name: 'Setup (admins only)',
        value: '`/modrole add|remove|list`  `/logchannel set|off`',
      },
    );
    await i.reply({ embeds: [e] });
  },
};
