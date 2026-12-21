// New member: give the auto role, then post the welcome message in the welcome channel.
const store = require('./store');
const { personEmbed, clip, GREEN } = require('./utils');

const DEFAULT_MESSAGE = 'Welcome {user} to **{server}**! You are member #{count}. Say hi and have fun 🎉';

// Fill in {user} {name} {server} {count}
function fill(text, member) {
  return clip(text, 1000)
    .replace(/\{user\}/g, `${member}`)
    .replace(/\{name\}/g, member.displayName)
    .replace(/\{server\}/g, member.guild.name)
    .replace(/\{count\}/g, `${member.guild.memberCount}`);
}

async function giveAutoRole(member) {
  const cfg = store.guild(member.guild.id);
  if (!cfg.autoRole) return;
  const role = member.guild.roles.cache.get(cfg.autoRole);
  if (!role || role.managed) return;
  if (role.position >= member.guild.members.me.roles.highest.position) return; // my role has to be higher
  await member.roles.add(role, 'Auto role on join').catch((e) => console.error('Auto role failed:', e.message));
}

async function postWelcome(member, channel) {
  const cfg = store.guild(member.guild.id);
  const text = fill(cfg.welcome.message || DEFAULT_MESSAGE, member);
  await channel.send({
    content: `${member}`,
    embeds: [personEmbed(member, text, '👋  Welcome!', GREEN)],
    allowedMentions: { users: [member.id] },
  });
}

async function onJoin(member) {
  if (member.user.bot) return;
  await giveAutoRole(member);
  const cfg = store.guild(member.guild.id);
  const ch = cfg.welcome.channel && member.guild.channels.cache.get(cfg.welcome.channel);
  if (ch?.isTextBased()) await postWelcome(member, ch).catch((e) => console.error('Welcome failed:', e.message));
}

module.exports = { onJoin, postWelcome, fill, DEFAULT_MESSAGE };
