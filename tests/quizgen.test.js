import { test } from "node:test";
import assert from "node:assert/strict";
import { generateQuiz, sentenceItems } from "../js/quizgen.js";
import { MODULES } from "../js/data/lessons.js";
import { DICTIONARY, NOT_LISTED, COMMONLY_MISTAKEN } from "../js/data/dictionary.js";

const data = { modules: MODULES, dictionary: DICTIONARY, notListed: NOT_LISTED, mistaken: COMMONLY_MISTAKEN };
const unapproved = new Set([...DICTIONARY, ...NOT_LISTED].map((d) => d.word));

function valid(q) {
  assert.ok(q.q && q.explain, "question and explanation");
  assert.ok(q.options.length >= 2);
  assert.ok(q.answer >= 0 && q.answer < q.options.length, `answer index for: ${q.q}`);
  assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, q.options.length, `distinct options: ${q.options}`);
}

for (const topic of ["mixed", "rules", "words", "sentences", "module:verbs"]) {
  test(`generates a valid quiz: ${topic}`, () => {
    for (let run = 0; run < 30; run++) {
      const qs = generateQuiz(data, { topic, count: 10 });
      assert.ok(qs.length > 0);
      if (topic !== "module:verbs") assert.equal(qs.length, 10);
      qs.forEach(valid);
      assert.equal(new Set(qs.map((q) => q.q + q.options.join())).size, qs.length, "no duplicate questions");
    }
  });
}

test("word questions have the correct answer", () => {
  for (let run = 0; run < 50; run++) {
    for (const q of generateQuiz(data, { topic: "words", count: 20 })) {
      const ans = q.options[q.answer];
      if (q.q.startsWith("Which word is NOT approved")) {
        assert.ok(unapproved.has(ans));
        q.options.filter((o) => o !== ans).forEach((o) => assert.ok(!unapproved.has(o), `${o} is approved`));
      } else if (q.q.startsWith("Which word is approved")) {
        assert.ok(!unapproved.has(ans));
        q.options.filter((o) => o !== ans).forEach((o) => assert.ok(unapproved.has(o), `${o} is not approved`));
      } else {
        const word = q.q.match(/^"([^"]+)"/)[1];
        const d = [...DICTIONARY, ...NOT_LISTED].find((x) => x.word === word);
        const alts = d.alternatives.map((a) => a.toLowerCase());
        assert.ok(alts.includes(ans));
        q.options.filter((o) => o !== ans).forEach((o) => assert.ok(!alts.includes(o)));
      }
    }
  }
});

test("a different quiz each time", () => {
  const a = generateQuiz(data, { count: 10 }).map((q) => q.q + q.options.join());
  const b = generateQuiz(data, { count: 10 }).map((q) => q.q + q.options.join());
  assert.notDeepEqual(a, b);
});

test("sentence questions use only lesson examples with a cleaned 'not STE' text", () => {
  const items = sentenceItems(MODULES);
  assert.ok(items.length > 20);
  for (const it of items) assert.ok(!/\("[^"]*" as/.test(it.bad), it.bad);
});
