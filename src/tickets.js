// Support tickets. Members pick a topic, a private channel opens with a numbered ticket.
// Staff can claim it, add or remove people, and close it with a reason. The transcript goes to the tickets log
// and is DM'd to the person who opened it.
const {
  ChannelType, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder,
} = require('discord.js');
const store = require('./store');
const { embed, personEmbed, serverEmbed, ok, fail, isMod, sendLog, BRAND, RED, GREEN, AMBER } = require('./utils');

const TOPICS = [
  { value: 'support', label: 'General support', emoji: '💬', description: 'Questions or help with the server' },
  { value: 'report', label: 'Report a member', emoji: '🚩', description: 'Report someone breaking the rules' },
  { value: 'appeal', label: 'Appeal a punishment', emoji: '⚖️', description: 'Ask for a warning, mute or ban to be reviewed' },
  { value: 'other', label: 'Something else', emoji: '📝', description: 'Anything not listed above' },
];
const topicOf = (v) => TOPICS.find((t) => t.value === v) || TOPICS[TOPICS.length - 1];
const ticketsOf = (guildId) => store.guild(guildId).tickets;

const topicRow = () =>
  new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('ticket:topic')
      .setPlaceholder('What do you need help with?')
      .addOptions(TOPICS.map((t) => ({ label: t.label, value: t.value, description: t.description, emoji: { name: t.emoji } }))),
  );

function ticketComponents(claimed) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket:claim').setLabel(claimed ? 'Claimed' : 'Claim').setEmoji('✋')
        .setStyle(ButtonStyle.Success).setDisabled(claimed),
      new ButtonBuilder().setCustomId('ticket:close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
    ),
  ];
}

function welcomeEmbed(owner, topic, number, claimedBy) {
  const ownerId = owner.id;
  return personEmbed(owner, 
    `Hi <@${ownerId}>, thanks for reaching out.\nTell us what happened and add anything that helps: details, links or screenshots.\n\n` +
      '_Only you and the staff team can see this channel._',
    `🎫  Ticket #${number}  ·  ${topic.label}`,
    BRAND,
  ).addFields(
    { name: 'Opened by', value: `<@${ownerId}>`, inline: true },
    { name: 'Status', value: claimedBy ? `🟢  Claimed by <@${claimedBy}>` : '🟡  Waiting for staff', inline: true },
    { name: 'Topic', value: `${topic.emoji}  ${topic.label}`, inline: true },
  );
}

function panelEmbed(guild) {
  const e = embed(
    'Need help? Pick a topic below and a private channel opens with our staff team.\n\n' +
      '⏱️  Most tickets get a reply within a few hours.\n🔒  Only you and staff can see your ticket.\n🙏  Please don’t open duplicates.',
    '🎫  Support center',
    BRAND,
  );
  const icon = guild.iconURL({ size: 256 });
  if (icon) e.setThumbnail(icon);
  return e;
}

async function postPanel(guild) {
  const cfg = ticketsOf(guild.id);
  const ch = cfg.panelChannel && guild.channels.cache.get(cfg.panelChannel);
  if (!ch?.isTextBased()) throw new Error('Set a panel channel first.');
  if (cfg.panelMessage) {
    const old = await ch.messages.fetch(cfg.panelMessage).catch(() => null);
    if (old) await old.delete().catch(() => {});
  }
  const msg = await ch.send({ embeds: [panelEmbed(guild)], components: [topicRow()] });
  cfg.panelMessage = msg.id;
  store.save();
  return msg;
}

const canManage = (i, entry) => entry.owner === i.user.id || isMod(i.member);

// Reply whether or not the interaction was already deferred
const send = (i, payload) => (i.deferred || i.replied ? i.editReply(payload) : i.reply(payload));

