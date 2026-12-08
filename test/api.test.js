import test from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { handle } from '../lib/router.js';

const server = http.createServer((req, res) => handle(req, res));
let base;

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const get = async (path) => {
  const res = await fetch(base + path);
  return { status: res.status, body: await res.json() };
};

test('health', async () => {
  const { status, body } = await get('/api/health');
  assert.equal(status, 200);
  assert.equal(body.ok, true);
});

test('strategies are data with steps and questions', async () => {
  const { body } = await get('/api/strategies');
  const ids = body.strategies.map((s) => s.id);
  for (const id of ['three-act', 'heros-journey', 'save-the-cat', 'snowflake', 'seven-point', 'truby-22', 'mckee', 'freytag', 'kishotenketsu', 'scene-sequel']) {
    assert.ok(ids.includes(id), 'missing strategy ' + id);
  }
  const cat = await get('/api/strategies/save-the-cat');
  assert.equal(cat.body.steps.length, 15);
  assert.ok(cat.body.steps[0].questions[0].label.length > 5);
});

test('gate blocks jumping ahead', async () => {
  const { status } = await post('/api/step/answer', { strategyId: 'three-act', stepId: 'climax', project: { answers: {} }, answers: { climax: 'x' } });
  assert.equal(status, 403);
});

test('artifact completes and opens the next step', async () => {
  const { status, body } = await post('/api/step/answer', {
    strategyId: 'three-act',
    stepId: 'setup',
    project: { answers: {} },
    answers: { setup: 'سيد لسه خارج من السجن، عايش في أوضة أبوه، وبيتجنب بنته عشان مش عايز يوريها حاله' },
  });
  assert.equal(status, 200);
  assert.equal(body.step.complete, true);
  assert.equal(body.status.currentStepId, 'theme');
  assert.ok(body.document.stats.answered >= 1);
});

test('short answer keeps the gate closed', async () => {
  const { body } = await post('/api/step/answer', { strategyId: 'three-act', stepId: 'setup', project: { answers: {} }, answers: { setup: 'قصير' } });
  assert.equal(body.step.complete, false);
  assert.equal(body.status.currentStepId, 'setup');
});

test('switching strategy keeps the project', async () => {
  const project = { answers: { setup: 'سيد خارج من السجن وبيتجنب بنته', theme: 'الحق من غير كرامة بيبقى انتقام' } };
  const { body } = await post('/api/project/status', { strategyId: 'seven-point', project });
  assert.equal(body.status.completed, 0);
  assert.equal(body.status.currentStepId, 'resolution');
  assert.ok(body.document.markdown.includes('سيد خارج من السجن'));
});

test('ideas: options and what they open', async () => {
  const { body } = await get('/api/ideas/logline');
  assert.ok(body.options.length >= 3);
  assert.ok(body.opens.consequence);
  const open = await post('/api/ideas/open', { slot: 'logline', option: body.options[0] });
  assert.ok(open.body.problem.length > 10);
});

test('combinator is deterministic per seed', async () => {
  const a = await get('/api/ideas/roll?seed=99&n=2');
  const b = await get('/api/ideas/roll?seed=99&n=2');
  assert.deepEqual(a.body.combos.map((c) => c.logline), b.body.combos.map((c) => c.logline));
  const c = await get('/api/ideas/roll?seed=100&n=2');
  assert.notDeepEqual(a.body.combos.map((c2) => c2.logline), c.body.combos.map((c2) => c2.logline));
});

test('flashback warns when it repeats the present', async () => {
  const project = { answers: { flashbackReveal: 'أبوه اتسجن ظلم وهو عنده تسعتاشر سنة', flashbackChange: 'أبوه اتسجن ظلم وهو عنده تسعتاشر سنة', sceneDraft: 'أبوه اتسجن ظلم في القسم وهو عنده تسعتاشر سنة', flashbackWho: 'سيد بيفتكره دلوقتي عشان شاف الورقة' } };
  const { body } = await post('/api/project/status', { strategyId: 'guided', project });
  const step = body.status.steps.find((s) => s.id === 'flashback');
  assert.ok(step.warnings.length >= 1);
});

test('book has 8 parts and 37 chapters', async () => {
  const { body } = await get('/api/book');
  assert.equal(body.parts.length, 8);
  const lessons = body.parts.reduce((a, p) => a + p.lessons.length, 0);
  assert.equal(lessons, 37);
  const part = await get('/api/book/1');
  assert.ok(part.body.markdown.includes('الفصل 1'));
});

test('document assembles answers into markdown', async () => {
  const project = { answers: { title: 'معالي المخالف', logline: 'سيد عايز يثبت براءة أبوه', inciting: 'الفرح في نفس الشارع' } };
  const { body } = await post('/api/project/document', { project, strategyId: 'guided' });
  assert.ok(body.markdown.startsWith('# معالي المخالف'));
  assert.ok(body.markdown.includes('## الإشعال'));
  assert.ok(body.stats.words > 0);
});
