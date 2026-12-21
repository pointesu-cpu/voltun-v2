const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const store = require('../store');
const levels = require('../levels');
const { personEmbed, ok, fail, info, BRAND } = require('../utils');

const bar = (p) => {
  const filled = Math.round(Math.max(0, Math.min(1, p)) * 12);
  return '▰'.repeat(filled) + '▱'.repeat(12 - filled);
};

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('level')
      .setDescription('Show your level (or someone else’s)')
      .setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Who')),
    async execute(i) {
      const user = i.options.getUser('user') || i.user;
      const s = levels.stats(i.guild.id, user.id);
      const e = personEmbed(
        user,
        `**Level ${s.level}**  ·  ${s.xp} XP  ·  rank #${s.rank ?? '—'}\n\`${bar(s.progress)}\`  ${s.toNext} XP to level ${s.level + 1}`,
        `⬆️  ${user.username}`,
        BRAND,
      );
      return i.reply({ embeds: [e] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('leaderboard').setDescription('Top 10 members by XP').setDMPermission(false),
    async execute(i) {
      const top = levels.top(i.guild.id, 10);
      if (!top.length) return i.reply({ embeds: [info('Nobody has XP yet. Start chatting or hop in voice!', '🏆  Leaderboard')] });
      const medals = ['🥇', '🥈', '🥉'];
      const lines = top.map((t, n) => `${medals[n] || `\`${n + 1}.\``} <@${t.id}> · level **${t.level}** · ${t.xp} XP`);
      return i.reply({ embeds: [info(lines.join('\n'), '🏆  Leaderboard')], allowedMentions: { parse: [] } });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('levels')
      .setDescription('Turn the level system on or off')
      .setDMPermission(false)
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((o) => o.setName('mode').setDescription('On or off').setRequired(true).addChoices({ name: 'On', value: 'on' }, { name: 'Off', value: 'off' }))
      .addChannelOption((o) =>
        o.setName('channel').setDescription('Where level-up messages go (leave empty for the same channel)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
    async execute(i) {
      const l = store.guild(i.guild.id).levels;
      l.enabled = i.options.getString('mode') === 'on';
      const ch = i.options.getChannel('channel');
      if (ch) l.channel = ch.id;
      store.save();
      const where = ch ? ` Level-up messages go to ${ch}.` : l.channel ? ` Level-up messages go to <#${l.channel}>.` : '';
      return i.reply({ embeds: [ok(`Levels are **${l.enabled ? 'on' : 'off'}**.${where} Rewards and amounts: use the dashboard.`)], ephemeral: true });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('levelrole')
      .setDescription('Give a role when someone reaches a level')
      .setDMPermission(false)
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((s) =>
        s.setName('add').setDescription('Add a reward')
          .addIntegerOption((o) => o.setName('level').setDescription('Level 1-500').setMinValue(1).setMaxValue(500).setRequired(true))
          .addRoleOption((o) => o.setName('role').setDescription('Role to give').setRequired(true)),
      )
      .addSubcommand((s) =>
        s.setName('remove').setDescription('Remove the reward for a level')
          .addIntegerOption((o) => o.setName('level').setDescription('Level').setMinValue(1).setMaxValue(500).setRequired(true)),
      )
      .addSubcommand((s) => s.setName('list').setDescription('Show all rewards')),
    async execute(i) {
      const l = store.guild(i.guild.id).levels;
      const sub = i.options.getSubcommand();
      if (sub === 'list') {
        const lines = Object.entries(l.rewards)
          .sort((a, b) => Number(a[0]) - Number(b[0]))
          .map(([lvl, id]) => `Level **${lvl}** → <@&${id}>`);
        return i.reply({ embeds: [info(lines.join('\n') || 'No rewards yet.', '🏅  Level rewards')], ephemeral: true });
      }
      const lvl = String(i.options.getInteger('level'));
      if (sub === 'remove') {
        delete l.rewards[lvl];
        store.save();
        return i.reply({ embeds: [ok(`Removed the reward for level ${lvl}.`)], ephemeral: true });
      }
      const role = i.options.getRole('role');
      if (role.managed || role.id === i.guild.id) return i.reply({ embeds: [fail("I can't give that role.")], ephemeral: true });
      l.rewards[lvl] = role.id;
      store.save();
      return i.reply({ embeds: [ok(`Level **${lvl}** now gives ${role}.`)], ephemeral: true });
    },
  },
];
