const fs = require('fs');
const path = require('path');

const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'config.json');

fs.mkdirSync(DIR, { recursive: true });

let db = {};
try {
  db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  db = {};
}

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
    } catch (e) {
      console.error('Could not save config:', e.message);
    }
  }, 300);
}

function guild(id) {
  if (!db[id]) db[id] = {};
  const g = db[id];
  g.modRoles ??= [];
  g.logChannel ??= null; // fallback log channel (/logchannel)
  g.badWords ??= []; // [{ word: 'fuck', exact: false }]
  g.modBypass ??= false;
  g.voice247 ??= null; // voice channel the bot sits in 24/7 (/stay on)
  g.warnings ??= {}; // userId -> [{ reason, by, at }]
  g.logs ??= {}; // category -> channelId (see LOG_CATEGORIES in utils)
  g.antiNuke ??= { enabled: true, limit: 3, windowSec: 60, whitelist: [] };
  g.levels ??= { enabled: false, channel: null, rewards: {}, textMin: 15, textMax: 25, voiceXp: 10, cooldownSec: 60 };
  g.tickets ??= { panelChannel: null, panelMessage: null, category: null, open: {} }; // open: channelId -> userId
  g.welcome ??= { channel: null, message: null }; // welcome message on join
  g.autoRole ??= null; // role given on join
  g.rooms ??= { lobby: null, category: null, owners: {} }; // join-to-create: owners: roomChannelId -> userId
  return g;
}

module.exports = { guild, save };
