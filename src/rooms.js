// Join-to-create rooms. Someone joins the lobby voice channel, gets their own voice channel named after them,
// and a control panel in that channel's chat. A room is deleted 10 seconds after its owner leaves, or when it is empty.
const {
  ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
  UserSelectMenuBuilder, PermissionFlagsBits,
} = require('discord.js');
const store = require('./store');
const { personEmbed, ok, fail, BRAND } = require('./utils');

const DELETE_GRACE_MS = 10_000; // after the owner leaves or the room empties
const timers = new Map(); // channelId -> timeout

const cfgOf = (guildId) => store.guild(guildId).rooms;

function forget(guildId, channelId) {
  clearTimeout(timers.get(channelId));
  timers.delete(channelId);
  const c = cfgOf(guildId);
  if (c.owners[channelId]) {
    delete c.owners[channelId];
    store.save();
  }
}

function scheduleCheck(guild, channelId) {
  clearTimeout(timers.get(channelId));
  timers.set(
    channelId,
    setTimeout(async () => {
      timers.delete(channelId);
      const ch = guild.channels.cache.get(channelId);
      if (!ch) return forget(guild.id, channelId);
      const owner = cfgOf(guild.id).owners[channelId];
      const ownerHere = ch.members.has(owner);
      const humans = ch.members.filter((m) => !m.user.bot).size;
      // Delete when the owner has left, or when nobody is left
      if (!ownerHere || humans === 0) {
        await ch.delete('Empty join-to-create room').catch(() => {});
        forget(guild.id, channelId);
      }
    }, DELETE_GRACE_MS),
  );
}

// Rooms left over from before a restart: delete empty ones, keep the rest
function cleanup(client) {
  for (const guild of client.guilds.cache.values()) {
    for (const channelId of Object.keys(cfgOf(guild.id).owners)) {
      if (!guild.channels.cache.has(channelId)) forget(guild.id, channelId);
      else scheduleCheck(guild, channelId);
    }
  }
}

function panelRows(canLock = true) {
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('room:rename').setLabel('Rename').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('room:limit').setLabel('User limit').setEmoji('👥').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('room:lock').setLabel('Lock / unlock').setEmoji('🔒').setStyle(ButtonStyle.Secondary).setDisabled(!canLock),
  );
  const kick = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId('room:kick').setPlaceholder('Kick someone from the room…').setMinValues(1).setMaxValues(1),
  );
  const mute = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId('room:mute').setPlaceholder('Mute or unmute someone…').setMinValues(1).setMaxValues(1),
  );
  return [buttons, kick, mute];
}

const panelEmbed = (owner) =>
  personEmbed(
    owner,
    `Welcome ${owner}, this is your room.\n\n✏️ Rename  ·  👥 User limit  ·  🔒 Lock or unlock\n` +
      'Pick someone below to kick them or mute them.\n\n_Only you and admins can use this panel._',
    '🎛️  Room panel',
    BRAND,
  );

async function createRoom(member) {
  const guild = member.guild;
  const c = cfgOf(guild.id);
  const lobby = guild.channels.cache.get(c.lobby);
  if (!lobby) return;

  // one room per person: if they already have one, just move them there
  const mine = Object.entries(c.owners).find(([id, uid]) => uid === member.id && guild.channels.cache.has(id));
  if (mine) {
    await member.voice.setChannel(mine[0], 'Back to their room').catch(() => {});
    return;
  }

  const parent = (c.category && guild.channels.cache.get(c.category)) || lobby.parent || null;
  const room = await guild.channels.create({
    name: `${member.displayName}'s room`.slice(0, 100),
    type: ChannelType.GuildVoice,
    parent: parent?.id,
    reason: `Join-to-create room for ${member.user.tag}`,
  });
  c.owners[room.id] = member.id;
  store.save();

  const moved = await member.voice.setChannel(room, 'Moved to their room').then(() => true).catch(() => false);
  if (!moved) {
    forget(guild.id, room.id);
    await room.delete('Could not move the member').catch(() => {});
    return;
  }
  await room.send({ embeds: [panelEmbed(member)], components: panelRows() }).catch(() => {});
}

