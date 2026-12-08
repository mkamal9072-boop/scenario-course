// The thinking steps: questions, gates, and the project document that grows.
import fs from 'node:fs';
import path from 'node:path';
import { renderMarkdown } from './markdown.js';
import { pathSteps, SLOTS } from './strategies.js';

const ROOT = process.env.CONTENT_ROOT || process.cwd();
export const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'plan.json'), 'utf8'));

export const allSteps = plan.phases.flatMap((p) => p.steps.map((s) => ({ ...s, phaseId: p.id, phaseTitle: p.title, bookPart: p.bookPart })));
export const stepsById = new Map(allSteps.map((s) => [s.id, s]));

export function emptyProject() {
  return { v: 1, answers: {}, title: '', updated: new Date().toISOString() };
}

export function normalizeProject(input) {
  const p = input && typeof input === 'object' ? input : {};
  const answers = p.answers && typeof p.answers === 'object' ? p.answers : {};
  return { v: 1, answers, title: typeof p.title === 'string' ? p.title : '', updated: new Date().toISOString() };
}

const textOf = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.filter(Boolean).join(' ') : v == null ? '' : String(v));

function questionState(q, value, answers) {
  const rows = q.kind === 'grid' ? Math.max(1, Number(answers[q.rowsFrom]) || plan.chapterDefault) : q.rows || 0;
  if (q.kind === 'grid') {
    const filled = (Array.isArray(value) ? value : []).filter((x) => textOf(x).trim().length >= (q.minChars || 3)).length;
    const need = q.minFilled || Math.max(3, Math.ceil(rows * 0.15));
    return { ok: filled >= need, detail: `${filled} من ${rows} سطر (المطلوب ${need})` };
  }
  if (q.kind === 'lines') {
    const filled = (Array.isArray(value) ? value : []).filter((x) => textOf(x).trim().length >= (q.minChars || 3)).length;
    return { ok: filled >= (q.rows || 3), detail: `${filled} من ${q.rows || 3} سطور` };
  }
  if (q.kind === 'number') {
    const n = Number(value);
    return { ok: Number.isFinite(n) && n > 0, detail: n ? String(n) : 'مش مكتوب' };
  }
  const t = textOf(value).trim();
  return { ok: t.length >= (q.minChars || 1), detail: `${t.length} حرف (المطلوب ${q.minChars || 1})` };
}

export function stepState(step, answers) {
  const missing = [];
  for (const q of step.questions) {
    if (!q.required) continue;
    const st = questionState(q, answers[q.id], answers);
    if (!st.ok) missing.push({ questionId: q.id, label: q.label, detail: st.detail });
  }
  return { complete: missing.length === 0, missing, warnings: warningsFor(step, answers) };
}

const STOP = new Set(['اللي', 'عشان', 'اللي', 'كان', 'كانت', 'فيه', 'فيها', 'على', 'إنه', 'إنها', 'ده', 'دي', 'مش', 'بس', 'من', 'إلى', 'عن', 'هو', 'هي']);
function words(t) {
  return new Set(String(t || '').split(/\s+/).map((w) => w.replace(/[^\u0600-\u06ff]/g, '')).filter((w) => w.length > 3 && !STOP.has(w)));
}
function overlap(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit += 1;
  return hit / Math.min(A.size, B.size);
}

export function warningsFor(step, answers) {
  const w = [];
  if (step.id !== 'flashback') return w;
  const reveal = answers.flashbackReveal || '';
  const change = answers.flashbackChange || '';
  const cover = answers.flashbackCover || '';
  if (reveal && change && overlap(reveal, change) > 0.6) {
    w.push('الفلاش باك واللي بيتغير في فهم القارئ بيتكلموا عن نفس المعلومة. لو مفيش حاجة جديدة، الفلاش باك غالباً بيغطي مشهد حاضر ضعيف.');
  }
  if (answers.sceneDraft && reveal && overlap(reveal, answers.sceneDraft) > 0.5) {
    w.push('اللي بيكشفه الفلاش باك موجود بالفعل في المشهد اللي كتبته. الفلاش باك هنا زيادة، مش كشف.');
  }
  if (String(cover).includes('محتاج يتصلح') || String(cover).includes('بديل')) {
    w.push('إنت نفسك قلت إن المشهد الحاضر محتاج يتصلح. صلّح المشهد الأول، وبعدها قرر لو الفلاش باك لسه له لازمة.');
  }
  if (change.trim().length < 40) {
    w.push('اكتب اللي بيتغير في فهم القارئ، مش اللي بيحصل في الفلاش باك.');
  }
  return w;
}

