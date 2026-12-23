// Makes phrases.txt, the idioms behind the surprise button, from the titles in Hebrew Wiktionary's idiom categories.
// Run: node tools/fetch-phrases.mjs
import { writeFileSync } from "node:fs";

const API = "https://he.wiktionary.org/w/api.php?format=json&action=query&list=categorymembers&cmnamespace=0&cmlimit=500&cmtitle=";
const CATEGORIES = ["ביטויים", "ניבים", "ניבים, ביטויים ופתגמים", 'ניבים, ביטויים ופתגמים מהתנ"ך', "ניבים, ביטויים ופתגמים מהתלמוד ומהמשנה"];
const CRUDE = /זונות|שם זין|מהתחת|כושי/;
const pause = ms => new Promise(done => setTimeout(done, ms));

const titles = new Set();
for (const category of CATEGORIES) {
  let next = "", tries = 0;
  do {
    await pause(3000);  // The site refuses quick requests.
    const response = await fetch(API + encodeURIComponent("קטגוריה:" + category) + next, { headers: { "User-Agent": "hebrew-anagrams-phrases/1.0" } });
    const text = await response.text();
    if (!text.startsWith("{")) {
      if (++tries > 5) throw new Error("Wiktionary refused: " + text.slice(0, 200));
      await pause(15000);
      next ||= "&";
      continue;
    }
    const data = JSON.parse(text);
    for (const { title } of data.query.categorymembers) titles.add(title);
    next = data.continue ? "&cmcontinue=" + encodeURIComponent(data.continue.cmcontinue) : "";
  } while (next);
}

const good = [...titles].filter(title => {
  const letters = title.match(/[א-ת]/g)?.length ?? 0, words = title.split(/[ ־-]+/).length;
  return !CRUDE.test(title) && /^[א-ת '"׳״־-]+$/.test(title) && words >= 2 && words <= 5 && letters >= 7 && letters <= 20;
}).sort();
writeFileSync(new URL("../phrases.txt", import.meta.url), good.join("\n") + "\n");
console.log(`${titles.size} titles, ${good.length} kept`);
