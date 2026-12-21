// Streams the single-word file of Google Books Ngrams (heb, 20200217, CC BY 3.0) and keeps Hebrew words
// printed at least 40 times since 1950, as "word<tab>times".
//   node fetch-words.mjs <output file>
import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";

const response = await fetch("http://storage.googleapis.com/books/ngrams/books/20200217/heb/1-00000-of-00001.gz");
if (!response.ok) throw new Error(response.status);
const word = /^([א-ת]['"׳״א-ת]*[א-ת]['׳]?)\t/, kept = [];
for await (const line of createInterface({ input: Readable.fromWeb(response.body).pipe(createGunzip()), crlfDelay: Infinity })) {
  const found = word.exec(line);
  if (!found) continue;
  let times = 0;
  for (const part of line.slice(found[0].length).split("\t")) {
    const [year, count] = part.split(",");
    if (Number(year) >= 1950) times += Number(count);
  }
  if (times >= 40) kept.push(`${found[1]}\t${times}`);
}
writeFileSync(process.argv[2], kept.join("\n") + "\n");
console.log(`${kept.length} words`);
