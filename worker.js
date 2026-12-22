// The word search, off the page's main thread. Loads words.txt once, then answers requests.
// words.txt is made by tools/build-words.mjs, which also explains its format.
"use strict";

const ALPHABET = "אבגדהוזחטיכלמנסעפצקרשת", SIZE = ALPHABET.length;
const INDEX = new Map([...ALPHABET].map((ch, i) => [ch, i]));
for (const [final, regular] of ["ךכ", "םמ", "ןנ", "ףפ", "ץצ"]) INDEX.set(final, INDEX.get(regular));
// Endings such as "your" and "their" make correct but rare words, so those show last.
const RARE = /(כם|כן|הם|הן|יך|ינו|הו|ני|תיה|תיו|ותי|ותיי)$/;

const all = [];  // Every word, in the order of words.txt.
const ids = new Map();   // Sorted letters -> group number. A group is all the words made of the same letters.
let groups = [], counts, masks, sizes;

const letterIndexes = text => [...text].map(ch => INDEX.get(ch)).filter(i => i !== undefined);
const keyOf = have => { let key = ""; for (let i = 0; i < SIZE; i++) key += ALPHABET[i].repeat(have[i]); return key; };
const plain = text => letterIndexes(text).map(i => ALPHABET[i]).join("");

function tally(text) {
  const have = new Uint8Array(SIZE);
  for (const i of letterIndexes(text)) have[i]++;
  return have;
}

function maskOf(have) {
  let mask = 0;
  for (let i = 0; i < SIZE; i++) if (have[i]) mask |= 1 << i;
  return mask;
}

// Hspell gives every word a rule: a set of bits, where a prefix is allowed if it has a bit in common with the word.
// These are the values its genprefixes.pl gives the everyday prefixes. Rarer ones, such as ולכשמה, are left out.
const ANY = 32, VERB = 4, NO_HE = 8, ONLY_VAV = 16, BKLM = 2, BET = 1;
const PREFIXES = [
  ["ו", ANY | VERB | NO_HE | ONLY_VAV],
  ...["ש", "וש", "כש"].map(p => [p, ANY | VERB | NO_HE]),
  ...["ה", "וה", "שה", "מה"].map(p => [p, ANY]),
  ...["ב", "וב", "שב"].map(p => [p, ANY | NO_HE | BKLM | BET]),
  ...["כ", "ל", "מ", "וכ", "ול", "ומ", "שכ", "של", "שמ"].map(p => [p, ANY | NO_HE | BKLM]),
].map(([prefix, rule]) => ({ prefix, rule, have: tally(prefix) }));

// What a word can be, from Hspell's grammar data, unpacked from one number.
const OTHER = 0, NOUN = 1, VERB_FORM = 2, ADJECTIVE = 3;
const INFINITIVE = 1, PAST_OR_FUTURE = 2, PRESENT = 3, IMPERATIVE = 5;
const readUse = n => ({
  type: n & 3, gender: n >> 2 & 3, person: n >> 4 & 3, number: n >> 6 & 3, tense: n >> 8 & 7,
  owned: !!(n >> 11 & 1), construct: !!(n >> 12 & 1), name: !!(n >> 13 & 1),
});
// The prefix rule of one use of a word. Hspell keeps only the rules of all its uses together.
const ruleOf = ({ type, tense, owned, construct, name }) =>
  type === VERB_FORM && tense === IMPERATIVE ? ONLY_VAV
  : type === VERB_FORM && tense === INFINITIVE ? BKLM | BET
  : type === VERB_FORM && tense !== PRESENT ? VERB
  : type !== OTHER && (owned || construct || name) ? NO_HE : 63;

