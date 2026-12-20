// The word search, off the page's main thread. Loads words.txt once, then answers requests.
// words.txt is made by tools/build-words.mjs, which also explains its format.
"use strict";

const ALPHABET = "אבגדהוזחטיכלמנסעפצקרשת", SIZE = ALPHABET.length;
const INDEX = new Map([...ALPHABET].map((ch, i) => [ch, i]));
for (const [final, regular] of ["ךכ", "םמ", "ןנ", "ףפ", "ץצ"]) INDEX.set(final, INDEX.get(regular));
// Endings such as "your" and "their" make correct but rare words, so those show last.
const RARE = /(כם|כן|הם|הן|יך|ינו|הו|ני|תיה|תיו|ותי|ותיי)$/;

const ids = new Map();   // Sorted letters -> group number. A group is all the words made of the same letters.
let groups = [], counts, masks, sizes, ranks;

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

function load(text) {
  let before = "";
  for (const line of text.split("\n")) {
    if (!line) continue;
    const common = line.endsWith("*");
    const word = before.slice(0, parseInt(line[0], 36)) + line.slice(1, common ? -1 : undefined);
    before = word;
    const key = letterIndexes(word).sort((a, b) => a - b).map(i => ALPHABET[i]).join("");
    let id = ids.get(key);
    if (id === undefined) { id = groups.length; ids.set(key, id); groups.push([]); }
    groups[id].push({ word, rank: common ? 3 : word.length >= 5 && RARE.test(word) ? 0 : 1 });
  }
  counts = new Uint8Array(groups.length * SIZE);
  masks = new Int32Array(groups.length);
  sizes = new Uint8Array(groups.length);
  ranks = new Uint8Array(groups.length);
  for (const [key, id] of ids) {
    const have = tally(key);
    counts.set(have, id * SIZE);
    masks[id] = maskOf(have);
    sizes[id] = key.length;
    groups[id].sort((a, b) => b.rank - a.rank);
    ranks[id] = groups[id][0].rank;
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

// Words that the letters can make, by length, longest first.
function search({ letters, avoid, contains, limit }) {
  const part = plain(contains), skip = new Set(avoid), byLength = new Map();
  let total = 0;
  for (const id of fitting(tally(letters), 2)) {
    for (const entry of groups[id]) {
      if (skip.has(plain(entry.word)) || !plain(entry.word).includes(part)) continue;
      total++;
      if (!byLength.has(sizes[id])) byLength.set(sizes[id], []);
      byLength.get(sizes[id]).push(entry);
    }
  }
  const lists = [...byLength].sort((a, b) => b[0] - a[0]).map(([length, entries]) => ({
    length, total: entries.length,
    words: entries.sort((a, b) => b.rank - a.rank).slice(0, limit).map(e => e.word),
  }));
  return { total, lists };
}

// Sets of up to `most` words that use every letter exactly once.
function build({ letters, avoid, most, shortest, limit, budget = 1500 }) {
  const stop = Date.now() + budget, skip = new Set(avoid);
  const usable = new Map();
  const wordsOf = id => {
    if (!usable.has(id)) usable.set(id, groups[id].filter(e => !skip.has(plain(e.word))).slice(0, 8).map(e => e.word));
    return usable.get(id);
  };
  const start = tally(letters);
  const all = fitting(start, shortest).filter(id => wordsOf(id).length).sort((a, b) => ranks[b] - ranks[a] || sizes[b] - sizes[a]);
  // Each step covers the letter that the fewest words have, so dead ends show up early.
  const having = Array.from({ length: SIZE }, (_, i) => all.filter(id => counts[id * SIZE + i]));
  const order = [...Array(SIZE).keys()].filter(i => start[i]).sort((a, b) => having[a].length - having[b].length);
  const found = new Map();
  let complete = true, share = 0;

  function step(have, left, chosen) {
    const last = ids.get(keyOf(have));
    if (last !== undefined && sizes[last] >= shortest && wordsOf(last).length) {
      const set = [...chosen, last];
      found.set([...set].sort((a, b) => a - b).join(), set);
      share++;
    }
    if (chosen.length + 1 >= most) return;
    const letter = order.find(i => have[i]), mask = maskOf(have);
    if (letter === undefined) return;
    for (const id of having[letter]) {
      if (Date.now() > stop) { complete = false; return; }
      // With one first word giving hundreds of results, move on, so the list stays varied.
      if (chosen.length === 0) share = 0;
      else if (share >= 60) { complete = false; return; }
      if (left - sizes[id] < shortest || !fits(id, have, mask)) continue;
      const rest = have.slice();
      for (let i = 0; i < SIZE; i++) rest[i] -= counts[id * SIZE + i];
      step(rest, left - sizes[id], [...chosen, id]);
    }
  }
  const total = start.reduce((a, b) => a + b, 0);
  if (total) step(start, total, []);

  const score = set => set.reduce((sum, id) => sum + ranks[id] * 4 + (sizes[id] === 2 ? -3 : 0), 0) / set.length - set.length + (set.length === 1 ? 9 : 0);
  const sorted = [...found.values()].map(set => ({ set, score: score(set) })).sort((a, b) => b.score - a.score);
  // Words that keep coming back go further down.
  const seen = new Map(), first = [], later = [];
  for (const { set } of sorted) {
    const often = Math.max(...set.map(id => seen.get(id) || 0));
    for (const id of set) seen.set(id, (seen.get(id) || 0) + 1);
    (often < 3 ? first : later).push(set);
  }
  const sets = [...first, ...later];
  return { total: sets.length, complete, sets: sets.slice(0, limit).map(set => [...set].sort((a, b) => sizes[b] - sizes[a]).map(wordsOf)) };
}

const ready = typeof fetch === "function" && typeof importScripts === "function"
  ? fetch("words.txt").then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(load)
  : null;

if (ready) onmessage = async ({ data }) => {
  try {
    await ready;
    postMessage({ id: data.id, mode: data.mode, ...(data.mode === "build" ? build(data) : search(data)) });
  } catch {
    postMessage({ id: data.id, failed: true });
  }
};
