const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('../store');
const { embed } = require('../utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('modrole')
    .setDescription('Choose which roles can use the moderator commands')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addSubcommand((s) =>
      s
        .setName('add')
        .setDescription('Allow a role to use moderator commands')
        .addRoleOption((o) => o.setName('role').setDescription('The role').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('remove')
        .setDescription('Stop a role from using moderator commands')
        .addRoleOption((o) => o.setName('role').setDescription('The role').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Show the current moderator roles')),
  async execute(i) {
    const cfg = store.guild(i.guild.id);
    const sub = i.options.getSubcommand();

    if (sub === 'list') {
      const text = cfg.modRoles.length
        ? cfg.modRoles.map((id) => `<@&${id}>`).join('\n')
        : 'No mod roles yet. Add one with `/modrole add`.\nAdministrators can always use mod commands.';
      return i.reply({ embeds: [embed(text, 'Moderator roles')], allowedMentions: { parse: [] } });
    }

    const role = i.options.getRole('role');
    if (sub === 'add') {
      if (!cfg.modRoles.includes(role.id)) cfg.modRoles.push(role.id);
      store.save();
      return i.reply({
        embeds: [embed(`${role} can now use the moderator commands.`)],
        allowedMentions: { parse: [] },
      });
    }
    cfg.modRoles = cfg.modRoles.filter((id) => id !== role.id);
    store.save();
    return i.reply({
      embeds: [embed(`${role} can no longer use the moderator commands.`)],
      allowedMentions: { parse: [] },
    });
  },
};