function load(text) {
  const lines = text.split("\n");
  const kinds = lines.shift().split(" ").map(kind => {
    const [rule, ...uses] = kind.split(".").map(n => parseInt(n, 36));
    return { rule, uses: uses.map(readUse), roles: new Map() };
  });
  let before = "", forms = [], formsAt = 0;
  const steps = [];  // For each word, its base forms as places in the list, while the list is read.
  for (const line of lines) {
    if (!line) continue;
    const [, rest, letters, level, written] = /^.(.*?)([A-Z]*[a-z])(\d?)(?:\|(.*))?$/.exec(line);
    if (written === "=") forms = [all.length];
    else if (written) forms = written.match(/[+-][0-9a-z]+/g).map(step => formsAt += parseInt(step, 36));
    steps.push(forms);
    const kind = kinds[[...letters.toLowerCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 97, 0)];
    const word = before.slice(0, parseInt(line[0], 36)) + rest;
    before = word;
    const key = letterIndexes(word).sort((a, b) => a - b).map(i => ALPHABET[i]).join("");
    let id = ids.get(key);
    if (id === undefined) { id = groups.length; ids.set(key, id); groups.push([]); }
    const entry = { word, plain: plain(word), kind, prefix: "", rank: level ? 0.1 + level * 0.4 : word.length >= 5 && RARE.test(word) ? 0 : 0.3 };
    groups[id].push(entry);
    all.push(entry);
  }
  // Words in a row with the same base forms share one list, which saves memory.
  let shared, from;
  all.forEach((entry, i) => {
    if (steps[i] !== from) { from = steps[i]; shared = from.map(at => all[at].plain); }
    entry.forms = shared;
  });
  counts = new Uint8Array(groups.length * SIZE);
  masks = new Int32Array(groups.length);
  sizes = new Uint8Array(groups.length);
  for (const [key, id] of ids) {
    const have = tally(key);
    counts.set(have, id * SIZE);
    masks[id] = maskOf(have);
    sizes[id] = key.length;
  }
}

function fits(id, have, mask) {
  if (masks[id] & ~mask) return false;
  for (let i = 0, at = id * SIZE; i < SIZE; i++) if (counts[at + i] > have[i]) return false;
  return true;
}

function fitting(have, shortest) {
  const mask = maskOf(have), found = [];
  for (let id = 0; id < groups.length; id++) if (sizes[id] >= shortest && fits(id, have, mask)) found.push(id);
  return found;
}

// Everything the letters can make, as sorted letters -> { have, mask, size, rank, entries }.
// With `prefixes`, also words with everyday prefixes, ranked below the same word without one.
// `names` false leaves out words that are only names of people or places.
// `banned` holds words the user never wants to see, with or without a prefix.
function candidates(letters, shortest, avoid, prefixes, family, names = true, banned = []) {
  const start = tally(letters), skip = new Set([...avoid, ...banned]), found = new Map();
  const near = family ? familyOf(avoid) : () => false, never = new Set(banned);
  const hidden = (word, entry) => (!names && entry.kind.uses.length > 0 && entry.kind.uses.every(use => use.name)) || skip.has(word) || never.has(entry.plain) || near(word, entry);
  const put = (key, have, entries) => {
    let item = found.get(key);
    if (!item) found.set(key, item = { key, have, mask: maskOf(have), size: key.length, rank: 0, entries: [] });
    for (const entry of entries) if (!item.entries.some(e => e.word === entry.word)) item.entries.push(entry);
  };
  for (const id of fitting(start, shortest)) {
    const entries = groups[id].filter(e => !hidden(e.plain, e));
    const have = counts.subarray(id * SIZE, (id + 1) * SIZE);
    if (entries.length) put(keyOf(have), have, entries);
  }
  if (prefixes) for (const { prefix, rule, have: extra } of PREFIXES) {
    const plainPrefix = plain(prefix);
    if (extra.some((n, i) => n > start[i])) continue;
    const left = start.map((n, i) => n - extra[i]);
    for (const id of fitting(left, 2)) {
      let plainKey, plainHave;  // The same for every word of the group, unless a vav is doubled.
      for (const entry of groups[id]) {
        const { word, kind, rank } = entry;
        if (!rank || !(kind.rule & rule)) continue;
        // A single vav at the start of a word is doubled after a prefix: ורד, הוורד.
        const doubled = word[0] === "ו" && word[1] !== "ו" && !prefix.endsWith("ו");
        const full = prefix + (doubled ? "ו" : "") + word;
        const whole = plainPrefix + (doubled ? "ו" : "") + entry.plain;
        if (full.length < shortest || hidden(whole, entry)) continue;
        const have = doubled || !plainHave ? tally(full) : plainHave;
        if (doubled && have.some((n, i) => n > start[i])) continue;
        const key = doubled || !plainKey ? keyOf(have) : plainKey;
        if (!doubled) { plainKey = key; plainHave = have; }
        put(key, have, [{ word: full, plain: whole, kind, prefix, rank: rank * 0.7 }]);
      }
    }
  }
  for (const item of found.values()) {
    item.entries.sort((a, b) => b.rank - a.rank);
    item.rank = item.entries[0].rank;
  }
  return found;
}

// A word's three root letters, guessed by taking off vowel letters, endings and beginnings (ממשלה, משלים: משל).
// Empty when that doesn't leave exactly three letters. Hspell doesn't list roots.
function rootOf(form) {
  let root = form[0] + form.slice(1).replace(/[וי]/g, "");
  while (root.length > 3 && /[התנמ]$/.test(root)) root = root.slice(0, -1);
  while (root.length > 3 && /^[המתנאי]/.test(root)) root = root.slice(1);
  return root.length === 3 ? root : "";
}

