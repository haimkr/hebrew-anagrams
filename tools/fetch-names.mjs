// Collects names of well-known people from Wikidata (CC0): "full name<tab>number of Wikipedia editions".
//   node fetch-names.mjs <output file>
import { writeFileSync } from "node:fs";

// Israelis with an article in at least 4 languages, and people anywhere with at least 70 (split by trade to keep queries short).
const people = (where, least) => `SELECT ?l ?s WHERE { ${where} ?i wikibase:sitelinks ?s. FILTER(?s >= ${least}) ?i rdfs:label ?l. FILTER(LANG(?l) = "he") }`;
const trades = { writer: "Q36180", actor: "Q33999", singer: "Q177220", composer: "Q36834", painter: "Q1028181", scientist: "Q901", philosopher: "Q4964182", director: "Q2526255" };
const queries = { israeli: people("?i wdt:P27 wd:Q801.", 4) };
for (const [name, id] of Object.entries(trades)) queries[name] = people(`?i wdt:P106 wd:${id}.`, 70);

// Politicians are too many for one query, so only heads of state and government.
queries.leader = people("?c wdt:P31 wd:Q3624078. { ?c p:P35/ps:P35 ?i } UNION { ?c p:P6/ps:P6 ?i }", 40);
// Everyone who was a member of the Knesset, however few articles they have.
queries.knesset = people("?i wdt:P39 wd:Q4047513.", 0);

const names = new Map(), waiting = Object.entries(queries);
async function worker() {
  for (let next; (next = waiting.shift());) {
    const [name, query] = next;
    try {
      const response = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query),
        { headers: { "User-Agent": "hebrew-word-list/1.0" }, signal: AbortSignal.timeout(58000) });
      if (!response.ok) throw new Error(response.status);
      const rows = (await response.json()).results.bindings;
      for (const { l, s } of rows) names.set(l.value, Math.max(names.get(l.value) || 0, Number(s.value)));
      console.log(name, rows.length);
    } catch (error) { console.log(name, "failed:", error.message); }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync(process.argv[2], [...names].sort((a, b) => b[1] - a[1]).map(row => row.join("\t")).join("\n") + "\n");
console.log(`${names.size} names`);
