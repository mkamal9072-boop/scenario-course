// HTTP router shared by the local Node server and the serverless entry point.
import { course, rubric, getStage, getLesson, publicStage, stageLessons, bookIndex, bookPart, bookAppendix } from './content.js';
import { deterministicReport, HONEST_LIMITS, NOT_JUDGED, countWords } from './scoring.js';
import { newProgress, verifyProgress, signProgress } from './progress.js';
import { plan, allSteps, projectStatus, applyAnswers, buildDocument, normalizeProject, emptyProject } from './project.js';
import { strategyList, getStrategy } from './strategies.js';
import { ideasFor, openDirection, roll, combinatorMeta, ideas } from './ideas.js';

const API_VERSION = '1.0.0';
const MAX_BODY = 200_000;

const buckets = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const b = buckets.get(ip) || { count: 0, reset: now + 60_000 };
  if (now > b.reset) { b.count = 0; b.reset = now + 60_000; }
  b.count += 1;
  buckets.set(ip, b);
  if (buckets.size > 5000) buckets.clear();
  return b.count > 90;
}

function send(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-progress-token',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

async function readBody(req) {
  if (req.method !== 'POST') return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('body_too_large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('bad_json');
  }
}

function progressFrom(req, url, body) {
  const token =
    req.headers['x-progress-token'] ||
    url.searchParams.get('progress') ||
    (body && body.progressToken) ||
    null;
  return verifyProgress(token) || newProgress();
}

const ENDPOINTS = [
  { method: 'GET', path: '/api/ideas/:slot', what: 'بنك اتجاهات لخانة في المشروع، وإيه اللي بيفتحه كل اتجاه' },
  { method: 'POST', path: '/api/ideas/open', what: 'إيه اللي بيفتحه اتجاه معين: نتيجة، مشاهد، ومشكلة هتفرضها' },
  { method: 'GET', path: '/api/ideas/roll', what: 'توليف تركيبات (شخصية/هدف/عائق/وقت/تحول) ببذرة ثابتة' },
  { method: 'GET', path: '/api/strategies', what: 'الاستراتيجيات كلها (تلات فصول، رحلة البطل، Save the Cat، …)' },
  { method: 'GET', path: '/api/strategies/:id', what: 'خطوات استراتيجية واحدة وأسئلتها والأثر المطلوب من كل خطوة' },
  { method: 'GET', path: '/api/plan', what: 'خطوات التفكير كلها: أسئلة، اتجاهات، وإيه اللي كل خطوة بتطلعه' },
  { method: 'POST', path: '/api/step/answer', what: 'تسليم إجابات خطوة، وترجع المستند اللي بيكبر' },
  { method: 'POST', path: '/api/project/status', what: 'حالة كل خطوة: مفتوحة، مقفولة، خلصت' },
  { method: 'POST', path: '/api/project/document', what: 'المستند المجمّع من كل الإجابات (ماركداون وHTML)' },
  { method: 'GET', path: '/api/health', what: 'حالة الخدمة' },
  { method: 'GET', path: '/api/course', what: 'بيانات الكورس والمراحل وحالة القفل' },
  { method: 'GET', path: '/api/stages', what: 'قائمة المراحل' },
  { method: 'GET', path: '/api/stages/:id', what: 'مرحلة واحدة بدروسه وتمرينه' },
  { method: 'GET', path: '/api/lessons/:id', what: 'درس واحد كنص وHTML' },
  { method: 'POST', path: '/api/submit', what: 'تسليم تمرين مرحلة والحصول على تقييم' },
  { method: 'GET', path: '/api/book', what: 'فهرس الكتاب' },
  { method: 'GET', path: '/api/book/:part', what: 'جزء من الكتاب كنص وHTML' },
  { method: 'GET', path: '/api/book/appendix', what: 'الملاحق' },
  { method: 'GET', path: '/api/rubric', what: 'الروبرك المنشور: إيه اللي بيتقاس وإيه اللي مش بيتقاس' },
  { method: 'GET', path: '/api/openapi.json', what: 'وصف الـAPI بصيغة OpenAPI 3.1' },
];

export async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, x-progress-token',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-max-age': '86400',
    });
    return res.end();
  }

  if (path.startsWith('/api')) {
    if (rateLimited(ip)) return send(res, 429, { error: 'too_many_requests', message: 'استنى شوية وجرب تاني.' });
    let body = null;
    try {
      body = await readBody(req);
    } catch (err) {
      return send(res, err.message === 'body_too_large' ? 413 : 400, {
        error: err.message,
        message: err.message === 'body_too_large' ? 'النص كبير أوي، الحد ٢٠٠ كيلوبايت.' : 'الجسم مش JSON صالح.',
      });
    }

    const progress = progressFrom(req, url, body);

    if (path === '/api' || path === '/api/') {
      return send(res, 200, { name: course.meta.title, version: API_VERSION, endpoints: ENDPOINTS, docs: '/docs/API.md' });
    }
    if (path === '/api/ideas') {
      return send(res, 200, { note: ideas.note, bank: ideas.bank, openers: ideas.openers, combinator: combinatorMeta() });
    }
    if (path === '/api/ideas/roll') {
      const seed = Number(url.searchParams.get('seed') || Date.now() % 100000);
      const n = Number(url.searchParams.get('n') || 3);
      return send(res, 200, { seed, combos: roll(seed, n) });
    }
    if (path === '/api/ideas/open') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed', message: 'استخدم POST.' });
      const slot = typeof body?.slot === 'string' ? body.slot : '';
      const option = typeof body?.option === 'string' ? body.option : '';
      if (!slot || !option) return send(res, 400, { error: 'slot_and_option_required', message: 'ابعت slot و option.' });
      return send(res, 200, openDirection(slot, option));
    }
    const ideasMatch = path.match(/^\/api\/ideas\/([\w-]+)$/);
    if (ideasMatch) {
      return send(res, 200, { slot: ideasMatch[1], ...ideasFor(ideasMatch[1]) });
    }
    if (path === '/api/strategies') {
      return send(res, 200, { strategies: strategyList() });
    }
    const stratMatch = path.match(/^\/api\/strategies\/([\w-]+)$/);
    if (stratMatch) {
      const strat = getStrategy(stratMatch[1]);
      if (!strat) return send(res, 404, { error: 'strategy_not_found', message: 'الاستراتيجية دي مش موجودة.' });
      return send(res, 200, { id: strat.id, name: strat.name, origin: strat.origin, note: strat.note, bestFor: strat.bestFor, steps: strat.steps });
    }
    if (path === '/api/plan') {
      return send(res, 200, {
        version: plan.version,
        title: plan.title,
        promise: plan.promise,
        chapterDefault: plan.chapterDefault,
        phases: plan.phases.map((ph) => ({
          id: ph.id, order: ph.order, title: ph.title, goal: ph.goal, bookPart: ph.bookPart,
          steps: ph.steps.map((st) => ({ id: st.id, order: st.order, title: st.title, artifact: st.artifact, why: st.why, questions: st.questions })),
        })),
        steps: allSteps.map((st) => ({ id: st.id, order: st.order, title: st.title, phaseId: st.phaseId, artifact: st.artifact })),
      });
    }
    if (path === '/api/project/empty') {
      return send(res, 200, emptyProject());
    }
    if (path === '/api/project/status') {
      const project = normalizeProject(body?.project);
      const strategyId = typeof body?.strategyId === 'string' ? body.strategyId : 'guided';
      return send(res, 200, { status: projectStatus(project, strategyId), document: buildDocument(project, strategyId) });
    }
    if (path === '/api/step/answer') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed', message: 'استخدم POST.' });
      const project = normalizeProject(body?.project);
      const stepId = typeof body?.stepId === 'string' ? body.stepId : '';
      if (!stepId) return send(res, 400, { error: 'step_required', message: 'ابعت stepId، زي "s1".' });
      const answers = body?.answers && typeof body.answers === 'object' ? body.answers : {};
      const strategyId = typeof body?.strategyId === 'string' ? body.strategyId : 'guided';
      const result = applyAnswers(stepId, answers, project, strategyId);
      if (result.error === 'step_not_found') return send(res, 404, { error: 'step_not_found', message: 'الخطوة دي مش موجودة.' });
      if (result.error === 'step_locked') return send(res, 403, { error: 'step_locked', message: result.message });
      const document = buildDocument(result.project, strategyId);
      return send(res, 200, {
        project: result.project,
        step: result.step,
        status: result.status,
        document: { title: document.title, stats: document.stats, complete: document.complete },
        message: result.step.complete ? 'الخطوة كمّلت. اللي بعدها اتفتح.' : 'الإجابات اتحفظت، وفاضل بنود.',
      });
    }
    if (path === '/api/project/document') {
      const project = normalizeProject(body?.project);
      const strategyId = typeof body?.strategyId === 'string' ? body.strategyId : 'guided';
      return send(res, 200, buildDocument(project, strategyId));
    }
    if (path === '/api/health') {
      return send(res, 200, { ok: true, version: API_VERSION, stages: course.stages.length, lessons: course.stages.reduce((a, s) => a + s.lessons.length, 0) });
    }
    if (path === '/api/course') {
      return send(res, 200, {
        meta: course.meta,
        passScore: course.passScore,
        unlocked: progress.unlocked,
        scores: progress.scores,
        firstWeek: course.firstWeek,
        rubricVersion: rubric.version,
        notJudged: NOT_JUDGED,
        stages: course.stages.map((s) => publicStage(s, progress.unlocked)),
        limits: HONEST_LIMITS,
      });
    }
    if (path === '/api/stages') {
      return send(res, 200, {
        passScore: course.passScore,
        unlocked: progress.unlocked,
        stages: course.stages.map((s) => ({
          id: s.id,
          order: s.order,
          title: s.title,
          goal: s.goal,
          minutes: s.minutes,
          locked: !progress.unlocked.includes(s.order),
          lessons: s.lessons.length,
          exercise: s.exercise.title,
          audio: s.audio,
        })),
      });
    }
    const stageMatch = path.match(/^\/api\/stages\/([\w-]+)$/);
    if (stageMatch) {
      const stage = getStage(stageMatch[1]);
      if (!stage) return send(res, 404, { error: 'stage_not_found', message: 'المرحلة دي مش موجودة.' });
      if (!progress.unlocked.includes(stage.order)) {
        return send(res, 403, {
          error: 'stage_locked',
          message: `المرحلة ${stage.order} مقفولة. سلّم تمرين المرحلة ${stage.order - 1} الأول.`,
          unlocked: progress.unlocked,
        });
      }
      return send(res, 200, {
        ...publicStage(stage, progress.unlocked),
        lessons: stageLessons(stage).map((l) => ({ id: l.id, number: l.number, title: l.title, words: l.words })),
      });
    }
    const lessonMatch = path.match(/^\/api\/lessons\/([\w-]+)$/);
    if (lessonMatch) {
      const lesson = getLesson(lessonMatch[1]);
      if (!lesson) return send(res, 404, { error: 'lesson_not_found', message: 'الدرس ده مش موجود.' });
      if (!progress.unlocked.includes(lesson.stageOrder)) {
        return send(res, 403, { error: 'stage_locked', message: `الدرس ده جوه المرحلة ${lesson.stageOrder} وهي لسه مقفولة.` });
      }
      return send(res, 200, lesson);
    }
    if (path === '/api/rubric') return send(res, 200, { ...rubric, notJudged: NOT_JUDGED, limits: HONEST_LIMITS });
    if (path === '/api/book') return send(res, 200, bookIndex());
    if (path === '/api/book/appendix') return send(res, 200, bookAppendix());
    const bookMatch = path.match(/^\/api\/book\/([\w-]+)$/);
    if (bookMatch) {
      const part = bookPart(bookMatch[1]);
      if (!part) return send(res, 404, { error: 'part_not_found', message: 'الجزء ده مش موجود.' });
      return send(res, 200, part);
    }
    if (path === '/api/submit') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed', message: 'استخدم POST.' });
      const stage = getStage(body?.stageId ?? '');
      if (!stage) return send(res, 400, { error: 'stage_required', message: 'ابعت stageId صح، زي "stage-1".' });
      if (!progress.unlocked.includes(stage.order)) {
        return send(res, 403, { error: 'stage_locked', message: `المرحلة ${stage.order} مقفولة، سلّم تمرين المرحلة ${stage.order - 1} الأول.` });
      }
      const text = typeof body?.text === 'string' ? body.text : '';
      const words = countWords(text);
      if (words < 20) {
        return send(res, 400, { error: 'text_too_short', message: 'النص قصير أوي. اكتب ٢٠ كلمة على الأقل قبل التسليم.', words });
      }
      if (text.length > 20000) {
        return send(res, 400, { error: 'text_too_long', message: 'النص أطول من ٢٠ ألف حرف. اقسمه أو اختصر.', chars: text.length });
      }

      const report = deterministicReport(text, stage.exercise.criteria, course.passScore);
      const state = {
        ...progress,
        unlocked: [...progress.unlocked],
        scores: { ...(progress.scores || {}) },
        attempts: { ...(progress.attempts || {}) },
        peerReview: { ...(progress.peerReview || {}) },
      };
      state.attempts[stage.order] = (state.attempts[stage.order] || 0) + 1;
      state.scores[stage.order] = report.score;
      const attempts = state.attempts[stage.order];
      const attemptsLeft = Math.max(0, rubric.escalateAfterAttempts - attempts);

      let gate = { opened: false, via: null };
      if (report.passed) gate = { opened: true, via: 'rubric' };
      else if (attempts >= rubric.escalateAfterAttempts) {
        gate = { opened: true, via: 'peer_review' };
        state.peerReview[stage.order] = true;
      }

      let nextStage = null;
      if (gate.opened) {
        const next = course.stages.find((s) => s.order === stage.order + 1);
        if (next && !state.unlocked.includes(next.order)) {
          state.unlocked.push(next.order);
          nextStage = { id: next.id, order: next.order, title: next.title };
        }
      }
      state.updated = new Date().toISOString();
      const progressToken = signProgress(state);

      const message = report.passed
        ? nextStage
          ? `عدّيت مطابقة الروبرك. المرحلة ${nextStage.order} اتفتحت: ${nextStage.title}.`
          : 'عدّيت آخر مرحلة. المسودة جاهزة لخطة التلاتين يوم.'
        : gate.opened
          ? 'المرحلة اتفتحت للمراجعة البشرية بدل ما تفضل مقفولة. عدّل الناقص، وخلّي حد يقرأ.'
          : `المرحلة الجاية لسه مقفولة. عندك ${attemptsLeft} محاولة قبل ما تتحول لمراجعة بشرية. عدّل الناقص وسلّم تاني.`;

      return send(res, 200, {
        stageId: stage.id,
        stageOrder: stage.order,
        words,
        attempts,
        attemptsLeft,
        rubricVersion: rubric.version,
        deterministic: report,
        gate: { ...gate, nextStage },
        human: {
          needed: true,
          why: ['الذوق والحكم الفني والنص التحتي محتاجين قارئ بشري', 'الدرجة دي مطابقة شكل، مش حكم على الكتابة'],
          notJudged: NOT_JUDGED,
          peerReviewRequested: Boolean(state.peerReview[stage.order]),
        },
        unlocked: state.unlocked,
        progressToken,
        limits: HONEST_LIMITS,
        message,
      });
    }
    if (path === '/api/openapi.json') {
      return send(res, 200, openapi(), { 'cache-control': 'public, max-age=3600' });
    }
    return send(res, 404, { error: 'not_found', message: 'المسار ده مش موجود. شوف /api.', endpoints: ENDPOINTS });
  }

  return false; // not an API route: caller serves static files
}

