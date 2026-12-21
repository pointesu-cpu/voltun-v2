// Event logs: messages, members, voice and server changes. Each kind posts to its own channel (see /logs).
const { Events } = require('discord.js');
const { personEmbed, embed, sendLog, clip, GREEN, RED, AMBER, BLUE } = require('./utils');

// One bad event must never take the bot down: every log handler runs inside this
const safe = (fn) => (...args) => {
  try {
    const r = fn(...args);
    if (r && typeof r.catch === 'function') r.catch((e) => console.error('Log error:', e.message));
  } catch (e) {
    console.error('Log error:', e.message);
  }
};

// Join-to-create rooms are named "<name>'s room". Creating and deleting them is noise, so they are not logged.
const isRoomChannel = (ch) => !!ch.isVoiceBased?.() && /'s room$/.test(ch.name || '');

// Message ids the word filter deleted itself. Those are logged by the filter, not as "deleted".
const filterDeleted = new Set();
function markDeleted(id) {
  filterDeleted.add(id);
  setTimeout(() => filterDeleted.delete(id), 30_000);
}

const ts = (ms) => `<t:${Math.floor(ms / 1000)}:f>`;

function register(client) {
  client.on(
    Events.MessageDelete,
    safe(async (m) => {
      if (!m.guild || filterDeleted.has(m.id) || m.author?.bot) return;
      const base = m.author
        ? personEmbed(m.author, null, '🗑️  Message deleted', RED)
        : embed(null, '🗑️  Message deleted', RED);
      const e = base.addFields(
        { name: '💬  Channel', value: `<#${m.channelId}>`, inline: true },
        { name: '🕒  Sent', value: m.createdTimestamp ? ts(m.createdTimestamp) : 'Unknown', inline: true },
        {
          name: '📝  Content',
          value: m.content ? clip(m.content, 1000) : m.partial ? '_Unknown (sent before the bot started)_' : '_No text_',
        },
      );
      if (m.attachments?.size) e.addFields({ name: '📎  Attachments', value: clip(m.attachments.map((a) => a.url).join('\n'), 1000) });
      try {
        const logs = await m.guild.fetchAuditLogs({ type: 72, limit: 5 }); // MessageDelete
        const entry = logs.entries.find(
          (x) => Date.now() - x.createdTimestamp < 5000 && x.extra?.channel?.id === m.channelId && (!m.author || x.target?.id === m.author.id),
        );
        if (entry?.executor) e.addFields({ name: '🧹  Deleted by', value: `${entry.executor}`, inline: true });
      } catch {}
      sendLog(m.guild, e, 'messages');
    }),
  );

  client.on(
    Events.MessageUpdate,
    safe((oldM, newM) => {
      if (!newM.guild || !newM.author || newM.author.bot || oldM.content === newM.content) return;
      sendLog(
        newM.guild,
        personEmbed(newM.author, `[Jump to message](${newM.url})`, '✏️  Message edited', AMBER).addFields(
          { name: '💬  Channel', value: `<#${newM.channelId}>`, inline: true },
          { name: '🕒  Edited', value: ts(Date.now()), inline: true },
          { name: '📜  Before', value: clip(oldM.content, 1000) || '_Unknown_' },
          { name: '📝  After', value: clip(newM.content, 1000) || '_No text_' },
        ),
        'messages',
      );
    }),
  );

  client.on(
    Events.GuildMemberAdd,
    safe((member) => {
      if (member.user.bot) return;
      const days = Math.floor((Date.now() - member.user.createdTimestamp) / 86400000);
      sendLog(
        member.guild,
        personEmbed(member, `${member} joined the server.`, '📥  Member joined', GREEN).addFields(
          { name: '🆔  ID', value: `\`${member.id}\``, inline: true },
          { name: '🎂  Account age', value: `${days} day(s)`, inline: true },
          { name: '👥  Members now', value: `${member.guild.memberCount}`, inline: true },
        ),
        'members',
      );
    }),
  );

  client.on(
    Events.GuildMemberRemove,
    safe((member) => {
      if (member.user?.bot) return;
      const base = member.user
        ? personEmbed(member.user, `${member.user.tag} left the server.`, '📤  Member left', RED)
        : embed('Someone left the server.', '📤  Member left', RED);
      sendLog(
        member.guild,
        base.addFields(
          { name: '🆔  ID', value: `\`${member.id}\``, inline: true },
          { name: '📅  Joined', value: member.joinedTimestamp ? ts(member.joinedTimestamp) : 'Unknown', inline: true },
          { name: '👥  Members now', value: `${member.guild.memberCount}`, inline: true },
        ),
        'members',
      );
    }),
  );

  client.on(
    Events.GuildMemberUpdate,
    safe((oldM, newM) => {
      if (!oldM.roles || !newM.roles || newM.user.bot) return;
      const added = newM.roles.cache.filter((r) => !oldM.roles.cache.has(r.id));
      const removed = oldM.roles.cache.filter((r) => !newM.roles.cache.has(r.id));
      if (!added.size && !removed.size) return;
      sendLog(
        newM.guild,
        personEmbed(newM, `${newM} has new roles.`, '🎭  Roles changed', BLUE).addFields(
          { name: '➕  Added', value: clip(added.size ? added.map((r) => `${r}`).join(' ') : 'None', 1000), inline: true },
          { name: '➖  Removed', value: clip(removed.size ? removed.map((r) => `${r}`).join(' ') : 'None', 1000), inline: true },
        ),
        'members',
      );
    }),
  );

  client.on(
    Events.VoiceStateUpdate,
    safe((oldS, newS) => {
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
      sendLog(newS.guild, personEmbed(member, desc, title, color), 'voice');
    }),
  );

  client.on(
    Events.ChannelCreate,
    safe((ch) => {
      if (!ch.guild || isRoomChannel(ch)) return;
      sendLog(ch.guild, embed(`${ch} (\`${ch.name}\`)`, '📁  Channel created', GREEN), 'server');
    }),
  );
  client.on(
    Events.ChannelDelete,
    safe((ch) => {
      if (!ch.guild || isRoomChannel(ch)) return;
      sendLog(ch.guild, embed(`\`${ch.name}\``, '📁  Channel deleted', RED), 'server');
    }),
  );
  client.on(
    Events.GuildRoleCreate,
    safe((role) => sendLog(role.guild, embed(`${role} (\`${role.name}\`)`, '🏷️  Role created', GREEN), 'server')),
  );
  client.on(
    Events.GuildRoleDelete,
    safe((role) => sendLog(role.guild, embed(`\`${role.name}\``, '🏷️  Role deleted', RED), 'server')),
  );
}

module.exports = { register, markDeleted };
