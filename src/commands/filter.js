const { SlashCommandBuilder } = require('discord.js');
const store = require('../store');
const { embed, ok, fail, info, isMod, sendLog, GREEN, RED } = require('../utils');
const { normalize, findBadWord } = require('../filterlogic');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('filter')
    .setDescription('Manage the banned words list')
    .setDMPermission(false)
    .addSubcommand((s) =>
      s.setName('add').setDescription('Add a word that gets deleted automatically')
        .addStringOption((o) => o.setName('word').setDescription('The word').setRequired(true))
        .addBooleanOption((o) =>
          o.setName('exact').setDescription('True = only the whole word (for short words like "ass"). Default: also inside other words'),
        ),
    )
    .addSubcommand((s) =>
      s.setName('remove').setDescription('Remove a word from the list')
        .addStringOption((o) => o.setName('word').setDescription('The word').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Show the banned words'))
    .addSubcommand((s) =>
      s.setName('test').setDescription('Check if a text would be caught by the filter')
        .addStringOption((o) => o.setName('text').setDescription('Text to test').setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName('modbypass').setDescription('Should moderators/admins be allowed to say filtered words?')
        .addBooleanOption((o) => o.setName('enabled').setDescription('True = mods are not filtered. False = everyone is filtered').setRequired(true)),
    ),
  async execute(i) {
    if (!isMod(i.member))
      return i.reply({ embeds: [fail('You are not allowed to use this command.')], ephemeral: true });

    const cfg = store.guild(i.guild.id);
    const sub = i.options.getSubcommand();

    if (sub === 'list') {
      const text = cfg.badWords.length
        ? cfg.badWords.map((w) => `||${w.word}||${w.exact ? '  `exact`' : ''}`).join('\n')
        : 'The list is empty. Add a word with `/filter add`.';
      const status = `\n\n**Mods bypass the filter:** ${cfg.modBypass ? 'yes' : 'no'}`;
      return i.reply({ embeds: [info(text + status, `🚫  Banned words (${cfg.badWords.length})`)], ephemeral: true });
    }

    if (sub === 'modbypass') {
      cfg.modBypass = i.options.getBoolean('enabled');
      store.save();
      return i.reply({
        embeds: [ok(cfg.modBypass ? 'Moderators and admins are **not** filtered.' : 'Everyone is filtered, including moderators and admins.')],
        ephemeral: true,
      });
    }

    if (sub === 'test') {
      const hit = findBadWord(i.options.getString('text'), cfg.badWords);
      return i.reply({
        embeds: [hit ? embed(`This **would be deleted** (matched ||${hit}||).`, '🚫  Match', RED) : embed('This would **not** be caught.', '✅  No match', GREEN)],
        ephemeral: true,
      });
    }

    const rawWord = i.options.getString('word');
    const exactOpt = i.options.getBoolean('exact') ?? false;

    if (sub === 'add') {
      const word = normalize(rawWord, !exactOpt);
      if (!word) return i.reply({ embeds: [fail('Please give a real word.')], ephemeral: true });
      cfg.badWords = cfg.badWords.filter((w) => w.word !== word);
      cfg.badWords.push({ word, exact: exactOpt });
      store.save();
      await i.reply({ embeds: [ok(`Added ||${word}|| to the filter.`)], ephemeral: true });
      return sendLog(i.guild, embed(`${i.user} added a word to the filter.`, '🚫  Filter updated'));
    }

    const forms = [normalize(rawWord, true), normalize(rawWord, false)];
    const before = cfg.badWords.length;
    cfg.badWords = cfg.badWords.filter((w) => !forms.includes(w.word));
    store.save();
    if (cfg.badWords.length === before)
      return i.reply({ embeds: [fail('That word is not in the list.')], ephemeral: true });
    await i.reply({ embeds: [ok(`Removed ||${forms[0]}|| from the filter.`)], ephemeral: true });
    return sendLog(i.guild, embed(`${i.user} removed a word from the filter.`, '🚫  Filter updated'));
  },
};
