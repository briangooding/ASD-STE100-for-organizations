// Random quiz generator. No DOM, so it also runs in Node.
//
// Question sources:
//   rules      The quiz questions of the learning modules.
//   words      Questions made from the word list (approved alternatives,
//              unapproved words, approved words that writers avoid).
//   sentences  "Which sentence is STE?" from the lesson examples.
//
// A question is { q, options, answer, explain, source }.

export const QUIZ_TOPICS = [
  { id: "mixed", label: "All topics" },
  { id: "rules", label: "Writing rules (module questions)" },
  { id: "words", label: "Word list" },
  { id: "sentences", label: "STE or not STE? (sentences)" },
];

const isSingleWord = (w) => /^[a-z][a-z-]*$/.test(w);

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

// Puts the correct option at a random position.
function makeQuestion(q, correct, wrong, explain, source, rng) {
  const options = shuffle([correct, ...wrong], rng);
  return { q, options, answer: options.indexOf(correct), explain, source };
}

// Picks n distinct items that pass the test.
function pickDistinct(pool, n, rng, test = () => true) {
  const out = [];
  const seen = new Set();
  for (const item of shuffle(pool, rng)) {
    const key = String(item).toLowerCase();
    if (seen.has(key) || !test(item)) continue;
    seen.add(key);
    out.push(item);
    if (out.length === n) break;
  }
  return out;
}

function quote(w) {
  return `"${w}"`;
}

export function buildWordGenerators({ dictionary = [], notListed = [], mistaken = [] }) {
  const unapproved = [...dictionary, ...notListed].filter((d) => d.alternatives?.length && !d.alternatives[0].startsWith("("));
  const unapprovedSet = new Set([...dictionary, ...notListed].map((d) => d.word.toLowerCase()));
  // Approved single words: the alternatives in the dictionary.
  const approvedWords = [
    ...new Set(
      unapproved.flatMap((d) => d.alternatives).map((a) => a.toLowerCase()).filter((a) => isSingleWord(a) && !unapprovedSet.has(a))
    ),
  ];
  const unapprovedSingle = unapproved.filter((d) => isSingleWord(d.word));
  // Approved words that writers avoid by mistake. Leave out words that are
  // approved in one part of speech only ("check", "help", "about").
  const mistakenOk = mistaken.filter((m) => /^Approved\./.test(m.note || "") && !unapprovedSet.has(m.word));

  const gens = [];

  if (unapproved.length >= 4) {
    gens.push({
      key: "alt",
      make(rng) {
        const d = pick(unapproved, rng);
        const own = new Set(d.alternatives.map((a) => a.toLowerCase()));
        const correct = d.alternatives[0].toLowerCase();
        const wrong = pickDistinct(
          unapproved.map((o) => o.alternatives[0].toLowerCase()),
          3,
          rng,
          (a) => !own.has(a) && a !== d.word
        );
        if (wrong.length < 3) return null;
        const alts = d.alternatives.map(quote).join(", ");
        return {
          id: `alt:${d.word}`,
          question: makeQuestion(
            `${quote(d.word)} is not an approved STE word. Which approved word can you use instead?`,
            correct,
            wrong,
            `Approved alternatives for ${quote(d.word)}: ${alts}.${d.note ? " " + d.note : ""}`,
            "Word list",
            rng
          ),
        };
      },
    });
  }

  if (unapprovedSingle.length && approvedWords.length >= 3) {
    gens.push({
      key: "unapproved",
      make(rng) {
        const d = pick(unapprovedSingle, rng);
        const wrong = pickDistinct(approvedWords, 3, rng, (w) => w !== d.word);
        if (wrong.length < 3) return null;
        return {
          id: `unapproved:${d.word}`,
          question: makeQuestion(
            "Which word is NOT approved in STE?",
            d.word,
            wrong,
            `${quote(d.word)} is not approved. Use ${d.alternatives.map(quote).join(" or ")}. The other words are approved.`,
            "Word list",
            rng
          ),
        };
      },
    });
  }

  if (mistakenOk.length && unapprovedSingle.length >= 3) {
    gens.push({
      key: "mistaken",
      make(rng) {
        const m = pick(mistakenOk, rng);
        const wrong = pickDistinct(unapprovedSingle.map((d) => d.word), 3, rng, (w) => w !== m.word);
        if (wrong.length < 3) return null;
        return {
          id: `mistaken:${m.word}`,
          question: makeQuestion(
            "Which word is approved in STE?",
            m.word,
            wrong,
            `${quote(m.word)}: ${m.note} The other words are not approved.`,
            "Word list",
            rng
          ),
        };
      },
    });
  }
  return gens;
}

// Removes our own notes from an example, for example ("fire" as "start").
function cleanExample(s) {
  return s.replace(/\s*\((?:"[^"]*"\s+as|[^)]*\bmeaning\b)[^)]*\)\s*$/i, "").trim();
}

export function sentenceItems(modules) {
  return modules.flatMap((m) =>
    (m.rules || [])
      // Leave out lists of terms such as "hose / pipe / line".
      .filter((r) => r.bad && r.good && !r.bad.includes(" / ") && cleanExample(r.bad) !== cleanExample(r.good))
      .map((r) => ({ module: m.title, rule: r.rule, explain: r.explain, bad: cleanExample(r.bad), good: cleanExample(r.good) }))
  );
}

function sentenceQuestion(item, rng) {
  return makeQuestion(
    "Which text is written in STE?",
    item.good,
    [item.bad],
    `${item.rule}. ${item.explain}`,
    item.module,
    rng
  );
}

// Generates a random quiz.
//   topic   "mixed", "rules", "words", "sentences", or "module:<id>"
//   count   Number of questions (fewer if the sources have fewer).
//   rng     Random function (Math.random by default).
export function generateQuiz({ modules = [], dictionary = [], notListed = [], mistaken = [] }, { topic = "mixed", count = 10, rng = Math.random } = {}) {
  let mods = modules;
  if (topic.startsWith("module:")) mods = modules.filter((m) => m.id === topic.slice(7));

  const rulePool = mods.flatMap((m) => (m.quiz || []).map((q, i) => ({ id: `rule:${m.id}:${i}`, question: { ...q, source: m.title } })));
  const sentencePool = sentenceItems(mods).map((it, i) => ({ id: `sentence:${i}`, item: it }));
  const wordGens = topic === "mixed" || topic === "words" ? buildWordGenerators({ dictionary, notListed, mistaken }) : [];

  const sources = [];
  if (topic === "mixed" || topic === "rules" || topic.startsWith("module:")) sources.push({ kind: "rules", pool: shuffle(rulePool, rng) });
  if (topic === "mixed" || topic === "sentences" || topic.startsWith("module:")) sources.push({ kind: "sentences", pool: shuffle(sentencePool, rng) });
  if (wordGens.length) sources.push({ kind: "words", gens: wordGens });

  const out = [];
  const used = new Set();
  let attempts = 0;
  while (out.length < count && sources.length && attempts < count * 50) {
    attempts++;
    const si = Math.floor(rng() * sources.length);
    const src = sources[si];
    let entry = null;
    if (src.kind === "words") {
      entry = pick(src.gens, rng).make(rng);
      if (entry && used.has(entry.id)) entry = null;
    } else {
      const next = src.pool.pop();
      if (!next) {
        sources.splice(si, 1);
        continue;
      }
      entry = src.kind === "rules" ? next : { id: next.id, question: sentenceQuestion(next.item, rng) };
    }
    if (!entry) continue;
    used.add(entry.id);
    out.push(entry.question);
  }
  return out;
}
