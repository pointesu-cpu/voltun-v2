// Voltun music engine. Audio and search run on a Lavalink server (via Shoukaku).
// This file owns the queues, voice connections, the "now playing" card and its buttons.
const { Shoukaku, Connectors, LoadType } = require('shoukaku');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const store = require('./store');
const { embed, personEmbed, ok, fail, fmtTime, BRAND } = require('./utils');

const IDLE_LEAVE_MS = 2 * 60_000; // leave after 2 min with an empty queue (unless /stay is on)
const MAX_PLAYLIST = 100;

let shoukaku = null;
let client = null;
const queues = new Map(); // guildId -> { player, channelId, tracks, current, volume, paused, textChannel, idleTimer, lastMessage }

// ---------- setup ----------
function init(c) {
  client = c;
  const host = process.env.LAVALINK_HOST;
  const password = process.env.LAVALINK_PASSWORD;
  if (!host || !password) {
    console.warn('Music is off: set LAVALINK_HOST and LAVALINK_PASSWORD to turn it on.');
    return;
  }
  shoukaku = new Shoukaku(
    new Connectors.DiscordJS(client),
    [
      {
        name: 'main',
        url: `${host}:${process.env.LAVALINK_PORT || 2333}`,
        auth: password,
        secure: process.env.LAVALINK_SECURE === 'true',
      },
    ],
    { moveOnDisconnect: false, resume: false, reconnectTries: 10, reconnectInterval: 5, restTimeout: 15_000 },
  );
  shoukaku.on('ready', (name) => console.log(`Lavalink node "${name}" is connected.`));
  shoukaku.on('error', (name, err) => console.error(`Lavalink node "${name}" error:`, err.message));
  shoukaku.on('close', (name, code) => console.warn(`Lavalink node "${name}" closed (code ${code}).`));
  shoukaku.on('disconnect', (name) => console.warn(`Lavalink node "${name}" disconnected.`));
}

const isReady = () => !!shoukaku?.getIdealNode();

// ---------- searching ----------
// Accepts a link or a search phrase. Returns an array of tracks (usually one).
async function resolve(query) {
  const node = shoukaku?.getIdealNode();
  if (!node) throw new Error('The music server is offline right now. Try again in a moment.');

  const isUrl = /^https?:\/\//i.test(query);
  const res = await node.rest.resolve(isUrl ? query : `ytsearch:${query}`);
  if (!res) throw new Error('The music server did not answer.');

  switch (res.loadType) {
    case LoadType.TRACK:
      return [res.data];
    case LoadType.SEARCH:
      return res.data.slice(0, 1);
    case LoadType.PLAYLIST:
      return res.data.tracks.slice(0, MAX_PLAYLIST);
    case LoadType.ERROR:
      throw new Error(res.data.message || 'Could not load that.');
    default:
      throw new Error('No results found.');
  }
}

function toTrack(t, requestedBy) {
  return {
    encoded: t.encoded,
    title: t.info.title,
    author: t.info.author,
    url: t.info.uri || 'https://discord.com',
    duration: t.info.isStream ? 0 : Math.round(t.info.length / 1000),
    thumbnail: t.info.artworkUrl || null,
    requestedBy,
  };
}

// ---------- connection + queue ----------
async function connect(guild, channelId, textChannel) {
  if (!shoukaku) throw new Error('Music is not set up on this bot yet.');

  let q = queues.get(guild.id);
  if (q) {
    if (textChannel) q.textChannel = textChannel;
    return q;
  }

  let player;
  try {
    player =
      shoukaku.players.get(guild.id) ||
      (await shoukaku.joinVoiceChannel({ guildId: guild.id, channelId, shardId: guild.shardId, deaf: true }));
  } catch (e) {
    console.error('Join voice failed:', e.message);
    await shoukaku.leaveVoiceChannel(guild.id).catch(() => {});
    throw new Error("I couldn't join that voice channel. Check that I have Connect and Speak there.");
  }

  q = {
    player,
    channelId,
    tracks: [],
    current: null,
    volume: 60,
    paused: false,
    textChannel: textChannel || null,
    idleTimer: null,
    lastMessage: null,
  };
  queues.set(guild.id, q);
  await player.setGlobalVolume(q.volume).catch(() => {});

  player.on('end', (e) => {
    if (e.reason === 'replaced' || e.reason === 'cleanup') return; // we started another track, or we are leaving
    playNext(guild.id);
  });
  player.on('exception', (e) => {
    console.error('Track exception:', e.exception?.message);
    q.textChannel
      ?.send({ embeds: [fail(`Couldn't play **${q.current?.title || 'that track'}**: ${e.exception?.message || 'unknown error'}`)] })
      .catch(() => {});
  });
  player.on('stuck', () => {
    q.textChannel?.send({ embeds: [fail('A track got stuck, skipping it.')] }).catch(() => {});
    player.stopTrack().catch(() => {});
  });

  return q;
}

