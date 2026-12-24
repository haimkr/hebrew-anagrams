// Builds words.txt from the word lists of https://github.com/Dvd848/Crossword-Solver
// and from Hspell 1.4 (Debian package hspell): its data files and its program file, which holds the table of grammar codes.
// The program file is only read, never run.
// How common a word is comes from the file that tools/fetch-words.mjs makes from Google Books Ngrams (heb, 20200217).
// Names of well-known people that Hspell lacks come from the file that tools/fetch-names.mjs makes from Wikidata.
//   node tools/build-words.mjs <wordlists folder of Crossword Solver> <the package's usr folder> <word counts> <names>
// A short list of Aramaic words is written below.
// Hebrew WordNet and the short list below only say which words are common.
// The first line of words.txt lists the kinds of words, most common first: Hspell's prefix rule, then what the word can be.
// Every other line is a word: how many letters it shares with the line before (one base-36 digit), the rest of the word,
// its kind as a number in letters (a = 0, z = 25, Ba = 26), how common it is, from 1 to 9 (left out when it is rare),
// and its base forms (ראשי -> ראש, ראשי), from Hspell's .stems file. They are written after a |, left out when they are
// the same as the line before, and given as = for the word itself, or else as steps in the list (+ forward, - back, base 36)
// from the last base form written. worker.js explains the kinds.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

const [folder, hspell, counts, people] = process.argv.slice(2);
if (!people) throw new Error("Give the wordlists folder, the Hspell usr folder, the word counts and the names.");

const open = file => { const data = readFileSync(join(hspell, file)); return data[0] === 0x1f ? gunzipSync(data) : data; };

// Hspell's table of grammar codes is compiled into its program: a run of different numbers, each under 2^19.
function grammarCodes(size) {
  const program = open("bin/hspell");
  for (let at = 0; at + size * 4 <= program.length; at += 4) {
    const codes = new Set();
    for (let i = 0; i < size; i++) {
      const code = program.readUInt32LE(at + i * 4);
      if (code >= 1 << 19 || codes.has(code)) break;
      codes.add(code);
    }
    if (codes.size === size) return [...codes];
  }
  throw new Error("The table of grammar codes was not found.");
}

// Keeps what the ranking needs: past and future become one tense, and "my", "your" and so on become one mark.
const simple = code => {
  const tense = code >> 8 & 7;
  return (code & 0xff) | (tense === 4 ? 2 : tense === 6 ? 1 : tense) << 8
    | (code >> 11 & 63 ? 1 << 11 : 0) | (code >> 17 & 1) << 12 | (code >> 18 & 1) << 13;
};

// hebrew.wgz is ISO-8859-8. A number between words says how many letters to drop from the end of the last one.
const baseForms = new Map();
function wordKinds() {
  const text = open("share/hspell/hebrew.wgz").toString("latin1").replace(/[\xe0-\xfa]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xe0 + 0x5d0));
  const rules = open("share/hspell/hebrew.wgz.prefixes"), found = new Map();
  const grammar = open("share/hspell/hebrew.wgz.desc").toString("latin1").trimEnd().split("\n")
    .map(line => (line.match(/../g) || []).map(([a, b]) => a.charCodeAt(0) - 65 + (b.charCodeAt(0) - 65) * 26));
  const codes = grammarCodes(grammar.flat().reduce((a, b) => Math.max(a, b), 0) + 1);
  const stems = open("share/hspell/hebrew.wgz.stems").toString("latin1").split("\n"), list = [];
  let word = "", at = 0;
  for (const [, drop, rest] of text.matchAll(/(\d*)(\D+)/g)) {
    word = word.slice(0, word.length - Number(drop)) + rest;
    list.push(word.trim());
    const uses = [...new Set(grammar[at].map(i => simple(codes[i])))].sort((a, b) => a - b);
    found.set(word.trim(), [rules[at++], ...uses].map(n => n.toString(36)).join("."));
  }
  if (at !== rules.length || at !== grammar.length) throw new Error(`${at} words, ${rules.length} prefix rules, ${grammar.length} grammar lines`);
  // Each base form is a place in Hspell's list, in three characters.
  list.forEach((word, i) => {
    const line = stems[i], forms = new Set();
    for (let k = 0; k + 2 < line.length; k += 3) {
      forms.add(list[line.charCodeAt(k) - 33 + (line.charCodeAt(k + 1) - 33) * 94 + (line.charCodeAt(k + 2) - 33) * 94 * 94]);
    }
    baseForms.set(word, [...forms].sort());
  });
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
const printed = new Map(readFileSync(counts, "utf8").trim().split("\n").map(line => {
  const [word, times] = line.split("\t");
  return [word, Number(times)];
}));
const known = [...new Set(read("hspell"))].filter(w => (w.match(/[א-ת]/g) || []).length >= 2), inHspell = new Set(known);

