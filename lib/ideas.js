// Idea banks, the combinator, and "what does this direction open".
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.CONTENT_ROOT || process.cwd();
const ideas = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'ideas.json'), 'utf8'));
const combo = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'combinator.json'), 'utf8'));

export function ideasFor(slot) {
  const entry = ideas.bank[slot];
  if (!entry) return { options: [], example: null, opens: null };
  return { options: entry.options || [], example: entry.example || null, opens: ideas.openers[slot] || null };
}

export function openDirection(slot, option) {
  const t = ideas.openers[slot];
  const text = String(option || '').trim();
  if (!t) {
    return {
      option: text,
      consequence: 'الاتجاه ده بيفتح قرار في الحكاية، لكن مفيش قالب جاهز لخانته.',
      scenes: [],
      problem: 'اكتب إيه اللي هيتغير لو اخترته، وإيه اللي هيصعب عليك بعد كده.',
    };
  }
  return {
    option: text,
    consequence: t.consequence,
    scenes: t.scenes,
    problem: t.problem,
  };
}

// seeded PRNG: same seed, same combination
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

export function roll(seed = 1, n = 3) {
  const rnd = mulberry32(Number(seed) || 1);
  const out = [];
  for (let i = 0; i < Math.max(1, Math.min(10, n)); i++) {
    const character = pick(combo.characters, rnd);
    const want = pick(combo.wants, rnd);
    const obstacle = pick(combo.obstacles, rnd);
    const setting = pick(combo.settings, rnd);
    const time = pick(combo.times, rnd);
    const turn = pick(combo.turns, rnd);
    const whatIf = pick(combo.whatIf, rnd);
    out.push({
      seed: Number(seed) || 1,
      index: i,
      logline: `${character} عايز ${want}، بس ${obstacle}، والوقت ${time}. ولو فشل، ${turn}.`,
      parts: { character, want, obstacle, setting, time, turn },
      whatIf: `${whatIf} (المكان: ${setting})`,
    });
  }
  return out;
}

export function combinatorMeta() {
  return { note: combo.note, lists: Object.fromEntries(Object.entries(combo).filter(([k]) => Array.isArray(combo[k]))) };
}

export { ideas };
