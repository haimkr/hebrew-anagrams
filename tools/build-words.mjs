// Builds words.txt from the word lists of https://github.com/Dvd848/Crossword-Solver
//   node tools/build-words.mjs <that project's wordlists folder>
// Every word comes from Hspell. Hebrew WordNet and the short list below only mark common words, so they show first.
// Each line of words.txt is: how many letters it shares with the line before (one base-36 digit),
// the rest of the word, and * when the word is common.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
if (!folder) throw new Error("Give the wordlists folder.");

const FUNCTION_WORDS = `אך את אל על עם מן אם או אף גם רק כן לא כי זה זו זאת אלה אלו הוא היא הם הן אני אתה אנו אנחנו אתם אתן
של לי לו לה לנו לכם להם לך בי בו בה בנו בכם בהם בך מי מה איך איפה מתי למה מדוע כמה איזה אין יש היה היו יהיה הייתה כל עוד
כבר פה שם כאן הנה אז עד בין לפני אחרי תחת מעל ליד בלי ללא כמו לפי אצל מול נגד בגלל כדי אולי תמיד שוב מאוד יותר פחות הכול`.split(/\s+/);

const read = name => readdirSync(join(folder, name))
  .filter(file => /^dictionary_h\d+\.txt$/.test(file))
  .flatMap(file => readFileSync(join(folder, name, file), "utf8").split(/\r?\n/))
  .filter(Boolean);

const common = new Set([...read("wordnet"), ...FUNCTION_WORDS]);
const words = [...new Set(read("hspell"))].filter(w => (w.match(/[א-ת]/g) || []).length >= 2).sort();

let before = "";
const lines = words.map(word => {
  let shared = 0;
  while (shared < 35 && shared < before.length && before[shared] === word[shared]) shared++;
  before = word;
  return shared.toString(36) + word.slice(shared) + (common.has(word) ? "*" : "");
});
writeFileSync(new URL("../words.txt", import.meta.url), lines.join("\n") + "\n");
console.log(`${words.length} words, ${words.filter(w => common.has(w)).length} common`);
