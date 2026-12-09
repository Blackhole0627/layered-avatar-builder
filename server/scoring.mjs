/**
 * Personality scoring. One point per answer to the code behind the chosen option.
 * Ties are broken by walking the tie-break question order and taking the first
 * answer whose code is among the tied ones.
 */

/** @returns {string[]} keys of the questions that still have no valid answer */
export function missingQuestions(test, answers) {
  return test.questions.filter((q) => !q.options.some((o) => o.key === answers[q.n])).map((q) => q.n);
}

/** @returns {string | null} winning code, or null while the test is incomplete */
export function scoreTest(test, answers) {
  if (missingQuestions(test, answers).length) return null;

  const codeOf = (n) => {
    const q = test.questions.find((x) => x.n === n);
    return q?.options.find((o) => o.key === answers[n])?.code ?? null;
  };

  const counts = Object.fromEntries(test.personalities.map((p) => [p.code, 0]));
  for (const q of test.questions) counts[codeOf(q.n)] += 1;

  const max = Math.max(...Object.values(counts));
  const tied = Object.keys(counts).filter((c) => counts[c] === max);
  if (tied.length === 1) return tied[0];

  const order = [...test.tieBreak, ...test.questions.map((q) => q.n).filter((n) => !test.tieBreak.includes(n))];
  for (const n of order) {
    const code = codeOf(n);
    if (tied.includes(code)) return code;
  }
  return tied[0];
}
