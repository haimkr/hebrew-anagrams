// The site shows by itself, with a voice, how an anagram is built. It runs in demo mode (demo-mode.js), on empty data of its
// own, so what the visitor wrote or saved is never read or changed. tour.js and demo-mode.js are copies from a shared tool.
import { list, openDemo } from "./tour.js";

// Each step is one recording: he/build/<id>.mp3. After changing a sentence, record it again.
const STEPS = [
  { id: "sentence", say: "כותבים משפט, והאתר מפרק אותו לאותיות.", write: { in: "#original", text: "אין חדש תחת השמש" }, now: true, check: "all", then: "#cells" },
  { id: "search", say: "חיפוש מילים מציע מה אפשר לבנות מהאותיות האלה.", press: "[data-mode=search]", now: true, shows: "#results .word" },
  { id: "pick", say: "לחיצה על מילה מוסיפה אותה לאנגרמה, והאותיות שלה יורדות מהמלאי.", press: { text: "תמיד" }, now: true, check: "fewer", then: "#cells" },
  { id: "build", say: "ואפשר גם לבקש מהאתר להשלים את האנגרמה לבד.", press: "[data-mode=build]", now: true, shows: "#results .sets li" },
  { id: "finish", say: "בוחרים הצעה, והאנגרמה מוכנה.", press: "#results .sets li:first-child .tools button:last-child", now: true, check: "none", then: "#barText" },
  { id: "share", say: "אפשר להעתיק אותה, או לשלוח קישור לחברים.", point: "#actions" },
];
const left = count => () => document.getElementById("count").textContent === String(count);

// For the button: opens the site again over the page, in demo mode, and starts at once.
export const open = onFail => openDemo(location.pathname + "?demo&at=build.0.0.1", { label: "הדגמה. שום דבר כאן לא נשמר.", closeLabel: "סגירת ההדגמה", onFail });

// Inside the demonstration. The word list is a few megabytes, so a slow phone gets time to load it.
export const begin = (more = {}) => list([{ id: "build", title: "איך בונים אנגרמה?", steps: STEPS }], {
  language: "he", files: "./tour/he/", patience: 20000, checks: { all: left(13), fewer: left(9), none: left(0) }, ...more,
});
