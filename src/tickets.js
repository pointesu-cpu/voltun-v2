// Support tickets: a panel with an "Open a ticket" button. Each ticket is a private channel.
const {
  ChannelType, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder,
} = require('discord.js');
const store = require('./store');
const { embed, ok, fail, isMod, sendLog, BRAND, RED } = require('./utils');

const openRow = () =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:open').setLabel('Open a ticket').setEmoji('🎫').setStyle(ButtonStyle.Primary),
  );
const closeRow = () =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:close').setLabel('Close ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );

async function postPanel(guild) {
  const cfg = store.guild(guild.id).tickets;
  const ch = cfg.panelChannel && guild.channels.cache.get(cfg.panelChannel);
  if (!ch?.isTextBased()) throw new Error('Set a panel channel first.');
  if (cfg.panelMessage) {
    const old = await ch.messages.fetch(cfg.panelMessage).catch(() => null);
    if (old) await old.delete().catch(() => {});
  }
  const msg = await ch.send({
    embeds: [embed('Need help? Press the button and a private channel opens with the staff team.', '🎫  Support tickets', BRAND)],
    components: [openRow()],
  });
  cfg.panelMessage = msg.id;
  store.save();
  return msg;
}

async function open(i) {
  const guild = i.guild;
  const cfg = store.guild(guild.id).tickets;

  const mine = Object.entries(cfg.open).find(([chId, uid]) => uid === i.user.id && guild.channels.cache.has(chId));
  if (mine) return i.reply({ embeds: [fail(`You already have a ticket: <#${mine[0]}>`)], ephemeral: true });

  const staff = store.guild(guild.id).modRoles.filter((id) => guild.roles.cache.has(id));
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: i.user.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles],
    },
    {
      id: guild.client.user.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages],
    },
    ...staff.map((id) => ({
      id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
    })),
  ];

  const name = `ticket-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90) || 'ticket';
  const ch = await guild.channels
    .create({
      name,
      type: ChannelType.GuildText,
      parent: cfg.category && guild.channels.cache.has(cfg.category) ? cfg.category : undefined,
      topic: `Ticket for ${i.user.tag} (${i.user.id})`,
      permissionOverwrites: overwrites,
      reason: `Ticket opened by ${i.user.tag}`,
    })
    .catch((e) => {
      console.error('Ticket create failed:', e.message);
      return null;
    });
  if (!ch) return i.reply({ embeds: [fail("I couldn't create your ticket. Check that I have Manage Channels.")], ephemeral: true });

  cfg.open[ch.id] = i.user.id;
  store.save();
  await ch.send({
    content: `${i.user}`,
    embeds: [embed('Thanks for opening a ticket. Describe what you need and a staff member will reply soon.\nPress **Close ticket** when you are done.', '🎫  Ticket', BRAND)],
    components: [closeRow()],
    allowedMentions: { users: [i.user.id] },
  });
  await i.reply({ embeds: [ok(`Your ticket is ready: <#${ch.id}>`)], ephemeral: true });
}

async function close(i) {
  const guild = i.guild;
  const cfg = store.guild(guild.id).tickets;
  const ch = i.channel;
  const owner = cfg.open[ch.id];
  if (!owner) return i.reply({ embeds: [fail('This is not an open ticket channel.')], ephemeral: true });
  if (owner !== i.user.id && !isMod(i.member))
    return i.reply({ embeds: [fail('Only the ticket owner or staff can close this ticket.')], ephemeral: true });

  await i.reply({ embeds: [ok('Closing this ticket in 5 seconds…')] });

  // transcript: the last 100 messages, oldest first
  const msgs = await ch.messages.fetch({ limit: 100 }).catch(() => null);
  const lines = msgs
    ? [...msgs.values()].reverse().map((m) => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || (m.attachments.size ? '[attachment]' : '')}`)
    : ['(could not load messages)'];
  const file = new AttachmentBuilder(Buffer.from(lines.join('\n') || '(empty)', 'utf8'), { name: `transcript-${ch.name}.txt` });

  sendLog(
    guild,
    embed(`Ticket \`${ch.name}\` was closed by ${i.user}.`, '🔒  Ticket closed', RED).addFields(
      { name: 'Owner', value: `<@${owner}>`, inline: true },
      { name: 'Messages', value: `${lines.length}`, inline: true },
    ),
    'tickets',
    [file],
  );

  delete cfg.open[ch.id];
  store.save();
  setTimeout(() => ch.delete('Ticket closed').catch(() => {}), 5000);
}

// A ticket channel was deleted by hand: forget it
function forget(guild, channelId) {
  const cfg = store.guild(guild.id).tickets;
  if (cfg.open[channelId]) {
    delete cfg.open[channelId];
    store.save();
  }
}

module.exports = { postPanel, open, close, forget };
