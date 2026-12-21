require('dotenv').config();

const fs = require('fs');
const path = require('path');
const {
  Client, GatewayIntentBits, Partials, Collection, Events, PermissionFlagsBits,
} = require('discord.js');

const store = require('./store');
const music = require('./music');
const logs = require('./logs');
const antinuke = require('./antinuke');
const levels = require('./levels');
const tickets = require('./tickets');
const rooms = require('./rooms');
const welcome = require('./welcome');
const dashboard = require('./dashboard');
const { personEmbed, embed, fail, isMod, sendLog, setBrandIcon, AMBER } = require('./utils');
const { findBadWord } = require('./filterlogic');

if (!process.env.DISCORD_TOKEN) {
  console.error('Missing DISCORD_TOKEN. Set it in .env (local) or in Railway Variables.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration, // bans (anti-nuke)
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent, // word filter, levels and logs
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

// Lavalink starts on its own, so wait for it before rejoining "/stay" channels
async function rejoinWhenMusicIsReady(c) {
  for (let n = 0; n < 60 && !music.isReady(); n++) await new Promise((r) => setTimeout(r, 2000));
  if (music.isReady()) await music.restoreStay(c);
  else console.warn('Lavalink did not come up, so /stay channels were not rejoined.');
}

// ---------- ready ----------
client.once(Events.ClientReady, async (c) => {
  console.log(`Voltun is online as ${c.user.tag}`);
  setBrandIcon(c.user.displayAvatarURL({ size: 64 }));
  c.user.setPresence({ activities: [{ name: '/help | Voltun' }] });
  for (const guild of c.guilds.cache.values()) await registerCommands(guild);
  music.init(c);
  levels.startVoiceTicker(c);
  rooms.cleanup(c);
  dashboard.start(c);
  rejoinWhenMusicIsReady(c).catch((e) => console.error('Stay rejoin failed:', e.message));
});
client.on(Events.GuildCreate, registerCommands);

// Event logs (messages, members, voice, server)
logs.register(client);

// ---------- interactions ----------
client.on(Events.InteractionCreate, async (i) => {
  try {
    if (i.isStringSelectMenu() && i.customId === 'help:menu') return client.commands.get('help').handleMenu(i);
    if (i.isButton() && i.guild && i.customId.startsWith('music:')) return music.handleButton(i);
    if (i.guild && i.customId?.startsWith('room:') && (i.isButton() || i.isUserSelectMenu() || i.isModalSubmit()))
      return rooms.handle(i);
    if (i.guild && i.customId?.startsWith('ticket:') && (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()))
      return tickets.handle(i);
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

// Bot got kicked or moved out of voice: rejoin if /stay is on
client.on(Events.VoiceStateUpdate, (oldS, newS) => {
  music.onVoiceStateUpdate(oldS, newS).catch((e) => console.error('Voice state error:', e.message));
  rooms.onVoiceState(oldS, newS).catch((e) => console.error('Rooms error:', e.message));
});

// ---------- anti-nuke ----------
client.on(Events.GuildMemberAdd, (m) => welcome.onJoin(m).catch((e) => console.error('Join error:', e.message)));
client.on(Events.GuildMemberRemove, (m) => antinuke.onMemberRemove(m).catch(() => {}));
client.on(Events.GuildBanAdd, (ban) => antinuke.onBan(ban).catch(() => {}));
client.on(Events.ChannelDelete, (ch) => {
  if (ch.guild) tickets.forget(ch.guild, ch.id);
  antinuke.onChannelDelete(ch).catch(() => {});
});
client.on(Events.GuildRoleDelete, (role) => antinuke.onRoleDelete(role).catch(() => {}));

// ---------- messages: word filter + levels ----------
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
    return;
  }

  logs.markDeleted(m.id);
  try {
    await m.delete();
  } catch (e) {
    console.error('Filter could not delete:', e.message);
    return;
  }

  m.channel
    .send({
      embeds: [personEmbed(m.author, `${m.author}, that word isn't allowed here.`, '🚫  Watch your language', 0xed4245)],
      allowedMentions: { users: [m.author.id] },
    })
    .then((w) => setTimeout(() => w.delete().catch(() => {}), 4000))
    .catch(() => {});

  sendLog(
    m.guild,
    personEmbed(m.author, null, '🚫  Message removed by word filter', 0xed4245).addFields(
      { name: 'Author', value: `${m.author} (${m.author.id})`, inline: true },
      { name: 'Channel', value: `${m.channel}`, inline: true },
      { name: 'Matched word', value: `||${hit}||`, inline: true },
      { name: 'Message', value: `||${m.content.slice(0, 1000)}||` },
    ),
    'moderation',
  );
}

client.on(Events.MessageCreate, (m) => {
  runFilter(m).catch((e) => console.error('Filter error:', e));
  levels.onMessage(m).catch((e) => console.error('Levels error:', e.message));
});
client.on(Events.MessageUpdate, (oldM, newM) => {
  if (newM.partial) return;
  runFilter(newM).catch(() => {}); // catch people editing a bad word in
});

process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
client.login(process.env.DISCORD_TOKEN);