async function onVoiceState(oldS, newS) {
  const guild = newS.guild || oldS.guild;
  if (!guild) return;
  const c = cfgOf(guild.id);
  const member = newS.member;

  if (c.lobby && newS.channelId === c.lobby && oldS.channelId !== c.lobby && member && !member.user.bot) {
    await createRoom(member).catch((e) => console.error('Room create failed:', e.message));
  }
  if (oldS.channelId && oldS.channelId !== newS.channelId && c.owners[oldS.channelId]) scheduleCheck(guild, oldS.channelId);
  if (newS.channelId && c.owners[newS.channelId]) clearTimeout(timers.get(newS.channelId));
}

function renameModal() {
  return new ModalBuilder().setCustomId('room:renameModal').setTitle('Rename room').addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('name').setLabel('New name').setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true),
    ),
  );
}

function limitModal() {
  return new ModalBuilder().setCustomId('room:limitModal').setTitle('User limit').addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('n').setLabel('Max people (0 = no limit, up to 99)').setStyle(TextInputStyle.Short).setMaxLength(2).setRequired(true),
    ),
  );
}

// Every panel action: buttons, the kick/mute pickers and the two popups
async function handle(i) {
  const guild = i.guild;
  const room = i.channel;
  const c = cfgOf(guild.id);
  const owner = room && c.owners[room.id];
  if (!owner) return i.reply({ embeds: [fail('This is not a room anymore.')], ephemeral: true });
  if (i.user.id !== owner && !i.memberPermissions?.has(PermissionFlagsBits.Administrator))
    return i.reply({ embeds: [fail('Only the room owner can use this panel.')], ephemeral: true });

  try {
    switch (i.customId) {
      case 'room:rename':
        return i.showModal(renameModal());
      case 'room:renameModal': {
        const name = i.fields.getTextInputValue('name').trim();
        await room.setName(name);
        return i.reply({ embeds: [ok(`Renamed to **${name}**.`)], ephemeral: true });
      }
      case 'room:limit':
        return i.showModal(limitModal());
      case 'room:limitModal': {
        const n = parseInt(i.fields.getTextInputValue('n'), 10);
        if (!Number.isFinite(n) || n < 0 || n > 99) return i.reply({ embeds: [fail('Pick a number from 0 to 99.')], ephemeral: true });
        await room.setUserLimit(n);
        return i.reply({ embeds: [ok(n ? `The room is limited to **${n}** people.` : 'The room has no limit now.')], ephemeral: true });
      }
      case 'room:lock': {
        const everyone = room.permissionOverwrites.cache.get(guild.roles.everyone.id);
        const locked = !!everyone?.deny.has(PermissionFlagsBits.Connect);
        await room.permissionOverwrites.edit(guild.roles.everyone, { Connect: locked ? null : false });
        return i.reply({ embeds: [ok(locked ? 'The room is **unlocked**.' : 'The room is **locked**. New people cannot join.')], ephemeral: true });
      }
      case 'room:kick': {
        const targetId = i.values[0];
        if (targetId === owner) return i.reply({ embeds: [fail("You can't kick yourself.")], ephemeral: true });
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (!target || target.voice.channelId !== room.id)
          return i.reply({ embeds: [fail('That person is not in this room.')], ephemeral: true });
        await target.voice.disconnect(`Kicked from the room by ${i.user.tag}`);
        return i.reply({ embeds: [ok(`Kicked **${target.displayName}** from the room.`)], ephemeral: true });
      }
      case 'room:mute': {
        const targetId = i.values[0];
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (!target || target.voice.channelId !== room.id)
          return i.reply({ embeds: [fail('That person is not in this room.')], ephemeral: true });
        const muteNow = !target.voice.serverMute;
        await target.voice.setMute(muteNow, `Room mute by ${i.user.tag}`);
        return i.reply({ embeds: [ok(`${muteNow ? 'Muted' : 'Unmuted'} **${target.displayName}**.`)], ephemeral: true });
      }
      default:
        return i.reply({ embeds: [fail('Unknown room action.')], ephemeral: true });
    }
  } catch (e) {
    console.error('Room action failed:', e.message);
    const msg = { embeds: [fail(`That didn't work: ${e.message}`)], ephemeral: true };
    if (i.deferred || i.replied) i.followUp(msg).catch(() => {});
    else i.reply(msg).catch(() => {});
  }
}

module.exports = { onVoiceState, handle, cleanup, forget, panelRows };
