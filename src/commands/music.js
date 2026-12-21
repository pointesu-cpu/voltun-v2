const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { embed, personEmbed, ok, fail, isMod, BRAND } = require('../utils');
const music = require('../music');
const store = require('../store');

const nothing = (i) => i.reply({ embeds: [fail('Nothing is playing right now.')], ephemeral: true });

// Returns the user's voice channel, or null after replying with the reason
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

const musicOffline = (i) => i.reply({ embeds: [fail('Music is not set up on this bot yet.')], ephemeral: true });

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('play')
      .setDescription('Play a song (name or link)')
      .setDMPermission(false)
      .addStringOption((o) => o.setName('query').setDescription('Song name or link').setRequired(true)),
    async execute(i) {
      if (!music.isReady()) return musicOffline(i);
      const vc = voiceCheck(i);
      if (!vc) return;
      await i.deferReply();
      try {
        const found = await music.resolve(i.options.getString('query'));
        const tracks = found.map((t) => music.toTrack(t, i.user));
        const { playingNow, position } = await music.add(i.guild, vc.id, i.channel, tracks);

        const first = tracks[0];
        const isList = tracks.length > 1;
        const title = isList ? `📚  Added ${tracks.length} tracks` : playingNow ? '▶️  Starting' : `➕  Added to queue  •  #${position}`;
        const body = isList
          ? `First up: **[${first.title}](${first.url})**`
          : `**[${first.title}](${first.url})**\n🎤  ${first.author}`;
        const e = personEmbed(i.user, body, title, BRAND);
        if (first.thumbnail) e.setThumbnail(first.thumbnail);
        await i.editReply({ embeds: [e] });
      } catch (e) {
        console.error('play error:', e.message);
        await i.editReply({ embeds: [fail(e.message)] });
      }
    },
  },
  {
    data: new SlashCommandBuilder().setName('pause').setDescription('Pause the music').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q?.current) return nothing(i);
      if (!voiceCheck(i)) return;
      await music.setPaused(i.guild.id, true);
      await i.reply({ embeds: [personEmbed(i.user, 'Music paused.', '⏸️  Paused', BRAND)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('resume').setDescription('Resume the music').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q?.current) return nothing(i);
      if (!voiceCheck(i)) return;
      await music.setPaused(i.guild.id, false);
      await i.reply({ embeds: [personEmbed(i.user, 'Music resumed.', '▶️  Resumed', BRAND)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('skip').setDescription('Skip the current song').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q?.current) return nothing(i);
      if (!voiceCheck(i)) return;
      await music.skip(i.guild.id);
      await i.reply({ embeds: [personEmbed(i.user, 'Skipped to the next song.', '⏭️  Skipped', BRAND)] });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('stop')
      .setDescription('Stop the music and clear the queue')
      .setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q) return nothing(i);
      if (!voiceCheck(i)) return;
      await music.stop(i.guild.id);
      const stay = store.guild(i.guild.id).voice247;
      await i.reply({
        embeds: [
          personEmbed(
            i.user,
            stay ? 'Stopped. I\'m staying in voice because `/stay` is on.' : 'Stopped and left the voice channel.',
            '⏹️  Stopped',
            BRAND,
          ),
        ],
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('queue').setDescription('Show the music queue').setDMPermission(false),
    async execute(i) {
      const q = music.get(i.guild.id);
      if (!q?.current) return nothing(i);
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
      await music.setVolume(i.guild.id, v);
      await i.reply({ embeds: [personEmbed(i.user, `Volume set to **${v}%**.`, '🔊  Volume', BRAND)] });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('stay')
      .setDescription('Moderators: keep the bot sitting in a voice channel 24/7')
      .setDMPermission(false)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addStringOption((o) =>
        o
          .setName('mode')
          .setDescription('On: stay in the channel for good. Off: leave and stop staying.')
          .setRequired(true)
          .addChoices({ name: 'On', value: 'on' }, { name: 'Off', value: 'off' }),
      )
      .addChannelOption((o) =>
        o.setName('channel').setDescription('Voice channel to sit in (default: the one you are in)').addChannelTypes(ChannelType.GuildVoice),
      ),
    async execute(i) {
      if (!isMod(i.member)) return i.reply({ embeds: [fail('Only moderators can use `/stay`.')], ephemeral: true });
      const mode = i.options.getString('mode');
      const cfg = store.guild(i.guild.id);

      if (mode === 'off') {
        if (!cfg.voice247) return i.reply({ embeds: [fail('`/stay` is already off.')], ephemeral: true });
        cfg.voice247 = null;
        store.save();
        await music.leave(i.guild.id);
        return i.reply({ embeds: [personEmbed(i.user, 'I left voice and will not stay 24/7 anymore.', '📴  Stay off', BRAND)] });
      }

      if (!music.isReady()) return musicOffline(i);
      const vc = i.options.getChannel('channel') || i.member.voice.channel;
      if (!vc) return i.reply({ embeds: [fail('Pick a voice channel, or join one first.')], ephemeral: true });
      if (!vc.permissionsFor(i.guild.members.me)?.has(['Connect', 'Speak']))
        return i.reply({ embeds: [fail(`I need **Connect** and **Speak** in ${vc}.`)], ephemeral: true });
      await i.deferReply();

      // Move if I'm somewhere else. Clear the setting first so the rejoin guard does nothing.
      const me = i.guild.members.me.voice.channel;
      if (me && me.id !== vc.id) {
        cfg.voice247 = null;
        await music.leave(i.guild.id);
      }
      try {
        await music.connect(i.guild, vc.id, i.channel);
      } catch (e) {
        return i.editReply({ embeds: [fail(e.message)] });
      }
      cfg.voice247 = vc.id;
      store.save();
      await i.editReply({
        embeds: [personEmbed(i.user, `I'm sitting in **${vc.name}** now and will stay 24/7. Use \`/stay off\` to end it.`, '🔊  Staying in voice', BRAND)],
      });
    },
  },
];
