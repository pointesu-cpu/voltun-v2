// Level system: text messages and time spent in voice give XP. Levels unlock roles (set with /levelrole or the dashboard).
const fs = require('fs');
const path = require('path');
const store = require('./store');
const { personEmbed, BRAND } = require('./utils');

const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'xp.json');

let data = {}; // guildId -> userId -> { xp, last }
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  data = {};
}
let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      fs.writeFileSync(FILE, JSON.stringify(data));
    } catch (e) {
      console.error('Could not save XP:', e.message);
    }
  }, 5000);
}

// XP needed for a level is 100 × level². Level = floor(sqrt(xp / 100)).
const levelFor = (xp) => Math.floor(Math.sqrt(xp / 100));
const xpFor = (level) => 100 * level * level;

function userData(guildId, userId) {
  data[guildId] ??= {};
  return (data[guildId][userId] ??= { xp: 0, last: 0 });
}

const settings = (guildId) => store.guild(guildId).levels;
const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

async function giveXp(member, amount, channel) {
  const u = userData(member.guild.id, member.id);
  const before = levelFor(u.xp);
  u.xp += amount;
  save();
  const after = levelFor(u.xp);
  if (after > before) await levelUp(member, after, channel);
}

async function levelUp(member, level, channel) {
  const s = settings(member.guild.id);
  const granted = [];
  for (const [lvl, roleId] of Object.entries(s.rewards)) {
    if (Number(lvl) > level || member.roles.cache.has(roleId) || !member.guild.roles.cache.has(roleId)) continue;
    await member.roles.add(roleId, `Reached level ${level}`).then(() => granted.push(roleId)).catch(() => {});
  }
  const target = (s.channel && member.guild.channels.cache.get(s.channel)) || channel;
  if (!target?.isTextBased()) return;
  const lines = [`${member} reached **level ${level}**!`];
  if (granted.length) lines.push(`New role: ${granted.map((r) => `<@&${r}>`).join(' ')}`);
  target
    .send({ embeds: [personEmbed(member, lines.join('\n'), '⬆️  Level up', BRAND)], allowedMentions: { users: [member.id] } })
    .catch(() => {});
}

async function onMessage(m) {
  if (!m.guild || m.author.bot || !m.member) return;
  const s = settings(m.guild.id);
  if (!s.enabled) return;
  const u = userData(m.guild.id, m.author.id);
  if (Date.now() - u.last < s.cooldownSec * 1000) return;
  u.last = Date.now();
  await giveXp(m.member, rand(s.textMin, s.textMax), m.channel);
}

// Every minute, people in voice (not deafened, with at least one other person) get voice XP
function startVoiceTicker(client) {
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const s = settings(guild.id);
      if (!s.enabled || !s.voiceXp) continue;
      for (const ch of guild.channels.cache.values()) {
        if (!ch.isVoiceBased() || ch.id === guild.afkChannelId) continue;
        const people = ch.members.filter((m) => !m.user.bot && !m.voice.selfDeaf && !m.voice.serverDeaf);
        if (people.size < 2) continue;
        for (const member of people.values()) await giveXp(member, s.voiceXp, null);
      }
    }
  }, 60_000);
}

function stats(guildId, userId) {
  const xp = userData(guildId, userId).xp;
  const level = levelFor(xp);
  const floor = xpFor(level);
  const next = xpFor(level + 1);
  const all = Object.entries(data[guildId] || {}).sort((a, b) => b[1].xp - a[1].xp);
  const rank = all.findIndex(([id]) => id === userId) + 1;
  return { xp, level, progress: (xp - floor) / (next - floor), toNext: next - xp, rank: rank || null };
}

function top(guildId, n = 10) {
  return Object.entries(data[guildId] || {})
    .sort((a, b) => b[1].xp - a[1].xp)
    .slice(0, n)
    .map(([id, v]) => ({ id, xp: v.xp, level: levelFor(v.xp) }));
}

module.exports = { onMessage, startVoiceTicker, stats, top, levelFor, xpFor };
