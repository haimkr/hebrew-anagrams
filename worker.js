// The word search, off the page's main thread. Loads words.txt once, then answers requests.
// words.txt is made by tools/build-words.mjs, which also explains its format.
"use strict";

const ALPHABET = "אבגדהוזחטיכלמנסעפצקרשת", SIZE = ALPHABET.length;
const INDEX = new Map([...ALPHABET].map((ch, i) => [ch, i]));
for (const [final, regular] of ["ךכ", "םמ", "ןנ", "ףפ", "ץצ"]) INDEX.set(final, INDEX.get(regular));
// Endings such as "your" and "their" make correct but rare words, so those show last.
const RARE = /(כם|כן|הם|הן|יך|ינו|הו|ני|תיה|תיו|ותי|ותיי)$/;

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

function load(text) {
  let before = "";
  for (const line of text.split("\n")) {
    if (!line) continue;
    const common = line.endsWith("*");
    let rest = line.slice(1, common ? -1 : undefined), rule = 8;
    if (/[?-~]$/.test(rest)) { rule = rest.charCodeAt(rest.length - 1) - 63; rest = rest.slice(0, -1); }
    const word = before.slice(0, parseInt(line[0], 36)) + rest;
    before = word;
    const key = letterIndexes(word).sort((a, b) => a - b).map(i => ALPHABET[i]).join("");
    let id = ids.get(key);
    if (id === undefined) { id = groups.length; ids.set(key, id); groups.push([]); }
    groups[id].push({ word, rule, rank: common ? 3 : word.length >= 5 && RARE.test(word) ? 0 : 1 });
  }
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
function candidates(letters, shortest, avoid, prefixes) {
  const start = tally(letters), skip = new Set(avoid), found = new Map();
  const put = (key, have, entries) => {
    let item = found.get(key);
    if (!item) found.set(key, item = { key, have, mask: maskOf(have), size: key.length, rank: 0, entries: [] });
    for (const entry of entries) if (!item.entries.some(e => e.word === entry.word)) item.entries.push(entry);
  };
  for (const id of fitting(start, shortest)) {
    const entries = groups[id].filter(e => !skip.has(plain(e.word)));
    const have = counts.subarray(id * SIZE, (id + 1) * SIZE);
    if (entries.length) put(keyOf(have), have, entries);
  }
  if (prefixes) for (const { prefix, rule, have: extra } of PREFIXES) {
    if (extra.some((n, i) => n > start[i])) continue;
    const left = start.map((n, i) => n - extra[i]);
    for (const id of fitting(left, 2)) {
      for (const { word, rule: allowed, rank } of groups[id]) {
        if (!rank || !(allowed & rule)) continue;
        // A single vav at the start of a word is doubled after a prefix: ורד, הוורד.
        const doubled = word[0] === "ו" && word[1] !== "ו" && !prefix.endsWith("ו");
        const full = prefix + (doubled ? "ו" : "") + word;
        const have = tally(full);
        if (full.length < shortest || skip.has(plain(full)) || (doubled && have.some((n, i) => n > start[i]))) continue;
        put(keyOf(have), have, [{ word: full, rank: rank === 3 ? 2 : 0.5 }]);
      }
    }
  }
  for (const item of found.values()) {
    item.entries.sort((a, b) => b.rank - a.rank);
    item.rank = item.entries[0].rank;
  }
  return found;
}

// Words that the letters can make, by length, longest first.
function search({ letters, avoid, contains, limit, prefixes }) {
  const part = plain(contains), byLength = new Map();
  let total = 0;
  for (const { size, entries } of candidates(letters, 2, avoid, prefixes).values()) {
    for (const entry of entries) {
      if (!plain(entry.word).includes(part)) continue;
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

// Sets of up to `most` words that use every letter exactly once.
function build({ letters, avoid, most, shortest, limit, prefixes, budget = 1500 }) {
  const start = tally(letters), found = candidates(letters, shortest, avoid, prefixes);
  const stop = Date.now() + budget;
  const all = [...found.values()].sort((a, b) => b.rank - a.rank || b.size - a.size);
  all.forEach((item, i) => { item.id = i; });
  // Each step covers the letter that the fewest words have, so dead ends show up early.
  const having = Array.from({ length: SIZE }, (_, i) => all.filter(item => item.have[i]));
  const order = [...Array(SIZE).keys()].filter(i => start[i]).sort((a, b) => having[a].length - having[b].length);
  const results = new Map();
  let complete = true, share = 0;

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
      if (Date.now() > stop) { complete = false; return; }
      // With one first word giving hundreds of results, move on, so the list stays varied.
      if (chosen.length === 0) share = 0;
      else if (share >= 60) { complete = false; return; }
      if (left - item.size < shortest || item.mask & ~mask || item.have.some((n, i) => n > have[i])) continue;
      step(have.map((n, i) => n - item.have[i]), left - item.size, [...chosen, item]);
    }
  }
  const total = start.reduce((a, b) => a + b, 0);
  if (total) step(start, total, []);

  const score = set => set.reduce((sum, item) => sum + item.rank * 4 - (item.size === 2 ? 3 : 0), 0) / set.length
    - set.length + (set.length === 1 ? 9 : 0);
  const sorted = [...results.values()].map(set => ({ set, score: score(set) })).sort((a, b) => b.score - a.score);
  // Words that keep coming back go further down.
  const seen = new Map(), first = [], later = [];
  for (const { set } of sorted) {
    const often = Math.max(...set.map(item => seen.get(item) || 0));
    for (const item of set) seen.set(item, (seen.get(item) || 0) + 1);
    (often < 3 ? first : later).push(set);
  }
  const sets = [...first, ...later].slice(0, limit)
    .map(set => [...set].sort((a, b) => b.size - a.size).map(item => item.entries.slice(0, 8).map(e => e.word)));
  return { total: results.size, complete, sets };
}

// Raise the v= number here and in index.html when words.txt or worker.js changes, so browsers do not mix versions.
const ready = typeof fetch === "function" && typeof importScripts === "function"
  ? fetch("words.txt?v=3").then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(load)
  : null;

if (ready) onmessage = async ({ data }) => {
  try {
    await ready;
    postMessage({ id: data.id, mode: data.mode, ...(data.mode === "build" ? build(data) : search(data)) });
  } catch {
    postMessage({ id: data.id, failed: true });
  }
};
