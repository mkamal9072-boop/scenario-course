// Deterministic checks only. Nothing here judges taste, quality or originality.
// The output is a fix list against a published rubric, not a grade on craft.

const norm = (t) => String(t || '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\r/g, '');

export function countWords(text) {
  const t = norm(text).trim();
  return t ? t.split(/\s+/).filter(Boolean).length : 0;
}

const regexOf = (p, flags = 'm') => {
  try { return new RegExp(p, flags); } catch { return null; }
};

export function runCheck(text, check) {
  const t = norm(text);
  switch (check.type) {
    case 'min_words': {
      const w = countWords(t);
      return { passed: w >= check.n, detail: `${w} كلمة من ${check.n}` };
    }
    case 'max_words': {
      const w = countWords(t);
      return { passed: w <= check.n, detail: `${w} كلمة، الحد ${check.n}` };
    }
    case 'regex_any': {
      const hit = check.patterns.some((p) => regexOf(p)?.test(t));
      return { passed: hit, detail: hit ? 'موجود' : 'مش موجود' };
    }
    case 'regex_all': {
      const missing = check.patterns.filter((p) => !regexOf(p)?.test(t));
      return { passed: missing.length === 0, detail: missing.length ? `ناقص ${missing.length}` : 'موجود' };
    }
    case 'count_ge': {
      const re = regexOf(check.pattern, 'gm');
      const n = re ? (t.match(re) || []).length : 0;
      return { passed: n >= check.n, detail: `${n} من ${check.n}` };
    }
    case 'lines_ge': {
      const re = regexOf(check.pattern);
      const n = re ? norm(text).split('\n').filter((l) => re.test(l)).length : 0;
      return { passed: n >= check.n, detail: `${n} سطر من ${check.n}` };
    }
    case 'distinct_speakers_ge': {
      const names = new Set();
      for (const line of norm(text).split('\n')) {
        const m = line.match(/^\s*([^\s:：]{2,25})\s*[:：]/);
        if (m) names.add(m[1].trim());
      }
      return { passed: names.size >= check.n, detail: `${names.size} متكلم من ${check.n}` };
    }
    case 'not_regex': {
      const hit = check.patterns.some((p) => regexOf(p)?.test(t));
      return { passed: !hit, detail: hit ? 'فيه عبارات المفروض تتشال' : 'نضيف' };
    }
    case 'avg_sentence_words_max': {
      const sentences = t.split(/[.!؟\n]+/).map((s) => s.trim()).filter((s) => s.length > 1);
      if (!sentences.length) return { passed: false, detail: 'مفيش جمل' };
      const avg = sentences.reduce((a, s) => a + countWords(s), 0) / sentences.length;
      return { passed: avg <= check.n, detail: `متوسط ${avg.toFixed(1)} كلمة للجملة` };
    }
    default:
      return { passed: false, detail: 'قاعدة غير معروفة' };
  }
}

// --- format, orthography and continuity: always checked, never scored on taste
export function orthography(text) {
  const t = norm(text);
  const issues = [];
  if (/[ \t]{2,}/.test(t)) issues.push('فيه مسافات مكررة وسط السطور');
  if (/\s+[،.:؛؟!]/.test(t)) issues.push('فيه مسافة قبل علامة ترقيم');
  if (/[؟!]{2,}/.test(t)) issues.push('فيه علامات ترقيم مكررة (؟؟ أو !!)');
  if (/\u0640/.test(t)) issues.push('فيه تطويل (ـ) جوه الكلمات');
  if (/[A-Za-z]{2,}/.test(t) && /[\u0600-\u06ff]/.test(t)) {
    // latin inside arabic is fine in screenplay slugs, flag only if it dominates
  }
  return { passed: issues.length === 0, issues };
}

export function dialogueStats(text) {
  const lines = norm(text).split('\n').map((l) => l.trim()).filter(Boolean);
  const dialogue = lines.filter((l) => /^[^\s:：]{2,25}\s*[:：]/.test(l) || /^[«"]/.test(l)).length;
  const action = lines.length - dialogue;
  const ratio = lines.length ? Number((dialogue / lines.length).toFixed(2)) : 0;
  return { lines: lines.length, dialogueLines: dialogue, actionLines: action, dialogueRatio: ratio };
}

export function nameContinuity(text) {
  const t = norm(text);
  const cues = new Set();
  for (const line of t.split('\n')) {
    const m = line.match(/^\s*([^\s:：]{2,25})\s*[:：]/);
    if (m) cues.add(m[1].trim());
  }
  const missing = [...cues].filter((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const inAction = new RegExp(escaped, 'g');
    const hits = (t.match(inAction) || []).length;
    return hits < 2; // appears only as a cue, never in the action
  });
  return { speakers: [...cues], missingFromAction: missing, passed: missing.length === 0 };
}

export function deterministicReport(text, criteria, passScore) {
  let earned = 0, total = 0;
  const results = [];
  for (const c of criteria) {
    total += c.weight;
    const r = runCheck(text, c.check);
    if (r.passed) earned += c.weight;
    results.push({
      id: c.id,
      label: c.label,
      weight: c.weight,
      passed: r.passed,
      detail: r.detail,
      fix: r.passed ? undefined : c.hint,
    });
  }
  const score = total ? Math.round((earned / total) * 100) : 0;
  const fixes = results.filter((r) => !r.passed).map((r) => ({ id: r.id, fix: r.fix || r.label }));
  return {
    score,
    passScore,
    passed: score >= passScore,
    earned,
    total,
    criteria: results,
    fixes,
    format: {
      orthography: orthography(text),
      dialogue: dialogueStats(text),
      names: nameContinuity(text),
    },
  };
}

export const NOT_JUDGED = [
  'لو النص حلو أو وحش',
  'الأصالة: هل الفكرة جديدة',
  'الموضوع والثيمة: هل الحكاية تستاهل تتكتب',
  'النص التحتي: هل فيه حاجة تحت الكلام فعلاً',
  'جودة الحوار: هل كل شخصية بتتكلم بصوتها',
  'الجدوى التجارية: هل حد هيدفع في ده',
];

export const HONEST_LIMITS = [
  'التقييم deterministic: قواعد ثابتة على شكل النص ووجود عناصر من الروبرك المنشور.',
  'الدرجة دي نسبة مطابقة للروبرك، مش درجة في الكتابة، ومفيش فيها تقدير حرفي (A/B/C).',
  'مفيش هنا أي نموذج ذكاء بيفهم السيناريو؛ النظام مش بيدّعي إنه فاهم النص.',
  'الذوق والحكم الفني محتاج قراءة بشرية، والـAPI بيقول في كل رد إيه اللي مش بيحكم فيه.',
];
