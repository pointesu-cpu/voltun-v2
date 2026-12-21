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
  g.logChannel ??= null;
  g.badWords ??= []; // [{ word: 'fuck', exact: false }]
  g.modBypass ??= false;
  g.voice247 ??= null; // voice channel the bot sits in 24/7 (/stay on)
  g.warnings ??= {}; // userId -> [{ reason, by, at }]
  return g;
}

module.exports = { guild, save };