// Add tracks to the queue. Starts playback if nothing is playing.
async function add(guild, channelId, textChannel, tracks) {
  const q = await connect(guild, channelId, textChannel);
  const before = q.tracks.length + (q.current ? 1 : 0);
  q.tracks.push(...tracks);
  if (!q.current) playNext(guild.id);
  return { playingNow: before === 0, position: before };
}

async function playNext(guildId) {
  const q = queues.get(guildId);
  if (!q) return;
  clearTimeout(q.idleTimer);

  const track = q.tracks.shift();
  if (!track) {
    q.current = null;
    q.paused = false;
    if (!store.guild(guildId).voice247) q.idleTimer = setTimeout(() => leave(guildId), IDLE_LEAVE_MS);
    return;
  }

  q.current = track;
  q.paused = false;
  try {
    await q.player.playTrack({ track: { encoded: track.encoded } });
  } catch (e) {
    console.error('playTrack error:', e.message);
    q.textChannel?.send({ embeds: [fail(`Couldn't play **${track.title}**: ${e.message}`)] }).catch(() => {});
    q.current = null;
    return playNext(guildId);
  }

  if (q.textChannel) {
    q.lastMessage?.edit({ components: [] }).catch(() => {});
    q.lastMessage = await q.textChannel
      .send({ embeds: [nowPlayingEmbed(track, q)], components: [controls(false)] })
      .catch(() => null);
  }
}

async function skip(guildId) {
  const q = queues.get(guildId);
  if (!q?.current) return false;
  await q.player.stopTrack().catch(() => {}); // the "end" event starts the next track
  return true;
}

async function setPaused(guildId, paused) {
  const q = queues.get(guildId);
  if (!q?.current) return false;
  q.paused = paused;
  await q.player.setPaused(paused).catch(() => {});
  return true;
}

async function setVolume(guildId, percent) {
  const q = queues.get(guildId);
  if (!q) return false;
  q.volume = percent;
  await q.player.setGlobalVolume(percent).catch(() => {});
  return true;
}

// Clear the queue and stop. Leaves the voice channel unless /stay is on.
async function stop(guildId) {
  const q = queues.get(guildId);
  if (!q) return false;
  q.tracks = [];
  q.current = null;
  await q.player.stopTrack().catch(() => {});
  if (!store.guild(guildId).voice247) await leave(guildId);
  return true;
}

// Disconnect from voice and forget the queue. Does not change the /stay setting.
async function leave(guildId) {
  const q = queues.get(guildId);
  if (q) {
    clearTimeout(q.idleTimer);
    queues.delete(guildId); // queue is gone first, so the "end" event does nothing
    q.tracks = [];
    q.current = null;
    await q.player.stopTrack().catch(() => {});
  }
  await shoukaku?.leaveVoiceChannel(guildId).catch(() => {});
}

const get = (guildId) => queues.get(guildId);

// Bring back the bot in every server where /stay is on (after a restart, or after someone moves or kicks it)
async function restoreStay(c) {
  for (const guild of c.guilds.cache.values()) {
    const channelId = store.guild(guild.id).voice247;
    if (!channelId) continue;
    const ch = guild.channels.cache.get(channelId);
    if (!ch?.isVoiceBased()) {
      store.guild(guild.id).voice247 = null;
      store.save();
      continue;
    }
    await connect(guild, channelId, null).catch((e) => console.error(`Could not rejoin ${guild.name}:`, e.message));
  }
}

