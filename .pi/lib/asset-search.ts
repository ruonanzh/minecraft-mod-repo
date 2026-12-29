// Reserve each term's top hit before filling the sheet with the best remaining scores.
export function mergeHits<T extends { key: string; score: number }>(
  groups: T[][],
  limit: number,
  identity: (hit: T) => string = (hit) => hit.key,
) {
  const best = new Map<string, T>();
  const winners = new Set<string>();
  for (const group of groups) {
    for (const [i, hit] of group.entries()) {
      const id = identity(hit);
      if (i === 0) winners.add(id);
      const prev = best.get(id);
      if (!prev || hit.score > prev.score) best.set(id, hit);
    }
  }
  return [...best]
    .sort(
      ([a, x], [b, y]) =>
        Number(winners.has(b)) - Number(winners.has(a)) || y.score - x.score,
    )
    .slice(0, limit)
    .map(([, hit], i) => ({ ...hit, position: i + 1 }));
}

// Adapted from victoria3-mod-repo 852ecb8, distanceWithin.
function distanceWithin(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let cur = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

function words(name: string) {
  return (
    name
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function wordScore(term: string, word: string) {
  if (term === word) return 100;
  if (/\p{Script=Han}/u.test(term)) {
    if (word.includes(term)) return 95;
    return 0;
  }
  if (term === word + "s" || word === term + "s" || word === term + "ed")
    return 90;
  if (word.startsWith(term)) return 80;
  if (term.length >= 4 && word.endsWith(term)) return 60;

  // Keep spelling guesses below any actual word match.
  if (term.length < 4) return 0;
  const distance = distanceWithin(term, word, 2);
  return distance <= (term.length < 7 ? 1 : 2) ? 50 - distance * 10 : 0;
}
export function rank(query: string, key: string, names: string[]) {
  const q = query.trim().toLowerCase();
  const stem = key.split("/").at(-1)!;
  const labels = [key, stem, ...names.map((n) => n.toLowerCase())];
  if (!q || key === q) return 100;
  if (q.includes("/")) return key.startsWith(q) ? 95 : 0;
  if (stem === q || stem === q.replaceAll(" ", "_")) return 100;
  if (labels.includes(q))
    return key.startsWith("item/") || key.startsWith("block/") ? 99 : 92;
  const terms = words(q);
  let best = 0;
  for (const label of labels) {
    if (label.includes(q)) best = Math.max(best, label.startsWith(q) ? 95 : 90);
    const parts = words(label);
    if (!terms.length || !parts.length) continue;
    const scores = terms.map((t) =>
      Math.max(...parts.map((w) => wordScore(t, w))),
    );
    if (scores.every((s) => s >= 8))
      best = Math.max(
        best,
        Math.min(
          97,
          Math.round(scores.reduce((a, b) => a + b, 0) / terms.length),
        ),
      );
  }
  return best;
}
