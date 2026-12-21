require('dotenv').config();
process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || require('ffmpeg-static');

const fs = require('fs');
const path = require('path');
const {
  Client, GatewayIntentBits, Partials, Collection, AuditLogEvent, Events, PermissionFlagsBits,
} = require('discord.js');

const store = require('./store');
const music = require('./music');
const { embed, fail, ok, isMod, sendLog, setBrandIcon, RED, AMBER } = require('./utils');
const { findBadWord } = require('./filterlogic');

if (!process.env.DISCORD_TOKEN) {
  console.error('Missing DISCORD_TOKEN. Set it in .env (local) or in Railway Variables.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent, // needed for the word filter and logs
  ],
  partials: [Partials.Message, Partials.Channel],
});

// ---------- load commands ----------
client.commands = new Collection();
for (const file of fs.readdirSync(path.join(__dirname, 'commands'))) {
  if (!file.endsWith('.js')) continue;
  const mod = require(path.join(__dirname, 'commands', file));
  for (const cmd of Array.isArray(mod) ? mod : [mod]) client.commands.set(cmd.data.name, cmd);
}
const commandJSON = [...client.commands.values()].map((c) => c.data.toJSON());

async function registerCommands(guild) {
  try {
    await guild.commands.set(commandJSON);
  } catch (e) {
    console.error(`Could not register commands in ${guild.name}:`, e.message);
  }
}

// ---------- ready ----------
client.once(Events.ClientReady, async (c) => {
  console.log(`Voltun is online as ${c.user.tag}`);
  setBrandIcon(c.user.displayAvatarURL({ size: 64 }));
  c.user.setPresence({ activities: [{ name: '/help | Voltun' }] });
  for (const guild of c.guilds.cache.values()) await registerCommands(guild);
  // download yt-dlp in the background so the first /play is fast
  music.ensureYtdlp().catch((e) => console.error('yt-dlp setup failed:', e.message));
});
client.on(Events.GuildCreate, registerCommands);

// ---------- interactions ----------
async function handleMusicButton(i) {
  const q = music.get(i.guildId);
  if (!q) return i.reply({ embeds: [fail('Nothing is playing right now.')], ephemeral: true });
  const vc = i.member.voice.channel;
  if (!vc || vc.id !== i.guild.members.me.voice.channelId)
    return i.reply({ embeds: [fail('Join my voice channel to use these buttons.')], ephemeral: true });

  const action = i.customId.split(':')[1];
  if (action === 'toggle') {
    const paused = q.player.state.status === 'paused';
    paused ? q.player.unpause() : q.player.pause();
    return i.update({ components: [music.controls(!paused)] });
  }
  if (action === 'skip') {
    q.player.stop(true);
    return i.reply({ embeds: [ok(`Skipped by ${i.user}.`)] });
  }
  if (action === 'stop') {
    music.destroy(i.guildId);
    return i.update({ components: [] }).then(() => i.followUp({ embeds: [ok(`Stopped by ${i.user}.`)] }));
  }
  if (action === 'queue') {
    if (!q.current) return i.reply({ embeds: [fail('Nothing is playing right now.')], ephemeral: true });
    return i.reply({ embeds: [music.queueEmbed(q)], ephemeral: true });
  }
}

client.on(Events.InteractionCreate, async (i) => {
  try {
    if (i.isStringSelectMenu() && i.customId === 'help:menu') return client.commands.get('help').handleMenu(i);
    if (i.isButton() && i.customId.startsWith('music:') && i.guild) return handleMusicButton(i);
    if (!i.isChatInputCommand()) return;

    const cmd = client.commands.get(i.commandName);
    if (!cmd) return;
    if (!i.guild) return i.reply({ content: 'Use Voltun commands inside a server.', ephemeral: true });
    await cmd.execute(i);
  } catch (e) {
    console.error('Interaction error:', e);
    const msg = { embeds: [fail('Something went wrong running that.')], ephemeral: true };
    if (i.deferred || i.replied) i.followUp(msg).catch(() => {});
    else i.reply(msg).catch(() => {});
  }
});

// ---------- word filter ----------
const filterDeleted = new Set();
const warnedPerms = new Map();

