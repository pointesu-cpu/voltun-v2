const { SlashCommandBuilder } = require('discord.js');
const { embed, ok, fail, info } = require('../utils');
const music = require('../music');

function nothing(i) {
  return i.reply({ embeds: [fail('Nothing is playing right now.')], ephemeral: true });
}

// returns the user's voice channel, or null after replying with the reason
function voiceCheck(i) {
  const vc = i.member.voice.channel;
  if (!vc) {
    i.reply({ embeds: [fail('Join a voice channel first.')], ephemeral: true });
    return null;
  }
  const me = i.guild.members.me.voice.channel;
  if (me && me.id !== vc.id) {
    i.reply({ embeds: [fail(`I'm already playing in ${me}. Join me there.`)], ephemeral: true });
    return null;
  }
  return vc;
}

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('play')
      .setDescription('Play a song (name or YouTube / SoundCloud link)')
      .setDMPermission(false)
      .addStringOption((o) => o.setName('query').setDescription('Song name or link').setRequired(true)),
    async execute(i) {
      const vc = voiceCheck(i);
      if (!vc) return;
      await i.deferReply();
      try {
        const track = await music.resolve(i.options.getString('query'));
        track.requestedBy = i.user;
        const pos = await music.enqueue(i, vc, track);
        if (pos === 0) {
          await i.editReply({ embeds: [ok(`Loading **${track.title}**…`)] });
        } else {
          const e = embed(`**[${track.title}](${track.url})**\n${track.author}`, `➕  Added to queue  •  #${pos}`);
          if (track.thumbnail) e.setThumbnail(track.thumbnail);
          await i.editReply({ embeds: [e] });
        }
      } catch (e) {
        console.error('play error:', e);
        await i.editReply({ embeds: [fail(`Couldn't play that.\n\`${e.message}\``)] });
      }
    },
  },
  {
    data: new SlashCommandBuilder().setName('pause').setDescription('Pause the music').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q) return nothing(i);
      if (!voiceCheck(i)) return;
      q.player.pause();
      await i.reply({ embeds: [ok('Paused.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('resume').setDescription('Resume the music').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q) return nothing(i);
      if (!voiceCheck(i)) return;
      q.player.unpause();
      await i.reply({ embeds: [ok('Resumed.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('skip').setDescription('Skip the current song').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q || !q.current) return nothing(i);
      if (!voiceCheck(i)) return;
      q.player.stop(true);
      await i.reply({ embeds: [ok('Skipped.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('stop').setDescription('Stop the music and leave').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q) return nothing(i);
      if (!voiceCheck(i)) return;
      music.destroy(i.guild.id);
      await i.reply({ embeds: [ok('Stopped and left the voice channel.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('queue').setDescription('Show the music queue').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q || !q.current) return nothing(i);
      await i.reply({ embeds: [music.queueEmbed(q)] });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('volume')
      .setDescription('Change the volume')
      .setDMPermission(false)
      .addIntegerOption((o) =>
        o.setName('percent').setDescription('1 to 100').setMinValue(1).setMaxValue(100).setRequired(true),
      ),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q) return nothing(i);
      if (!voiceCheck(i)) return;
      const v = i.options.getInteger('percent');
      q.volume = v;
      q.resource?.volume?.setVolume(v / 100);
      await i.reply({ embeds: [ok(`Volume set to **${v}%**.`)] });
    },
  },
];
