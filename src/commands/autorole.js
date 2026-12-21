const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('../store');
const { ok, fail, info } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('autorole')
    .setDescription('Give a role to everyone who joins')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s.setName('set').setDescription('Choose the role').addRoleOption((o) => o.setName('role').setDescription('The role').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('off').setDescription('Stop giving a role on join'))
    .addSubcommand((s) => s.setName('status').setDescription('Show the auto role')),
  async execute(i) {
    const cfg = store.guild(i.guild.id);
    const sub = i.options.getSubcommand();

    if (sub === 'status') {
      const role = cfg.autoRole && i.guild.roles.cache.get(cfg.autoRole);
      return i.reply({ embeds: [info(role ? `New members get ${role}.` : 'No auto role.', '🎭  Auto role')], ephemeral: true });
    }
    if (sub === 'off') {
      cfg.autoRole = null;
      store.save();
      return i.reply({ embeds: [ok('Auto role is off.')], ephemeral: true });
    }

    const role = i.options.getRole('role');
    if (role.managed || role.id === i.guild.id)
      return i.reply({ embeds: [fail("I can't give that role. Pick a normal role.")], ephemeral: true });
    if (role.position >= i.guild.members.me.roles.highest.position)
      return i.reply({ embeds: [fail('That role is higher than mine. Move my role above it in Server Settings > Roles.')], ephemeral: true });
    cfg.autoRole = role.id;
    store.save();
    return i.reply({ embeds: [ok(`New members will get ${role}.`)], ephemeral: true });
  },
};