// The words of the original sentence and their base forms. Prefixes are taken off only words that aren't in the list,
// so הממשלה gives ממשלה, but משה doesn't give שה.
function sourceForms(words) {
  const found = new Set();
  for (const word of words) {
    found.add(word);
    let whole = false;
    for (const prefix of ["", ...PREFIXES.map(p => p.prefix)]) {
      if (whole || !word.startsWith(prefix) || word.length - prefix.length < 2) continue;
      const base = word.slice(prefix.length), id = ids.get([...base].sort().join(""));
      if (id === undefined) continue;
      for (const entry of groups[id]) if (entry.plain === base) {
        entry.forms.forEach(form => found.add(form));
        if (!prefix) whole = true;
      }
    }
  }
  return [...found].filter(form => form.length >= 2);
}

// Whether a word comes from a word of the original sentence: it has the same base form, or it starts with one
// (ראש: ראשון), or a longer word of the sentence starts with it (ממשלה: ממשל, כהנא: כהן), or it seems to share a root.
function familyOf(words) {
  const sources = sourceForms(words), roots = new Set(sources.map(rootOf).filter(Boolean));
  const near = form => sources.some(source => form === source
    || (source.length >= 3 && form.startsWith(source)) || ((form.length >= 4 || (form.length === 3 && source.length === 4)) && source.startsWith(form)));
  const close = form => near(form) || roots.has(rootOf(form));
  const known = new Map();  // Words of the list already checked, since each comes back with many prefixes.
  return (word, entry) => {
    let related = known.get(entry);
    if (related === undefined) known.set(entry, related = close(entry.plain) || entry.forms.some(close));
    return related || (word !== entry.plain && close(word));
  };
}

// Words that the letters can make, by length, longest first.
function search({ letters, avoid, contains, limit, prefixes, family, names, banned }) {
  const part = plain(contains), byLength = new Map();
  let total = 0;
  for (const { size, entries } of candidates(letters, 2, avoid, prefixes, family, names, banned).values()) {
    for (const entry of entries) {
      if (!entry.plain.includes(part)) continue;
      total++;
      if (!byLength.has(size)) byLength.set(size, []);
      byLength.get(size).push(entry);
    }
  }
  const lists = [...byLength].sort((a, b) => b[0] - a[0]).map(([length, entries]) => ({
    length, total: entries.length,
    words: entries.sort((a, b) => b.rank - a.rank).slice(0, limit).map(e => e.word),
  }));
  return { total, lists };
}

// The ways a word can act in a sentence: each use of the word that its prefix allows.
const roles = [], roleIds = new Map();
function rolesOf({ kind, prefix }) {
  let found = kind.roles.get(prefix);
  if (found) return found;
  const last = prefix.at(-1), rule = PREFIXES.find(p => p.prefix === prefix)?.rule ?? 63;
  const allowed = kind.uses.filter(use => ruleOf(use) & rule);
  found = (allowed.length ? allowed : kind.uses).map(use => {
    const role = {
      ...use, and: prefix[0] === "ו", that: prefix.includes("ש"), to: last === "ל",
      led: "בכלמ".includes(last || "-"), the: last === "ה", definite: last === "ה" || use.owned || use.name,
    };
    const key = JSON.stringify(role);
    if (!roleIds.has(key)) { role.id = roles.length; role.alone = alone(role); role.links = []; roleIds.set(key, role.id); roles.push(role); }
    return roles[roleIds.get(key)];
  });
  kind.roles.set(prefix, found);
  return found;
}

// How natural a role is by itself, before looking at its neighbours.
function alone({ type, tense, owned, led, the }) {
  if (type === OTHER) return led || the ? -3 : 0;
  if (type === VERB_FORM) return (owned ? -2 : 0) - (tense === IMPERATIVE ? 1 : 0) - (tense === INFINITIVE && !led ? 4 : 0);
  return type === ADJECTIVE && led ? -1 : 0;
}

const agree = (a, b) => (!a.gender || !b.gender || (a.gender & b.gender) > 0)
  && (!a.number || !b.number || (a.number > 1) === (b.number > 1));

