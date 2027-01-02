// The site shows by itself, with a voice, how an anagram is built. It runs in demo mode (demo-mode.js), on empty data of its
// own, so what the visitor wrote or saved is never read or changed. tour.js and demo-mode.js are copies from a shared tool.
import { list, openDemo } from "./tour.js";

// The anagram of אנדרלמוסיה that the tour builds: ולמה אין סדר?
const has = (selector, text) => [...document.querySelectorAll(selector)].some(e => e.textContent === text);
const left = count => document.getElementById("count").textContent === String(count);

// Each sentence is one recording: he/build/<id>.mp3. After changing a sentence, record it again.
const STEPS = [
  { id: "sentence", say: "כותבים משפט, והאתר מפרק אותו לאותיות.", write: { in: "#original", text: "אנדרלמוסיה" }, now: true, check: "all", then: "#cells" },
  { id: "search", say: "חיפוש מילים מציע מה אפשר לבנות מהאותיות האלה.", press: "[data-mode=search]", now: true, shows: "#results .word" },
  { id: "only", write: { in: "#contains", text: "ולמה" }, check: "offered" },
  { id: "pick", say: "לחיצה על מילה מוסיפה אותה לאנגרמה, והאותיות שלה יורדות מהמלאי.", press: { text: "ולמה" }, now: true, check: "fewer", then: "#cells" },
  { id: "build", say: "ואפשר גם לבקש מהאתר להשלים את האנגרמה לבד.", press: "[data-mode=build]", now: true, shows: "#results .sets li" },
  { id: "finish", say: "בוחרים הצעה, והאנגרמה מוכנה.", press: "#results [aria-label='הוסף הכול: אין סדר']", now: true, check: "done", then: "#barText" },
  { id: "share", say: "אפשר להעתיק אותה, או לשלוח קישור לחברים.", point: "#actions" },
];
const checks = {
  all: () => left(10), offered: () => has("#results:not(.stale) .word", "ולמה"), fewer: () => left(6),
  done: () => left(0) && document.getElementById("anagram").value === "ולמה אין סדר",
};

// For the button: opens the site again over the page, in demo mode, and starts at once.
// report: the small page that counts a tour that failed, or nothing for a browser that isn't counted.
export const open = report => openDemo(location.pathname + "?demo&at=build.0.0.1", {
  badge: "הדגמה", title: "איך בונים אנגרמה?", label: "האתר לוחץ בעצמו. שום דבר לא נשמר.",
  pressed: "זו הדגמה, ולחיצות לא פועלות בה. כדי להשתמש באתר, סוגרים אותה.", closeLabel: "סגירה", report,
});

// Inside the demonstration. The word list is a few megabytes, so a slow phone gets time to load it.
export const begin = (more = {}) => list([{ id: "build", title: "איך בונים אנגרמה?", steps: STEPS }], {
  language: "he", files: "./tour/he/", patience: 20000, checks, ...more,
});