async function open(i, topicValue) {
  await i.deferReply({ ephemeral: true });
  const guild = i.guild;
  const cfg = ticketsOf(guild.id);

  const mine = Object.entries(cfg.open).find(([id, t]) => t.owner === i.user.id && guild.channels.cache.has(id));
  if (mine) return i.editReply({ embeds: [fail(`You already have an open ticket: <#${mine[0]}>`)] });

  const topic = topicOf(topicValue);
  cfg.counter = (cfg.counter || 0) + 1;
  const number = String(cfg.counter).padStart(4, '0');

  const staff = store.guild(guild.id).modRoles.filter((id) => guild.roles.cache.has(id));
  const allowStaff = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory];
  const ch = await guild.channels
    .create({
      name: `ticket-${number}-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90),
      type: ChannelType.GuildText,
      parent: cfg.category && guild.channels.cache.has(cfg.category) ? cfg.category : undefined,
      topic: `Ticket #${number} · ${topic.label} · ${i.user.tag} (${i.user.id})`,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: i.user.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks],
        },
        {
          id: guild.client.user.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages],
        },
        ...staff.map((id) => ({ id, allow: allowStaff })),
      ],
      reason: `Ticket #${number} opened by ${i.user.tag}`,
    })
    .catch((e) => {
      console.error('Ticket create failed:', e.message);
      return null;
    });
  if (!ch) return i.editReply({ embeds: [fail("I couldn't create your ticket. Check that I have Manage Channels.")] });

  cfg.open[ch.id] = { owner: i.user.id, topic: topic.value, number, claimedBy: null, opened: Date.now() };
  store.save();

  await ch.send({
    content: `${i.user}`,
    embeds: [welcomeEmbed(i.user, topic, number, null)],
    components: ticketComponents(false),
    allowedMentions: { users: [i.user.id] },
  });
  sendLog(guild, personEmbed(i.user, `${i.user} opened **#${number}**: ${topic.label}\n<#${ch.id}>`, '🎫  Ticket opened', GREEN), 'tickets');
  return i.editReply({ embeds: [ok(`Your ticket is ready: <#${ch.id}>`, 'Ticket created')] });
}

async function claim(i) {
  const cfg = ticketsOf(i.guild.id);
  const entry = cfg.open[i.channelId];
  if (!entry) return i.reply({ embeds: [fail('This is not an open ticket.')], ephemeral: true });
  if (!isMod(i.member)) return i.reply({ embeds: [fail('Only staff can claim tickets.')], ephemeral: true });
  if (entry.claimedBy) return i.reply({ embeds: [fail(`Already claimed by <@${entry.claimedBy}>.`)], ephemeral: true });

  entry.claimedBy = i.user.id;
  store.save();
  const topic = topicOf(entry.topic);
  const owner = await i.client.users.fetch(entry.owner).catch(() => null);
  if (owner) await i.message.edit({ embeds: [welcomeEmbed(owner, topic, entry.number, i.user.id)], components: ticketComponents(true) }).catch(() => {});
  return i.reply({ embeds: [personEmbed(i.user, `${i.user} claimed this ticket and will help from here.`, '✋  Claimed', GREEN)] });
}

function closeModal() {
  return new ModalBuilder().setCustomId('ticket:closeModal').setTitle('Close this ticket').addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('reason').setLabel('Reason (the owner sees this)').setStyle(TextInputStyle.Paragraph)
        .setMaxLength(300).setRequired(false),
    ),
  );
}

// Button or /ticket close: show the reason popup, if the person may close this ticket
async function askClose(i) {
  const entry = ticketsOf(i.guild.id).open[i.channelId];
  if (!entry) return i.reply({ embeds: [fail('This is not an open ticket.')], ephemeral: true });
  if (!canManage(i, entry)) return i.reply({ embeds: [fail('Only the ticket owner or staff can close this ticket.')], ephemeral: true });
  return i.showModal(closeModal());
}

