require('dotenv').config();
process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || require('ffmpeg-static');

const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Partials, Collection, AuditLogEvent, Events } = require('discord.js');
const { Player } = require('discord-player');
const { DefaultExtractors } = require('@discord-player/extractor');
const { YoutubeiExtractor } = require('discord-player-youtubei');

const store = require('./store');
const { embed, isMod, sendLog } = require('./utils');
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

// ---------- music ----------
const player = new Player(client);
(async () => {
  await player.extractors.register(YoutubeiExtractor, { cookie: process.env.YT_COOKIE || undefined });
  await player.extractors.loadMulti(DefaultExtractors);
})().catch((e) => console.error('Music setup failed:', e));

player.events.on('playerStart', (queue, track) => {
  queue.metadata?.channel
    ?.send({ embeds: [embed(`**${track.title}**\n${track.author}`, 'Now playing')] })
    .catch(() => {});
});
player.events.on('error', (_q, e) => console.error('Player error:', e));
player.events.on('playerError', (_q, e) => console.error('Stream error:', e));

// ---------- ready ----------
client.once(Events.ClientReady, async (c) => {
  console.log(`Voltun is online as ${c.user.tag}`);
  await c.application.commands.set([]); // clears old global commands from other projects
  c.user.setPresence({ activities: [{ name: '/help | Voltun' }] });
  for (const guild of c.guilds.cache.values()) await registerCommands(guild);
});
client.on(Events.GuildCreate, registerCommands);

// ---------- slash commands ----------
client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand()) return;
  const cmd = client.commands.get(i.commandName);
  if (!cmd) return;
  if (!i.guild) return i.reply({ content: 'Use Voltun commands inside a server.', ephemeral: true });
  try {
    await cmd.execute(i);
  } catch (e) {
    console.error(`Error in /${i.commandName}:`, e);
    const msg = { embeds: [embed('Something went wrong running that command.')], ephemeral: true };
    if (i.deferred || i.replied) i.followUp(msg).catch(() => {});
    else i.reply(msg).catch(() => {});
  }
});

// ---------- word filter ----------
const filterDeleted = new Set();

client.on(Events.MessageCreate, async (m) => {
  if (!m.guild || m.author.bot || !m.content) return;
  const cfg = store.guild(m.guild.id);
  if (!cfg.badWords.length) return;
  if (isMod(m.member)) return; // mods and admins are never filtered

  const hit = findBadWord(m.content, cfg.badWords);
  if (!hit) return;

  filterDeleted.add(m.id);
  setTimeout(() => filterDeleted.delete(m.id), 30_000);
  try {
    await m.delete();
  } catch (e) {
    console.error('Filter could not delete (give Voltun Manage Messages):', e.message);
    return;
  }

  m.channel
    .send({ content: `${m.author}, that word isn't allowed here.`, allowedMentions: { users: [m.author.id] } })
    .then((w) => setTimeout(() => w.delete().catch(() => {}), 4000))
    .catch(() => {});

  sendLog(
    m.guild,
    embed(null, 'Message removed by word filter').addFields(
      { name: 'Author', value: `${m.author} (${m.author.id})`, inline: true },
      { name: 'Channel', value: `${m.channel}`, inline: true },
      { name: 'Matched word', value: `||${hit}||`, inline: true },
      { name: 'Message', value: `||${m.content.slice(0, 1000)}||` },
    ),
  );
});

// ---------- logs: deleted + edited messages ----------
client.on(Events.MessageDelete, async (m) => {
  if (!m.guild || filterDeleted.has(m.id)) return;
  if (m.author?.bot) return;

  const e = embed(null, 'Message deleted').addFields({ name: 'Channel', value: `${m.channel}`, inline: true });
  e.addFields({
    name: 'Author',
    value: m.author ? `${m.author} (${m.author.id})` : 'Unknown (message was not cached)',
    inline: true,
  });
  e.addFields({
    name: 'Content',
    value: m.content ? m.content.slice(0, 1000) : m.partial ? '_Unknown (message was sent before the bot started)_' : '_No text_',
  });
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
  if (oldM.content === newM.content) return; // embeds loading, pins, etc.
  sendLog(
    newM.guild,
    embed(`[Jump to message](${newM.url})`, 'Message edited').addFields(
      { name: 'Author', value: `${newM.author} (${newM.author?.id})`, inline: true },
      { name: 'Channel', value: `${newM.channel}`, inline: true },
      { name: 'Before', value: oldM.content ? oldM.content.slice(0, 1000) : '_Unknown_' },
      { name: 'After', value: newM.content ? newM.content.slice(0, 1000) : '_No text_' },
    ),
  );
});

process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
client.login(process.env.DISCORD_TOKEN);
