const { SlashCommandBuilder } = require('discord.js');
const { useMainPlayer, useQueue } = require('discord-player');
const { embed } = require('../utils');

function noQueue(i) {
  return i.reply({ embeds: [embed('Nothing is playing right now.')], ephemeral: true });
}

function sameChannel(i) {
  const vc = i.member.voice.channel;
  if (!vc) {
    i.reply({ embeds: [embed('Join a voice channel first.')], ephemeral: true });
    return null;
  }
  const me = i.guild.members.me.voice.channel;
  if (me && me.id !== vc.id) {
    i.reply({ embeds: [embed(`I'm already playing in ${me}. Join me there.`)], ephemeral: true });
    return null;
  }
  return vc;
}

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('play')
      .setDescription('Play a song (name, YouTube/Spotify/SoundCloud link)')
      .setDMPermission(false)
      .addStringOption((o) => o.setName('query').setDescription('Song name or link').setRequired(true)),
    async execute(i) {
      const vc = sameChannel(i);
      if (!vc) return;
      await i.deferReply();
      const player = useMainPlayer();
      try {
        const { track } = await player.play(vc, i.options.getString('query'), {
          nodeOptions: {
            metadata: { channel: i.channel },
            volume: 60,
            leaveOnEmpty: true,
            leaveOnEmptyCooldown: 60_000,
            leaveOnEnd: true,
            leaveOnEndCooldown: 60_000,
            leaveOnStop: true,
          },
          requestedBy: i.user,
        });
        await i.editReply({ embeds: [embed(`Added **${track.title}** by ${track.author} to the queue.`)] });
      } catch (e) {
        console.error('play error:', e);
        await i.editReply({ embeds: [embed(`Couldn't play that: ${e.message || 'unknown error'}`)] });
      }
    },
  },
  {
    data: new SlashCommandBuilder().setName('pause').setDescription('Pause the music').setDMPermission(false),
    async execute(i) {
      const q = useQueue(i.guild.id);
      if (!q || !sameChannel(i)) return q ? undefined : noQueue(i);
      q.node.setPaused(true);
      await i.reply({ embeds: [embed('Paused.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('resume').setDescription('Resume the music').setDMPermission(false),
    async execute(i) {
      const q = useQueue(i.guild.id);
      if (!q || !sameChannel(i)) return q ? undefined : noQueue(i);
      q.node.setPaused(false);
      await i.reply({ embeds: [embed('Resumed.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('skip').setDescription('Skip the current song').setDMPermission(false),
    async execute(i) {
      const q = useQueue(i.guild.id);
      if (!q || !sameChannel(i)) return q ? undefined : noQueue(i);
      q.node.skip();
      await i.reply({ embeds: [embed('Skipped.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('stop').setDescription('Stop the music and leave').setDMPermission(false),
    async execute(i) {
      const q = useQueue(i.guild.id);
      if (!q || !sameChannel(i)) return q ? undefined : noQueue(i);
      q.delete();
      await i.reply({ embeds: [embed('Stopped and left the voice channel.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('queue').setDescription('Show the music queue').setDMPermission(false),
    async execute(i) {
      const q = useQueue(i.guild.id);
      if (!q || !q.currentTrack) return noQueue(i);
      const upcoming = q.tracks.toArray().slice(0, 10);
      let text = `**Now playing:** ${q.currentTrack.title} - ${q.currentTrack.author}`;
      if (upcoming.length)
        text += '\n\n' + upcoming.map((t, n) => `${n + 1}. ${t.title}`).join('\n');
      if (q.tracks.size > 10) text += `\n...and ${q.tracks.size - 10} more`;
      await i.reply({ embeds: [embed(text, 'Queue')] });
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
      const q = useQueue(i.guild.id);
      if (!q || !sameChannel(i)) return q ? undefined : noQueue(i);
      const v = i.options.getInteger('percent');
      q.node.setVolume(v);
      await i.reply({ embeds: [embed(`Volume set to ${v}%.`)] });
    },
  },
];