async function close(i, reason) {
  await i.deferReply();
  const guild = i.guild;
  const cfg = ticketsOf(guild.id);
  const ch = i.channel;
  const entry = cfg.open[ch.id];
  if (!entry) return i.editReply({ embeds: [fail('This is not an open ticket.')] });
  if (!canManage(i, entry)) return i.editReply({ embeds: [fail('Only the ticket owner or staff can close this ticket.')] });

  const topic = topicOf(entry.topic);
  const msgs = await ch.messages.fetch({ limit: 100 }).catch(() => null);
  const body = msgs
    ? [...msgs.values()].reverse().map((m) => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || (m.attachments.size ? '[attachment]' : '')}`).join('\n')
    : '(could not load messages)';
  const header = `Ticket #${entry.number} · ${topic.label}\nOpened by <${entry.owner}>\nClosed by ${i.user.tag}\nReason: ${reason || 'none'}\n\n`;
  const buf = Buffer.from(header + body, 'utf8');
  const fileName = `transcript-${entry.number}.txt`;

  await i.editReply({
    embeds: [
      personEmbed(i.user, `Closed by ${i.user}.\n**Reason:** ${reason || 'No reason given'}\n\n_This channel will be deleted in 10 seconds._`, `🔒  Ticket #${entry.number} closed`, RED),
    ],
  });
  sendLog(
    guild,
    personEmbed(i.user, null, `🔒  Ticket #${entry.number} closed`, RED).addFields(
      { name: 'Topic', value: topic.label, inline: true },
      { name: 'Owner', value: `<@${entry.owner}>`, inline: true },
      { name: 'Closed by', value: `${i.user}`, inline: true },
      { name: 'Reason', value: reason || 'None' },
    ),
    'tickets',
    [new AttachmentBuilder(buf, { name: fileName })],
  );

  const owner = await guild.client.users.fetch(entry.owner).catch(() => null);
  owner
    ?.send({
      embeds: [serverEmbed(guild, `Your ticket **#${entry.number}** (${topic.label}) was closed.\n**Reason:** ${reason || 'No reason given'}`, '🔒  Ticket closed', AMBER)],
      files: [new AttachmentBuilder(buf, { name: fileName })],
    })
    .catch(() => {});

  delete cfg.open[ch.id];
  store.save();
  setTimeout(() => ch.delete('Ticket closed').catch(() => {}), 10_000);
}

async function addMember(i, user) {
  const entry = ticketsOf(i.guild.id).open[i.channelId];
  if (!entry) return i.reply({ embeds: [fail('This is not an open ticket.')], ephemeral: true });
  if (!canManage(i, entry)) return i.reply({ embeds: [fail('Only the ticket owner or staff can add people.')], ephemeral: true });
  await i.channel.permissionOverwrites.edit(user.id, {
    ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true, EmbedLinks: true,
  });
  return i.reply({ embeds: [ok(`${user} can now see this ticket.`)] });
}

async function removeMember(i, user) {
  const entry = ticketsOf(i.guild.id).open[i.channelId];
  if (!entry) return i.reply({ embeds: [fail('This is not an open ticket.')], ephemeral: true });
  if (!canManage(i, entry)) return i.reply({ embeds: [fail('Only the ticket owner or staff can remove people.')], ephemeral: true });
  if (user.id === entry.owner) return i.reply({ embeds: [fail("You can't remove the person who opened the ticket.")], ephemeral: true });
  await i.channel.permissionOverwrites.delete(user.id).catch(() => {});
  return i.reply({ embeds: [ok(`${user} was removed from this ticket.`)] });
}

// Button and menu and modal interactions with a "ticket:" id
async function handle(i) {
  try {
    if (i.isStringSelectMenu() && i.customId === 'ticket:topic') return open(i, i.values[0]);
    if (i.isButton() && i.customId === 'ticket:open')
      return i.reply({ embeds: [embed('Pick a topic and I will open your ticket.', '🎫  New ticket', BRAND)], components: [topicRow()], ephemeral: true });
    if (i.isButton() && i.customId === 'ticket:claim') return claim(i);
    if (i.isButton() && i.customId === 'ticket:close') return askClose(i);
    if (i.isModalSubmit() && i.customId === 'ticket:closeModal')
      return close(i, i.fields.getTextInputValue('reason').trim() || null);
  } catch (e) {
    console.error('Ticket error:', e);
    return send(i, { embeds: [fail('Something went wrong with the ticket.')], ephemeral: true }).catch(() => {});
  }
}

// A ticket channel was deleted by hand: forget it
function forget(guild, channelId) {
  const cfg = ticketsOf(guild.id);
  if (cfg.open[channelId]) {
    delete cfg.open[channelId];
    store.save();
  }
}

module.exports = { postPanel, handle, askClose, close, addMember, removeMember, forget, TOPICS };
