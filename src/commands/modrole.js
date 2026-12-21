const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('../store');
const { ok, info } = require('../utils');

const quiet = { parse: [] };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('modrole')
    .setDescription('Choose which roles can use the moderator commands')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addSubcommand((s) =>
      s.setName('add').setDescription('Allow a role to use moderator commands')
        .addRoleOption((o) => o.setName('role').setDescription('The role').setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName('remove').setDescription('Stop a role from using moderator commands')
        .addRoleOption((o) => o.setName('role').setDescription('The role').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Show the current moderator roles')),
  async execute(i) {
    const cfg = store.guild(i.guild.id);
    const sub = i.options.getSubcommand();

    if (sub === 'list') {
      const text = cfg.modRoles.length
        ? cfg.modRoles.map((id) => `🛡️  <@&${id}>`).join('\n')
        : 'No mod roles yet. Add one with `/modrole add`.\n_Administrators can always use mod commands._';
      return i.reply({ embeds: [info(text, '🛡️  Moderator roles')], allowedMentions: quiet });
    }

    const role = i.options.getRole('role');
    if (sub === 'add') {
      if (!cfg.modRoles.includes(role.id)) cfg.modRoles.push(role.id);
      store.save();
      return i.reply({ embeds: [ok(`${role} can now use the moderator commands.`)], allowedMentions: quiet });
    }
    cfg.modRoles = cfg.modRoles.filter((id) => id !== role.id);
    store.save();
    return i.reply({ embeds: [ok(`${role} can no longer use the moderator commands.`)], allowedMentions: quiet });
  },
};