// First names and surnames. Rare ones stay too, because the word counts end in 2019 and miss people known since, but they rank low.
const NAME = [8, 1 | 1 << 13].map(n => n.toString(36)).join(".");  // Takes no ה, and is a noun that is a name.
const names = [...new Set(readFileSync(people, "utf8").trim().split("\n")
  .flatMap(line => line.split("\t")[0].replace(/\(.*?\)/g, "").split(/[\s\-־]+/)))]
  .filter(name => /^[א-ת][א-ת']*$/.test(name) && name.replace(/'/g, "").length >= 3 && !inHspell.has(name));
// Names the rules above miss: too short, or spelled another way in Wikidata.
names.push(...["כץ", "אייזנקוט"].filter(name => !names.includes(name) && !inHspell.has(name)));

// Aramaic words in everyday or learned Hebrew that Hspell lacks, chosen by hand. Each group gets the grammar of a word
// Hspell knows. After a colon comes the Hebrew spelling of the same word, so both count as one family.
const ARAMAIC = {
  איפכא: `דנא הדנן לאלתר קמא קמייתא בתרא בתרייתא מציעא מעיקרא לקמן דלקמן:לקמן כדלעיל אמאי פשיטא איתא ליתא גרסינן טובא סגי בשלמא
    אחרינא זוטרא טבא שמיא דשמיא עלמא דעלמא סתמא כהלכתא נפקא סריקי קטלא קניא רובא דרובא שופרא דשופרא דאתרא גלותא דגאולה
    טריא רבנן קודשא תלתא ארבעא`,
  סוגיה: `סוגיא:סוגיה גרסא:גרסה גירסא:גרסה סברא:סברה קושיא:קושיה נוסחא:נוסחה דוגמא:דוגמה פסקא:פסקה חומרא:חומרה קולא:קולה
    מילתא הלכתא:הלכה אסמכתא תיובתא שמעתא דוכתא רישא סיפא אגדתא:אגדה סייעתא תקנתא:תקנה מתיבתא עובדא:עובדה רבותא לישנא
    אתחלתא ארעא`,
  שולחן: `תנא מזלא:מזל גדא ינוקא רזא:רז טעמא:טעם נהורא אתרא מרא`,
};
const kindOf = wordKinds(), uses = new Map(), aramaic = [];
for (const [model, list] of Object.entries(ARAMAIC)) {
  for (const [word, base = word] of list.trim().split(/\s+/).map(item => item.split(":"))) {
    if (inHspell.has(word)) { console.log("Hspell already has " + word); continue; }
    if (!kindOf.has(model)) throw new Error("No grammar for " + model);
    kindOf.set(word, kindOf.get(model));
    baseForms.set(word, [base]);
    aramaic.push(word);
  }
}
const isAramaic = new Set(aramaic), others = names.filter(name => !isAramaic.has(name));
const words = [...known, ...others, ...aramaic].sort();

for (const name of others) { kindOf.set(name, NAME); baseForms.set(name, [name]); }
for (const word of words) {
  const kind = kindOf.get(word);
  if (kind === undefined) throw new Error("No grammar for " + word);
  uses.set(kind, (uses.get(kind) || 0) + 1);
}
const kinds = [...uses.keys()].sort((a, b) => uses.get(b) - uses.get(a)), kindPlace = new Map(kinds.map((kind, i) => [kind, i]));
const inLetters = n => (n >= 26 ? inLetters(Math.floor(n / 26)).toUpperCase() : "") + String.fromCharCode(97 + n % 26);

// Every step is about six times as common as the one before. Words on the common lists go up one step.
const level = word => {
  const times = printed.get(word), step = times ? Math.round((Math.log10(times) - 1.6) * 1.3) + 1 : 0;
  // The books are full of rabbinic texts, so Aramaic looks more common than it is today.
  return Math.min(isAramaic.has(word) ? 2 : 9, common.has(word) ? Math.max(2, step + 1) : step) || "";
};

const place = new Map(words.map((word, i) => [word, i]));
let lastForms = "", lastPlace = 0;
const forms = word => {
  // Hspell gives "שונות" (other) as the base form of words it does not group, such as names.
  const list = baseForms.get(word).filter(form => place.has(form) && (form !== "שונות" || word === form)), key = list.join();
  if (key === lastForms) return "";
  lastForms = key;
  if (!list.length || (list.length === 1 && list[0] === word)) return "|=";
  return "|" + list.map(form => {
    const step = place.get(form) - lastPlace;
    lastPlace = place.get(form);
    return (step < 0 ? "-" : "+") + Math.abs(step).toString(36);
  }).join("");
};

let before = "";
const lines = words.map(word => {
  let shared = 0;
  while (shared < 35 && shared < before.length && before[shared] === word[shared]) shared++;
  before = word;
  return shared.toString(36) + word.slice(shared) + inLetters(kindPlace.get(kindOf.get(word))) + level(word) + forms(word);
});
writeFileSync(new URL("../words.txt", import.meta.url), [kinds.join(" "), ...lines].join("\n") + "\n");
console.log(`${words.length} words, ${others.length} of them names, ${aramaic.length} Aramaic, ${words.filter(level).length} common, ${kinds.length} kinds`);
