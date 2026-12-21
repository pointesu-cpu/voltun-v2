const LEET = { '@': 'a', '4': 'a', '0': 'o', '1': 'i', '!': 'i', '3': 'e', '$': 's', '5': 's', '7': 't' };

// lowercase, strip accents, undo common number/symbol swaps (a$$ -> ass), squash repeated letters (fuuuck -> fuck)
function normalize(text, collapse = true) {
  const t = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[@4013!$57]/g, (c) => LEET[c]);
  return (collapse ? t.replace(/([a-z])\1+/g, '$1') : t).trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Returns the matched banned word, or null
function findBadWord(content, badWords) {
  if (!badWords.length) return null;
  const text = normalize(content);
  const plain = normalize(content, false);
  for (const { word, exact } of badWords) {
    if (exact) {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(word)}($|[^\\p{L}\\p{N}])`, 'u');
      if (re.test(plain)) return word;
    } else if (text.includes(word)) {
      return word;
    }
  }
  return null;
}

module.exports = { normalize, findBadWord };