// How well the second role follows the first, from -4 (wrong) to 4 (a phrase).
function follows(a, b) {
  if (a.construct) return b.type === NOUN && !b.led && !b.and && !b.that ? (a.type === NOUN ? 2 : 1) : -4;
  if (b.and) return a.type === b.type ? 2 : 0;
  if (b.that) return b.type === VERB_FORM ? 2 : 0;
  if (b.led) {
    if (b.type === VERB_FORM && b.tense === INFINITIVE) return b.to ? (a.type === VERB_FORM ? 3 : 2) : 0;
    return b.type === NOUN ? (a.type === VERB_FORM ? 3 : 2) : 0;
  }
  if (a.type === OTHER) return 2;
  if (b.type === OTHER) return 1;
  if (a.type === NOUN) {
    if (b.type === NOUN) return 0;
    if (!agree(a, b)) return -2;
    if (b.type === ADJECTIVE) return a.led || a.definite === b.definite ? 4 : a.definite ? 2 : -1;
    if (b.tense === PRESENT) return 3;
    return b.tense === PAST_OR_FUTURE && b.person === 3 ? 4 : -2;
  }
  if (a.type === VERB_FORM) {
    if (b.type === VERB_FORM) return -1;
    if (b.type === ADJECTIVE) return agree(a, b) ? 1 : -1;
    if ((a.person === 3 || a.tense === PRESENT) && agree(a, b)) return 3;
    return a.owned ? 0 : b.definite ? 1 : 2;
  }
  return b.type === ADJECTIVE && agree(a, b) ? 1 : b.type === NOUN ? 0 : -1;
}
const link = (a, b) => a.links[b.id] ??= follows(a, b);

const GRAMMAR = 1;  // The weight of grammar next to how common the words are.
const wordScore = (rank, size) => rank * 4 - (size === 2 ? 3 : 0);

// The most natural order for a set, with the best word of each group. Goes over every order, one word at a time.
function arrange(set) {
  const count = set.length, between = count > 1 ? GRAMMAR / (count - 1) : 0;
  const options = set.map(item => item.options ??= item.entries.slice(0, 6).flatMap(entry => rolesOf(entry).map(role => ({
    entry, role, value: wordScore(entry.rank, item.size) + role.alone * GRAMMAR,
  }))));
  let paths = new Map();  // Words used so far and the last one -> the best path to each of its options.
  options.forEach((list, i) => paths.set((1 << i) * 8 + i, list.map(o => ({ value: o.value / count - (o.role.and || o.role.that ? 1 : 0), option: o, slot: i }))));
  for (let length = 1; length < count; length++) {
    const next = new Map();
    for (const [state, ends] of paths) {
      const used = state >> 3;
      for (let i = 0; i < count; i++) {
        if (used >> i & 1) continue;
        const key = (used | 1 << i) * 8 + i;
        let best = next.get(key);
        if (!best) next.set(key, best = options[i].map(() => null));
        options[i].forEach((option, at) => {
          let back, most = best[at] ? best[at].value : -Infinity;
          for (const end of ends) {
            const value = end.value + option.value / count + link(end.option.role, option.role) * between;
            if (value > most) { most = value; back = end; }
          }
          if (back) best[at] = { value: most, option, slot: i, back };
        });
      }
    }
    paths = next;
  }
  let top = null;
  for (const ends of paths.values()) for (const end of ends) {
    const value = end.value - (end.option.role.construct ? 4 * GRAMMAR / count : 0);
    if (!top || value > top.value) top = { value, end };
  }
  const order = [];
  for (let at = top.end; at; at = at.back) order.unshift({ item: set[at.slot], first: at.option.entry });
  return { score: top.value - count * 2 + (count === 1 ? 9 : 0), order };
}

// Puts sets in order of how natural they are. Words that keep coming back go further down.
function best(arranged, limit) {
  const seen = new Map(), first = [], later = [];
  for (const { set, order } of [...arranged].sort((a, b) => b.score - a.score)) {
    const often = Math.max(...set.map(item => seen.get(item) || 0));
    for (const item of set) seen.set(item, (seen.get(item) || 0) + 1);
    (often < 3 ? first : later).push(order);
  }
  return [...first, ...later].slice(0, limit)
    .map(order => order.map(({ item, first }) => [first, ...item.entries.filter(e => e !== first)].map(e => e.word)));
}

const common = set => set.reduce((sum, item) => sum + wordScore(item.rank, item.size), 0) / set.length - set.length;
const commonFirst = sets => [...sets].map(set => ({ set, score: common(set) })).sort((a, b) => b.score - a.score).map(s => s.set);

