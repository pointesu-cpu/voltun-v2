// Voltun music engine: yt-dlp (search + stream) -> @discordjs/voice
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const {
  joinVoiceChannel, createAudioPlayer, createAudioResource, entersState,
  AudioPlayerStatus, VoiceConnectionStatus, StreamType, NoSubscriberBehavior,
} = require('@discordjs/voice');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { embed, info, fmtTime } = require('./utils');

const BIN_DIR = path.join(__dirname, '..', 'bin');
const WIN = process.platform === 'win32';
const BIN = process.env.YTDLP_PATH || path.join(BIN_DIR, WIN ? 'yt-dlp.exe' : 'yt-dlp');

function assetName() {
  if (WIN) return 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  return process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
}

let cookiesFile = null;
if (process.env.YT_COOKIES) {
  cookiesFile = path.join(BIN_DIR, 'cookies.txt');
}

let ready = null;
function ensureYtdlp() {
  if (ready) return ready;
  ready = (async () => {
    if (!fs.existsSync(BIN)) {
      console.log('Downloading yt-dlp (one time)...');
      fs.mkdirSync(BIN_DIR, { recursive: true });
      const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${assetName()}`);
      if (!res.ok) throw new Error(`yt-dlp download failed (${res.status})`);
      fs.writeFileSync(BIN, Buffer.from(await res.arrayBuffer()));
      fs.chmodSync(BIN, 0o755);
    }
    if (cookiesFile) fs.writeFileSync(cookiesFile, process.env.YT_COOKIES.replace(/\\n/g, '\n'));
    console.log('yt-dlp ready.');
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

function baseArgs() {
  const a = ['--no-warnings', '--no-playlist', '--js-runtimes', 'node'];
  if (cookiesFile) a.push('--cookies', cookiesFile);
  return a;
}

function cleanError(text) {
  const line = (text || '').split('\n').reverse().find((l) => l.includes('ERROR')) || text || 'unknown error';
  return line.replace(/^.*ERROR:\s*/, '').replace(/\[[^\]]+\]\s*/, '').slice(0, 300);
}

// Find a track by search text or link
async function resolve(query) {
  await ensureYtdlp();
  const isUrl = /^https?:\/\//i.test(query);
  const args = [...baseArgs(), '--flat-playlist', '--dump-single-json', '--skip-download'];
  if (!isUrl) args.push('--default-search', 'ytsearch1:');
  args.push(query);
  const out = await new Promise((resolve, reject) => {
    execFile(BIN, args, { maxBuffer: 50 * 1024 * 1024, timeout: 45_000 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(cleanError(stderr || err.message)));
      resolve(stdout);
    });
  });
  let data = JSON.parse(out);
  if (data.entries) data = data.entries.filter(Boolean)[0];
  if (!data) throw new Error('No results found.');
  const thumb = data.thumbnail || data.thumbnails?.slice(-1)[0]?.url || null;
  return {
    title: data.title || 'Unknown title',
    author: data.uploader || data.channel || data.uploader_id || 'Unknown',
    url: data.webpage_url || data.url || (data.id ? `https://www.youtube.com/watch?v=${data.id}` : query),
    duration: data.duration || 0,
    thumbnail: thumb,
  };
}

const queues = new Map(); // guildId -> queue

function controls(paused = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('music:toggle').setEmoji(paused ? '▶️' : '⏸️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('music:skip').setEmoji('⏭️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('music:stop').setEmoji('⏹️').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('music:queue').setEmoji('📜').setStyle(ButtonStyle.Secondary),
  );
}

function nowPlayingEmbed(track) {
  const e = embed(`**[${track.title}](${track.url})**\n${track.author}`, '🎶  Now playing')
    .addFields(
      { name: 'Length', value: fmtTime(track.duration), inline: true },
      { name: 'Requested by', value: `${track.requestedBy}`, inline: true },
    );
  if (track.thumbnail) e.setThumbnail(track.thumbnail);
  return e;
}

function destroy(guildId) {
  const q = queues.get(guildId);
  if (!q) return;
  clearTimeout(q.idleTimer);
  q.tracks = [];
  q.current = null;
  try { q.proc?.kill('SIGKILL'); } catch {}
  try { q.player.stop(true); } catch {}
  try { q.connection.destroy(); } catch {}
  queues.delete(guildId);
}

async function playNext(guildId) {
  const q = queues.get(guildId);
  if (!q) return;
  clearTimeout(q.idleTimer);

  const track = q.tracks.shift();
  if (!track) {
    q.current = null;
    q.idleTimer = setTimeout(() => destroy(guildId), 120_000); // leave after 2 min of silence
    return;
  }
  q.current = track;
  try { q.proc?.kill('SIGKILL'); } catch {}

  try {
    await ensureYtdlp();
    const args = [...baseArgs(), '-f', 'bestaudio/best', '-o', '-', '-q', track.url];
    const proc = spawn(BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    q.proc = proc;
    let stderr = '';
    let gotData = false;
    proc.stderr.on('data', (d) => (stderr = (stderr + d).slice(-2000)));
    proc.stdout.once('data', () => (gotData = true));
    proc.on('close', (code) => {
      if (code !== 0 && !gotData && q.proc === proc) {
        q.textChannel
          ?.send({ embeds: [embed(`❌  Couldn't play **${track.title}**\n\`${cleanError(stderr)}\``, null, 0xed4245)] })
          .catch(() => {});
        q.player.stop(true); // triggers Idle -> next song
      }
    });
    const resource = createAudioResource(proc.stdout, { inputType: StreamType.Arbitrary, inlineVolume: true });
    resource.volume.setVolume(q.volume / 100);
    q.resource = resource;
    q.player.play(resource);

    const msg = await q.textChannel
      ?.send({ embeds: [nowPlayingEmbed(track)], components: [controls()] })
      .catch(() => null);
    q.lastMessage = msg;
  } catch (e) {
    console.error('playNext error:', e);
    q.textChannel?.send({ embeds: [embed(`❌  Playback error: ${e.message}`, null, 0xed4245)] }).catch(() => {});
    playNext(guildId);
  }
}

async function enqueue(interaction, voiceChannel, track) {
  const guild = interaction.guild;
  let q = queues.get(guild.id);

  if (!q) {
    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: true,
    });
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    } catch {
      connection.destroy();
      throw new Error("I couldn't join the voice channel. Check that I have Connect + Speak permission there.");
    }
    const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } });
    connection.subscribe(player);
    q = { connection, player, tracks: [], current: null, volume: 60, textChannel: interaction.channel, idleTimer: null };
    queues.set(guild.id, q);

    player.on(AudioPlayerStatus.Idle, () => playNext(guild.id));
    player.on('error', (e) => {
      console.error('Audio player error:', e.message);
      q.textChannel?.send({ embeds: [embed(`❌  Audio error: ${e.message}`, null, 0xed4245)] }).catch(() => {});
    });
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        destroy(guild.id);
      }
    });
  }

  q.textChannel = interaction.channel;
  q.tracks.push(track);
  const position = q.tracks.length + (q.current ? 1 : 0) - 1;
  if (!q.current) playNext(guild.id);
  return position; // 0 = playing now
}

const get = (guildId) => queues.get(guildId);

function queueEmbed(q) {
  let text = `**Now playing:** [${q.current.title}](${q.current.url}) \`${fmtTime(q.current.duration)}\``;
  const up = q.tracks.slice(0, 10);
  if (up.length) text += '\n\n' + up.map((t, n) => `\`${n + 1}.\` ${t.title} \`${fmtTime(t.duration)}\``).join('\n');
  if (q.tracks.length > 10) text += `\n…and ${q.tracks.length - 10} more`;
  return info(text, '📜  Queue');
}

module.exports = { resolve, enqueue, playNext, destroy, get, controls, queueEmbed, ensureYtdlp, nowPlayingEmbed };
