// Builds words.txt from the word lists of https://github.com/Dvd848/Crossword-Solver
// and from the hebrew.wgz and hebrew.wgz.prefixes files of Hspell 1.4 (Debian package hspell, /usr/share/hspell).
//   node tools/build-words.mjs <wordlists folder of Crossword Solver> <Hspell data folder>
// Every word comes from Hspell. Hebrew WordNet and the short list below only mark common words, so they show first.
// Each line of words.txt is: how many letters it shares with the line before (one base-36 digit),
// the rest of the word, Hspell's prefix rule for it (the character 63 + rule, left out for the usual rule, 8),
// and * when the word is common. worker.js explains the rules.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

const [folder, hspell] = process.argv.slice(2);
if (!folder || !hspell) throw new Error("Give the wordlists folder and the Hspell data folder.");

// hebrew.wgz is ISO-8859-8. A number between words says how many letters to drop from the end of the last one.
function prefixRules() {
  const open = file => { const data = readFileSync(join(hspell, file)); return data[0] === 0x1f ? gunzipSync(data) : data; };
  const text = open("hebrew.wgz").toString("latin1").replace(/[\xe0-\xfa]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xe0 + 0x5d0));
  const rules = open("hebrew.wgz.prefixes"), found = new Map();
  let word = "", at = 0;
  for (const [, drop, rest] of text.matchAll(/(\d*)(\D+)/g)) {
    word = word.slice(0, word.length - Number(drop)) + rest;
    found.set(word.trim(), rules[at++]);
  }
  if (at !== rules.length) throw new Error(`${at} words but ${rules.length} prefix rules`);
  return found;
}

const FUNCTION_WORDS = `אך את אל על עם מן אם או אף גם רק כן לא כי זה זו זאת אלה אלו הוא היא הם הן אני אתה אנו אנחנו אתם אתן
של לי לו לה לנו לכם להם לך בי בו בה בנו בכם בהם בך מי מה איך איפה מתי למה מדוע כמה איזה אין יש היה היו יהיה הייתה כל עוד
כבר פה שם כאן הנה אז עד בין לפני אחרי תחת מעל ליד בלי ללא כמו לפי אצל מול נגד בגלל כדי אולי תמיד שוב מאוד יותר פחות הכול`.split(/\s+/);

const read = name => readdirSync(join(folder, name))
  .filter(file => /^dictionary_h\d+\.txt$/.test(file))
  .flatMap(file => readFileSync(join(folder, name, file), "utf8").split(/\r?\n/))
  .filter(Boolean);

const common = new Set([...read("wordnet"), ...FUNCTION_WORDS]);
const words = [...new Set(read("hspell"))].filter(w => (w.match(/[א-ת]/g) || []).length >= 2).sort();

const rules = prefixRules(), USUAL = 8;
const ruleMark = word => {
  const rule = rules.get(word);
  if (rule === undefined) throw new Error("No prefix rule for " + word);
  return rule === USUAL ? "" : String.fromCharCode(63 + rule);
};

let before = "";
const lines = words.map(word => {
  let shared = 0;
  while (shared < 35 && shared < before.length && before[shared] === word[shared]) shared++;
  before = word;
  return shared.toString(36) + word.slice(shared) + ruleMark(word) + (common.has(word) ? "*" : "");
});
writeFileSync(new URL("../words.txt", import.meta.url), lines.join("\n") + "\n");
console.log(`${words.length} words, ${words.filter(w => common.has(w)).length} common`);
