// Writes the version at the top of index.html, such as "1.1, 14:53 · 3fa9c1": when it was made, and a sign of the site's content.
// The commit hook runs it (.githooks/pre-commit). The same content keeps the same version.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

process.chdir(new URL("..", import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ""));
const PLACE = /(<small class="version">)(.*?)(<\/small>)/;
const text = file => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const page = text("index.html"), old = PLACE.exec(page)?.[2];
if (old === undefined) throw new Error("index.html has no place for the version");

const files = ["worker.js", "words.txt", "phrases.txt", "tour-failed.html", "tour-failed.js",
  ...readdirSync("tour", { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => `${f.parentPath}/${f.name}`.replaceAll("\\", "/")).sort()];
const hash = createHash("sha256").update(page.replace(PLACE, "$1$3"));
for (const file of files) hash.update(file).update(file.endsWith(".mp3") ? readFileSync(file) : text(file));
const sign = hash.digest("hex").slice(0, 6);

if (old.endsWith(sign)) console.log(`version: ${old} (no change)`);
else {
  const now = new Date().toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  writeFileSync("index.html", page.replace(PLACE, `$1${now} · ${sign}$3`));
  console.log(`version: ${now} · ${sign}`);
}
