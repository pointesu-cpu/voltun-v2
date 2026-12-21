// New member: give the auto role, then post the welcome message in the welcome channel.
const store = require('./store');
const { personEmbed, clip, BRAND } = require('./utils');

const DEFAULT_MESSAGE =
  '**Welcome to {server}.**\n\nA community for people to hang out, meet others, and share what they’re into.\n\n' +
  'Take a look around, read the rules, and join the conversation.\n\n**Enjoy your stay.**';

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

// Big picture of the new member, server-named title, and a member-number footer
async function postWelcome(member, channel) {
  const cfg = store.guild(member.guild.id);
  const guild = member.guild;
  const text = fill(cfg.welcome.message || DEFAULT_MESSAGE, member);
  const e = personEmbed(member, text, `🎉  Welcome to ${guild.name} community!`, BRAND)
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .setFooter({ text: `${guild.name} community  •  Member #${guild.memberCount}` });
  await channel.send({
    content: `👋  Welcome ${member}!`,
    embeds: [e],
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