// If the bot is disconnected while /stay is on, join again
async function onVoiceStateUpdate(oldS, newS) {
  if (!client || newS.id !== client.user.id) return;
  if (newS.channelId || !oldS.channelId) return;
  const guild = newS.guild;
  const channelId = store.guild(guild.id).voice247;
  if (!channelId) return;

  queues.delete(guild.id);
  await shoukaku?.leaveVoiceChannel(guild.id).catch(() => {});
  await new Promise((r) => setTimeout(r, 3000));
  if (store.guild(guild.id).voice247 !== channelId) return;
  await connect(guild, channelId, null).catch((e) => console.error('Rejoin failed:', e.message));
}

// ---------- embeds + buttons ----------
function controls(paused = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('music:toggle').setEmoji(paused ? '▶️' : '⏸️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('music:skip').setEmoji('⏭️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('music:stop').setEmoji('⏹️').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('music:queue').setEmoji('📜').setStyle(ButtonStyle.Secondary),
  );
}

// The requester's name and picture sit at the top; the artwork is the thumbnail
function nowPlayingEmbed(track, q) {
  const e = personEmbed(
    track.requestedBy,
    `**[${track.title}](${track.url})**\n🎤  ${track.author}`,
    '🎶  Now playing',
    BRAND,
  ).addFields(
    { name: '⏱️  Length', value: fmtTime(track.duration), inline: true },
    { name: '🙋  Requested by', value: `${track.requestedBy}`, inline: true },
    { name: '📚  Up next', value: q.tracks.length ? `${q.tracks.length} in queue` : 'Nothing', inline: true },
  );
  if (track.thumbnail) e.setThumbnail(track.thumbnail);
  return e;
}

function queueEmbed(q) {
  if (!q.current) return embed('Nothing is playing right now.', '📜  Queue', BRAND);
  const lines = [`**Now playing:** [${q.current.title}](${q.current.url}) \`${fmtTime(q.current.duration)}\``];
  const up = q.tracks.slice(0, 10);
  if (up.length) lines.push('', ...up.map((t, n) => `\`${n + 1}.\` ${t.title} \`${fmtTime(t.duration)}\``));
  if (q.tracks.length > 10) lines.push(`…and ${q.tracks.length - 10} more`);
  return embed(lines.join('\n'), `📜  Queue  •  ${q.tracks.length} up next`, BRAND);
}

// Buttons under the "Now playing" card
async function handleButton(i) {
  const q = queues.get(i.guildId);
  if (!q) return i.reply({ embeds: [fail('Nothing is playing right now.')], ephemeral: true });
  const vc = i.member.voice.channel;
  if (!vc || vc.id !== q.channelId)
    return i.reply({ embeds: [fail('Join my voice channel to use these buttons.')], ephemeral: true });

  const action = i.customId.split(':')[1];
  if (action === 'toggle') {
    await setPaused(i.guildId, !q.paused);
    return i.update({ components: [controls(q.paused)] });
  }
  if (action === 'skip') {
    if (!(await skip(i.guildId))) return i.reply({ embeds: [fail('Nothing is playing right now.')], ephemeral: true });
    return i.reply({ embeds: [personEmbed(i.user, `Skipped by ${i.user}.`, '⏭️  Skipped', BRAND)] });
  }
  if (action === 'stop') {
    await stop(i.guildId);
    return i.update({ components: [] }).then(() => i.followUp({ embeds: [personEmbed(i.user, `Stopped by ${i.user}.`, '⏹️  Stopped', BRAND)] }));
  }
  if (action === 'queue') return i.reply({ embeds: [queueEmbed(q)], ephemeral: true });
}

module.exports = {
  init, isReady, resolve, toTrack, connect, add, skip, setPaused, setVolume, stop, leave,
  get, queueEmbed, restoreStay, onVoiceStateUpdate, handleButton,
};
