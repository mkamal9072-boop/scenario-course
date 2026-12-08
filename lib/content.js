// Loads the course content once and builds the lesson index from the book files.
import fs from 'node:fs';
import path from 'node:path';
import { renderMarkdown } from './markdown.js';

const ROOT = process.env.CONTENT_ROOT || path.join(process.cwd());
const contentDir = path.join(ROOT, 'content');
const bookDir = path.join(contentDir, 'book');

export const course = JSON.parse(fs.readFileSync(path.join(contentDir, 'course.json'), 'utf8'));
export const rubric = JSON.parse(fs.readFileSync(path.join(contentDir, 'rubric.json'), 'utf8'));

// the rubric file is the source of truth for what gets checked
for (const stage of course.stages) {
  const r = rubric.stages[stage.id];
  if (r) stage.exercise.criteria = r.criteria;
}

const partMarkdown = {};
for (const stage of course.stages) {
  const file = path.join(bookDir, `part-${stage.order}.md`);
  partMarkdown[stage.order] = fs.readFileSync(file, 'utf8');
}
const appendixMarkdown = fs.readFileSync(path.join(bookDir, 'appendix.md'), 'utf8');

function splitSections(md) {
  const lines = md.split('\n');
  const sections = [];
  let cur = { heading: '', body: [] };
  for (const line of lines) {
    const m = line.match(/^##\s+(.*)$/);
    if (m) {
      if (cur.heading || cur.body.length) sections.push(cur);
      cur = { heading: m[1], body: [] };
    } else if (/^#\s+/.test(line)) {
      continue;
    } else {
      cur.body.push(line);
    }
  }
  if (cur.heading || cur.body.length) sections.push(cur);
  return sections;
}

const lessons = new Map();
for (const stage of course.stages) {
  for (const sec of splitSections(partMarkdown[stage.order])) {
    const m = sec.heading.match(/^الفصل\s+(\d+)\s+—\s+(.*)$/);
    if (!m) continue;
    const number = Number(m[1]);
    const id = `ch-${number}`;
    const md = sec.body.join('\n').trim();
    lessons.set(id, {
      id,
      stageId: stage.id,
      stageOrder: stage.order,
      number,
      title: m[2].trim(),
      markdown: md,
      html: renderMarkdown(md),
      words: md.split(/\s+/).filter(Boolean).length,
    });
  }
}

export function getLesson(id) {
  return lessons.get(id) || null;
}

export function stageLessons(stage) {
  return stage.lessons.map((l) => lessons.get(l.id)).filter(Boolean);
}

export function getStage(idOrOrder) {
  return (
    course.stages.find((s) => s.id === idOrOrder) ||
    course.stages.find((s) => String(s.order) === String(idOrOrder)) ||
    null
  );
}

export function bookPart(order) {
  const stage = getStage(order);
  if (!stage) return null;
  return {
    part: stage.order,
    title: stage.title,
    markdown: partMarkdown[stage.order],
    html: renderMarkdown(partMarkdown[stage.order]),
    audio: stage.audio,
  };
}

export function bookAppendix() {
  return { title: 'الملاحق: قوالب ومسرد ومصادر', markdown: appendixMarkdown, html: renderMarkdown(appendixMarkdown) };
}

export function bookIndex() {
  return {
    title: course.meta.title,
    parts: course.stages.map((s) => ({
      part: s.order,
      stageId: s.id,
      title: s.title,
      lessons: s.lessons.map((l) => ({ id: l.id, number: l.number, title: l.title, words: l.words })),
      audio: s.audio,
    })),
    appendix: { title: 'الملاحق', words: appendixMarkdown.split(/\s+/).filter(Boolean).length },
    totalWords: course.stages.reduce((a, s) => a + s.lessons.reduce((b, l) => b + l.words, 0), 0),
  };
}

export function publicStage(stage, unlocked) {
  return {
    id: stage.id,
    order: stage.order,
    title: stage.title,
    goal: stage.goal,
    minutes: stage.minutes,
    locked: !unlocked.includes(stage.order),
    audio: stage.audio,
    lessons: stage.lessons.map((l) => ({ id: l.id, number: l.number, title: l.title, words: l.words, task: l.task, minutes: l.minutes })),
    exercise: stage.locked
      ? undefined
      : {
          id: stage.exercise.id,
          title: stage.exercise.title,
          prompt: stage.exercise.prompt,
          minWords: stage.exercise.minWords,
          maxWords: stage.exercise.maxWords,
          checklist: stage.exercise.checklist,
          criteria: stage.exercise.criteria.map((c) => ({ id: c.id, label: c.label, weight: c.weight })),
        },
    summary: stage.locked ? undefined : stage.summary,
  };
}