// Sets of words that use every letter exactly once. Looks for short sets first, and goes on to more words while
// there is time and not many were found.
const MOST = 7;  // arrange() has room for 7 words.
// Stops every now and then with `yield`, so a newer question can take over, and once gives the best sets found so far.
function* build({ letters, avoid, shortest, limit, prefixes, family, names, banned, budget = 1500 }) {
  const start = tally(letters), found = candidates(letters, shortest, avoid, prefixes, family, names, banned);
  const end = Date.now() + budget;
  const all = [...found.values()].sort((a, b) => b.rank - a.rank || b.size - a.size);
  all.forEach((item, i) => { item.id = i; });
  // Each step covers the letter that the fewest words have, so dead ends show up early.
  const having = Array.from({ length: SIZE }, (_, i) => all.filter(item => item.have[i]));
  const order = [...Array(SIZE).keys()].filter(i => start[i]).sort((a, b) => having[a].length - having[b].length);
  const results = new Map();
  let most = 1, stop = end, complete = true, share = 0, early = Date.now() + 250, rest = Date.now() + 50;

  function step(have, left, chosen) {
    const last = found.get(keyOf(have));
    if (last) {
      const set = [...chosen, last];
      results.set(set.map(item => item.id).sort((a, b) => a - b).join(), set);
      share++;
    }
    if (chosen.length + 1 >= most) return;
    const letter = order.find(i => have[i]), mask = maskOf(have);
    if (letter === undefined) return;
    for (const item of having[letter]) {
      // With one first word giving hundreds of results, move on, so the list stays varied.
      if (Date.now() > stop || share >= 60) { complete = false; return; }
      add(have, left, chosen, item, mask);
    }
  }
  function add(have, left, chosen, item, mask) {
    if (left - item.size < shortest || item.mask & ~mask || item.have.some((n, i) => n > have[i])) return;
    step(have.map((n, i) => n - item.have[i]), left - item.size, [...chosen, item]);
  }
  // The first look: a few of the most common sets, checked for grammar.
  function glance() {
    early = Infinity;
    const until = Date.now() + 150, arranged = [];
    for (const set of commonFirst(results.values())) {
      if (arranged.length >= 300 || Date.now() > until) break;
      arranged.push({ set, ...arrange(set) });
    }
    return { total: results.size, complete: false, partial: true, sets: best(arranged, limit) };
  }

  const total = start.reduce((a, b) => a + b, 0), whole = found.get(keyOf(start));
  if (whole) results.set(String(whole.id), [whole]);
  const longest = Math.min(MOST, Math.floor(total / shortest));
  // Long sentences need more words, or only very long and odd words would do.
  while (most < longest && (results.size < 3000 || most < Math.ceil(total / 5)) && Date.now() < end) {
    most++;
    complete = true;
    stop = most === longest ? end : Date.now() + (end - Date.now()) * 0.6;  // Leaves time for longer sets.
    for (const item of having[order[0]]) {
      if (Date.now() > stop) { complete = false; break; }
      share = 0;
      add(start, total, [], item, maskOf(start));
      if (Date.now() > early && results.size) yield glance();
      if (Date.now() > rest) { yield; rest = Date.now() + 50; }
    }
  }
  if (most < longest) complete = false;

  // Grammar takes longer, so it is checked from the most common words down, for as long as there is time.
  const enough = Date.now() + 700, arranged = [];
  for (const set of commonFirst(results.values())) {
    if (arranged.length >= 6000 || (arranged.length >= 300 && Date.now() > enough)) break;
    arranged.push({ set, ...arrange(set) });
    if (Date.now() > early && arranged.length >= 100) { early = Infinity; yield { total: results.size, complete, partial: true, sets: best(arranged, limit) }; }
    if (Date.now() > rest) { yield; rest = Date.now() + 50; }
  }
  return { total: results.size, complete, sets: best(arranged, limit) };
}

// Raise the v= number here and in index.html when words.txt or worker.js changes, so browsers do not mix versions.
const ready = typeof fetch === "function" && typeof importScripts === "function"
  ? fetch("words.txt?v=8").then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(load)
  : null;

// Only the newest question is answered. An older one is dropped at its next pause.
let newest;
const pause = () => new Promise(go => setTimeout(go));
if (ready) onmessage = async ({ data }) => {
  const { id, mode } = data;
  newest = id;
  try {
    await ready;
    await pause();
    if (!mode || id !== newest) return;
    if (mode === "search") return postMessage({ id, mode, ...search(data) });
    for (const work = build(data); ;) {
      const { value, done } = work.next();
      if (value) postMessage({ id, mode, ...value });
      if (done) return;
      await pause();
      if (id !== newest) return;
    }
  } catch {
    postMessage({ id, failed: true });
  }
};