async function runFilter(m) {
  if (!m.guild || !m.author || m.author.bot || !m.content) return;
  const cfg = store.guild(m.guild.id);
  if (!cfg.badWords.length) return;

  const hit = findBadWord(m.content, cfg.badWords);
  if (!hit) return;

  if (cfg.modBypass) {
    const member = m.member || (await m.guild.members.fetch(m.author.id).catch(() => null));
    if (isMod(member)) return;
  }

  const me = m.guild.members.me;
  if (!m.channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageMessages)) {
    console.error(`Filter: missing Manage Messages in #${m.channel.name} (${m.guild.name})`);
    if (Date.now() - (warnedPerms.get(m.guild.id) || 0) > 10 * 60_000) {
      warnedPerms.set(m.guild.id, Date.now());
      sendLog(m.guild, embed(`I can't delete messages in ${m.channel}. Give me the **Manage Messages** permission there.`, '⚠️  Word filter problem', AMBER));
    }
    return;
  }

  filterDeleted.add(m.id);
  setTimeout(() => filterDeleted.delete(m.id), 30_000);
  try {
    await m.delete();
  } catch (e) {
    console.error('Filter could not delete:', e.message);
    return;
  }

  m.channel
    .send({
      embeds: [embed(`${m.author}, that word isn't allowed here.`, '🚫  Watch your language', RED)],
      allowedMentions: { users: [m.author.id] },
    })
    .then((w) => setTimeout(() => w.delete().catch(() => {}), 4000))
    .catch(() => {});

  sendLog(
    m.guild,
    embed(null, '🚫  Message removed by word filter', RED).addFields(
      { name: 'Author', value: `${m.author} (${m.author.id})`, inline: true },
      { name: 'Channel', value: `${m.channel}`, inline: true },
      { name: 'Matched word', value: `||${hit}||`, inline: true },
      { name: 'Message', value: `||${m.content.slice(0, 1000)}||` },
    ),
  );
}

client.on(Events.MessageCreate, (m) => runFilter(m).catch((e) => console.error('Filter error:', e)));

// ---------- logs: deleted + edited messages ----------
client.on(Events.MessageDelete, async (m) => {
  if (!m.guild || filterDeleted.has(m.id)) return;
  if (m.author?.bot) return;

  const e = embed(null, '🗑️  Message deleted', RED).addFields(
    { name: 'Channel', value: `${m.channel}`, inline: true },
    { name: 'Author', value: m.author ? `${m.author} (${m.author.id})` : 'Unknown (not cached)', inline: true },
    {
      name: 'Content',
      value: m.content ? m.content.slice(0, 1000) : m.partial ? '_Unknown (sent before the bot started)_' : '_No text_',
    },
  );
  if (m.attachments?.size)
    e.addFields({ name: 'Attachments', value: m.attachments.map((a) => a.url).join('\n').slice(0, 1000) });

  // best effort: who deleted it (needs View Audit Log permission)
  try {
    const logs = await m.guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 5 });
    const entry = logs.entries.find(
      (x) =>
        Date.now() - x.createdTimestamp < 5000 &&
        x.extra?.channel?.id === m.channelId &&
        (!m.author || x.target?.id === m.author.id),
    );
    if (entry?.executor) e.addFields({ name: 'Deleted by', value: `${entry.executor}`, inline: true });
  } catch {}

  sendLog(m.guild, e);
});

client.on(Events.MessageUpdate, (oldM, newM) => {
  if (!newM.guild || newM.author?.bot) return;
  if (oldM.content === newM.content) return;
  runFilter(newM).catch(() => {}); // catch people editing a bad word in
  sendLog(
    newM.guild,
    embed(`[Jump to message](${newM.url})`, '✏️  Message edited', 0xfee75c).addFields(
      { name: 'Author', value: `${newM.author} (${newM.author?.id})`, inline: true },
      { name: 'Channel', value: `${newM.channel}`, inline: true },
      { name: 'Before', value: oldM.content ? oldM.content.slice(0, 1000) : '_Unknown_' },
      { name: 'After', value: newM.content ? newM.content.slice(0, 1000) : '_No text_' },
    ),
  );
});

process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
client.login(process.env.DISCORD_TOKEN);