function openapi() {
  const stageParam = { name: 'id', in: 'path', required: true, schema: { type: 'string', examples: ['stage-1'] } };
  return {
    openapi: '3.1.0',
    info: {
      title: course.meta.title + ' API',
      version: API_VERSION,
      description:
        'API لكورس كتابة سيناريو بمراحل مقفولة. التقييم قائم على قواعد شكلية ومش بيحكم على الجودة الفنية.',
      license: { name: 'MIT' },
    },
    servers: [{ url: '/' }],
    paths: {
      '/api/health': { get: { summary: 'حالة الخدمة', responses: { 200: { description: 'ok' } } } },
      '/api/course': {
        get: {
          summary: 'الكورس كامل مع حالة القفل',
          parameters: [{ name: 'progress', in: 'query', schema: { type: 'string' } }],
          responses: { 200: { description: 'الكورس' } },
        },
      },
      '/api/stages': {
        get: { summary: 'قائمة المراحل', parameters: [{ name: 'progress', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'المراحل' } } },
      },
      '/api/stages/{id}': {
        get: { summary: 'مرحلة واحدة', parameters: [stageParam], responses: { 200: { description: 'المرحلة' }, 403: { description: 'مقفولة' } } },
      },
      '/api/lessons/{id}': {
        get: {
          summary: 'درس واحد',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', examples: ['ch-1'] } }],
          responses: { 200: { description: 'الدرس' }, 403: { description: 'مقفول' } },
        },
      },
      '/api/submit': {
        post: {
          summary: 'تسليم تمرين وتقييمه',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['stageId', 'text'],
                  properties: {
                    stageId: { type: 'string', examples: ['stage-1'] },
                    text: { type: 'string' },
                    progressToken: { type: 'string', description: 'اختياري: التوكن اللي رجع من تسليم سابق' },
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'التقييم والتوكن الجديد' }, 403: { description: 'المرحلة مقفولة' } },
        },
      },
      '/api/book': { get: { summary: 'فهرس الكتاب', responses: { 200: { description: 'الفهرس' } } } },
      '/api/book/{part}': {
        get: {
          summary: 'جزء من الكتاب',
          parameters: [{ name: 'part', in: 'path', required: true, schema: { type: 'string', examples: ['1', 'appendix'] } }],
          responses: { 200: { description: 'الجزء كنص وHTML' } },
        },
      },
    },
  };
}

export { ENDPOINTS };
