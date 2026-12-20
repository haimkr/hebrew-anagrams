// Streams Google Books Ngrams (heb, 20200217, CC BY 3.0) and keeps Hebrew word pairs printed at least 40 times since 1950.
// node fetch-pairs.mjs <file number 0-9>
import { createGunzip } from "node:zlib"; import { Readable } from "node:stream"; import { createInterface } from "node:readline"; import { writeFileSync } from "node:fs";
const n = process.argv[2];
const r = await fetch(`http://storage.googleapis.com/books/ngrams/books/20200217/heb/2-0000${n}-of-00010.gz`);
if (!r.ok) throw new Error(r.status);
const pair = /^([א-ת]['"׳״א-ת]*[א-ת]['׳]?) ([א-ת]['"׳״א-ת]*[א-ת]['׳]?)\t/, out = []; let seen = 0;
for await (const line of createInterface({ input: Readable.fromWeb(r.body).pipe(createGunzip()), crlfDelay: Infinity })) {
  if (++seen % 2e7 === 0) console.log(seen, out.length);
  const m = pair.exec(line); if (!m) continue;
  let total = 0; for (const part of line.slice(m[0].length).split("\t")) { const [y, c] = part.split(","); if (+y >= 1950) total += +c; }
  if (total >= 40) out.push(`${m[1]} ${m[2]}\t${total}`);
}
writeFileSync(`pairs-${n}.tsv`, out.join("\n") + "\n"); console.log("done", seen, out.length);