export function projectStatus(project, strategyId = 'guided') {
  const answers = project.answers || {};
  const states = [];
  let previousComplete = true;
  for (const step of pathSteps(strategyId)) {
    const st = stepState(step, answers);
    const unlocked = previousComplete;
    states.push({ id: step.id, order: step.order, title: step.title, artifact: step.artifact, complete: st.complete, unlocked, missing: st.missing, warnings: st.warnings });
    previousComplete = st.complete;
  }
  const current = states.find((s) => s.unlocked && !s.complete) || states[states.length - 1];
  return { strategyId, steps: states, currentStepId: current?.id || null, completed: states.filter((s) => s.complete).length, total: states.length };
}

export function applyAnswers(stepId, patch, project, strategyId = 'guided') {
  const step = pathSteps(strategyId).find((s) => s.id === stepId);
  if (!step) return { error: 'step_not_found' };
  const status = projectStatus(project, strategyId);
  const st = status.steps.find((s) => s.id === stepId);
  if (st && !st.unlocked) return { error: 'step_locked', message: 'الخطوة دي مقفولة. خلّص اللي قبلها الأول.' };
  const answers = { ...(project.answers || {}) };
  const errors = [];
  for (const q of step.questions) {
    if (!(q.id in patch)) continue;
    const v = patch[q.id];
    if (q.kind === 'grid' || q.kind === 'lines') {
      answers[q.id] = Array.isArray(v) ? v.map((x) => textOf(x).trim()) : [];
    } else if (q.kind === 'number') {
      const n = Number(v);
      if (v !== '' && (!Number.isFinite(n) || n <= 0 || n > 500)) errors.push({ questionId: q.id, message: 'اكتب رقم بين ١ و٥٠٠.' });
      else answers[q.id] = v === '' ? '' : String(Math.round(n));
    } else {
      answers[q.id] = textOf(v).trim();
    }
  }
  const next = normalizeProject({ ...project, answers });
  if (answers.title) next.title = answers.title;
  const state = stepState(step, next.answers);
  return { project: next, step: { id: step.id, complete: state.complete, missing: state.missing }, status: projectStatus(next, strategyId), errors };
}

/* ---------- the document that grows ---------- */
export function buildDocument(project, strategyId = 'guided') {
  const answers = project.answers || {};
  const md = [];
  const title = answers.title || project.title || 'مشروعي';
  md.push(`# ${title}`, '');
  if (answers.logline) md.push(`> ${answers.logline}`, '');

  const stats = { answered: 0, total: 0, words: 0 };
  const seen = new Set();
  for (const sid of ['guided', strategyId]) {
    for (const step of pathSteps(sid)) {
      for (const q of step.questions) {
        if (seen.has(q.id)) continue;
        seen.add(q.id);
        stats.total += 1;
        const v = answers[q.id];
        const filled = q.kind === 'grid' || q.kind === 'lines'
          ? (Array.isArray(v) ? v.filter((x) => textOf(x).trim()).length : 0)
          : textOf(v).trim() ? 1 : 0;
        if (filled) stats.answered += 1;
        stats.words += textOf(Array.isArray(v) ? v.join(' ') : v).split(/\s+/).filter(Boolean).length;
      }
    }
  }

  const label = new Map();
  for (const sid of ['guided', strategyId]) for (const step of pathSteps(sid)) for (const q of step.questions) if (!label.has(q.id)) label.set(q.id, q.label);

  for (const [slot, slotLabel] of SLOTS) {
    const v = answers[slot];
    const filled = Array.isArray(v) ? v.some((x) => textOf(x).trim()) : textOf(v).trim();
    if (!filled) continue;
    md.push(`## ${slotLabel}`, '');
    if (Array.isArray(v)) {
      v.forEach((x) => { if (textOf(x).trim()) md.push(`- ${textOf(x)}`); });
      md.push('');
    } else {
      md.push(textOf(v), '');
    }
  }

  const chapterMap = Array.isArray(answers.chapterMap) ? answers.chapterMap : [];
  const filledChapters = chapterMap.map((x, i) => ({ n: i + 1, line: textOf(x).trim() })).filter((c) => c.line);
  if (filledChapters.length) {
    md.push('## خريطة الفصول', '');
    for (const c of filledChapters) md.push(`**الفصل ${c.n}.** ${c.line}`, '');
  }
  const markdown = md.join('\n');
  const status = projectStatus(project, strategyId);
  return { title, markdown, html: renderMarkdown(markdown), stats, complete: status.completed === status.total };
}
