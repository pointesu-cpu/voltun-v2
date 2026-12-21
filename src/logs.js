// Event logs: messages, members, voice and server changes. Each kind posts to its own channel (see /logs).
const { Events } = require('discord.js');
const { embed, sendLog, GREEN, RED, AMBER, BLUE } = require('./utils');

// Message ids the word filter deleted itself. Those are logged by the filter, not as "deleted".
const filterDeleted = new Set();
function markDeleted(id) {
  filterDeleted.add(id);
  setTimeout(() => filterDeleted.delete(id), 30_000);
}

const ts = (ms) => `<t:${Math.floor(ms / 1000)}:f>`;

function register(client) {
  client.on(Events.MessageDelete, async (m) => {
    if (!m.guild || filterDeleted.has(m.id) || m.author?.bot) return;
    const e = embed(null, '🗑️  Message deleted', RED).addFields(
      { name: 'Channel', value: `<#${m.channelId}>`, inline: true },
      { name: 'Author', value: m.author ? `${m.author} (${m.author.id})` : 'Unknown (not cached)', inline: true },
      {
        name: 'Content',
        value: m.content ? m.content.slice(0, 1000) : m.partial ? '_Unknown (sent before the bot started)_' : '_No text_',
      },
    );
    if (m.attachments?.size)
      e.addFields({ name: 'Attachments', value: m.attachments.map((a) => a.url).join('\n').slice(0, 1000) });
    try {
      const logs = await m.guild.fetchAuditLogs({ type: 72, limit: 5 }); // MessageDelete
      const entry = logs.entries.find(
        (x) => Date.now() - x.createdTimestamp < 5000 && x.extra?.channel?.id === m.channelId && (!m.author || x.target?.id === m.author.id),
      );
      if (entry?.executor) e.addFields({ name: 'Deleted by', value: `${entry.executor}`, inline: true });
    } catch {}
    sendLog(m.guild, e, 'messages');
  });

  client.on(Events.MessageUpdate, (oldM, newM) => {
    if (!newM.guild || newM.author?.bot || oldM.content === newM.content) return;
    sendLog(
      newM.guild,
      embed(`[Jump to message](${newM.url})`, '✏️  Message edited', AMBER).addFields(
        { name: 'Author', value: `${newM.author} (${newM.author?.id})`, inline: true },
        { name: 'Channel', value: `<#${newM.channelId}>`, inline: true },
        { name: 'Before', value: oldM.content ? oldM.content.slice(0, 1000) : '_Unknown_' },
        { name: 'After', value: newM.content ? newM.content.slice(0, 1000) : '_No text_' },
      ),
      'messages',
    );
  });

  client.on(Events.GuildMemberAdd, (member) => {
    if (member.user.bot) return;
    const days = Math.floor((Date.now() - member.user.createdTimestamp) / 86400000);
    const e = embed(null, '📥  Member joined', GREEN)
      .setThumbnail(member.user.displayAvatarURL())
      .addFields(
        { name: 'User', value: `${member} (${member.id})`, inline: true },
        { name: 'Account age', value: `${days} day(s)`, inline: true },
        { name: 'Members now', value: `${member.guild.memberCount}`, inline: true },
      );
    sendLog(member.guild, e, 'members');
  });

  client.on(Events.GuildMemberRemove, (member) => {
    if (member.user?.bot) return;
    const e = embed(null, '📤  Member left', RED)
      .setThumbnail(member.user?.displayAvatarURL?.() || null)
      .addFields(
        { name: 'User', value: `${member.user?.tag || 'Unknown'} (${member.id})`, inline: true },
        { name: 'Joined', value: member.joinedTimestamp ? ts(member.joinedTimestamp) : 'Unknown', inline: true },
        { name: 'Members now', value: `${member.guild.memberCount}`, inline: true },
      );
    sendLog(member.guild, e, 'members');
  });

  client.on(Events.GuildMemberUpdate, (oldM, newM) => {
    if (!oldM.roles || newM.user.bot) return;
    const added = newM.roles.cache.filter((r) => !oldM.roles.cache.has(r.id));
    const removed = oldM.roles.cache.filter((r) => !newM.roles.cache.has(r.id));
    if (!added.size && !removed.size) return;
    const e = embed(null, '🎭  Roles changed', BLUE).addFields(
      { name: 'User', value: `${newM.user} (${newM.id})`, inline: true },
      { name: 'Added', value: added.size ? added.map((r) => `${r}`).join(' ') : 'None', inline: true },
      { name: 'Removed', value: removed.size ? removed.map((r) => `${r}`).join(' ') : 'None', inline: true },
    );
    sendLog(newM.guild, e, 'members');
  });

  client.on(Events.VoiceStateUpdate, (oldS, newS) => {
    const member = newS.member;
    if (!member || member.user.bot) return;
    let title, color, desc;
    if (!oldS.channelId && newS.channelId) {
      title = '🔊  Joined voice';
      color = GREEN;
      desc = `${member} joined <#${newS.channelId}>`;
    } else if (oldS.channelId && !newS.channelId) {
      title = '🔇  Left voice';
      color = RED;
      desc = `${member} left <#${oldS.channelId}>`;
    } else if (oldS.channelId !== newS.channelId) {
      title = '🔀  Moved voice';
      color = AMBER;
      desc = `${member} moved from <#${oldS.channelId}> to <#${newS.channelId}>`;
    } else return;
    sendLog(newS.guild, embed(desc, title, color), 'voice');
  });

  client.on(Events.ChannelCreate, (ch) => {
    if (!ch.guild) return;
    sendLog(ch.guild, embed(`${ch} (\`${ch.name}\`)`, '📁  Channel created', GREEN), 'server');
  });
  client.on(Events.ChannelDelete, (ch) => {
    if (!ch.guild) return;
    sendLog(ch.guild, embed(`\`${ch.name}\``, '📁  Channel deleted', RED), 'server');
  });
  client.on(Events.GuildRoleCreate, (role) => {
    sendLog(role.guild, embed(`${role} (\`${role.name}\`)`, '🏷️  Role created', GREEN), 'server');
  });
  client.on(Events.GuildRoleDelete, (role) => {
    sendLog(role.guild, embed(`\`${role.name}\``, '🏷️  Role deleted', RED), 'server');
  });
}

module.exports = { register, markDeleted };
