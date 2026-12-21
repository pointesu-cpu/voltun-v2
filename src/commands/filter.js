const { SlashCommandBuilder } = require('discord.js');
const store = require('../store');
const { embed, isMod, sendLog } = require('../utils');
const { normalize } = require('../filterlogic');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('filter')
    .setDescription('Manage the banned words list')
    .setDMPermission(false)
    .addSubcommand((s) =>
      s
        .setName('add')
        .setDescription('Add a word that gets deleted automatically')
        .addStringOption((o) => o.setName('word').setDescription('The word').setRequired(true))
        .addBooleanOption((o) =>
          o
            .setName('exact')
            .setDescription('True = only the whole word (good for short words like "ass"). Default: also inside other words'),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('remove')
        .setDescription('Remove a word from the list')
        .addStringOption((o) => o.setName('word').setDescription('The word').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Show the banned words')),
  async execute(i) {
    if (!isMod(i.member))
      return i.reply({ embeds: [embed('You are not allowed to use this command.')], ephemeral: true });

    const cfg = store.guild(i.guild.id);
    const sub = i.options.getSubcommand();

    if (sub === 'list') {
      const text = cfg.badWords.length
        ? cfg.badWords.map((w) => `||${w.word}||${w.exact ? ' (exact)' : ''}`).join('\n')
        : 'The list is empty. Add a word with `/filter add`.';
      return i.reply({ embeds: [embed(text, 'Banned words')], ephemeral: true });
    }

    const rawWord = i.options.getString('word');
    const exactOpt = i.options.getBoolean('exact') ?? false;
    const word = normalize(rawWord, !(sub === 'add' && exactOpt));
    if (!word) return i.reply({ embeds: [embed('Please give a real word.')], ephemeral: true });

    if (sub === 'add') {
      const exact = exactOpt;
      cfg.badWords = cfg.badWords.filter((w) => w.word !== word);
      cfg.badWords.push({ word, exact });
      store.save();
      await i.reply({ embeds: [embed(`Added ||${word}|| to the filter.`)], ephemeral: true });
      return sendLog(i.guild, embed(`${i.user} added a word to the filter.`, 'Filter updated'));
    }

    const before = cfg.badWords.length;
    const forms = [normalize(rawWord, true), normalize(rawWord, false)];
    cfg.badWords = cfg.badWords.filter((w) => !forms.includes(w.word));
    store.save();
    if (cfg.badWords.length === before)
      return i.reply({ embeds: [embed('That word is not in the list.')], ephemeral: true });
    await i.reply({ embeds: [embed(`Removed ||${word}|| from the filter.`)], ephemeral: true });
    return sendLog(i.guild, embed(`${i.user} removed a word from the filter.`, 'Filter updated'));
  },
};
