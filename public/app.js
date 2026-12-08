const state = {
  strategyId: localStorage.getItem('sc-strategy') || 'guided',
  strategies: [],
  strategy: null,
  status: null,
  project: JSON.parse(localStorage.getItem('sc-project') || 'null') || { v: 1, answers: {}, title: '' },
  doc: null,
  ideas: { bank: {}, openers: {} },
};

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
};

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function saveProject(p) {
  state.project = p;
  localStorage.setItem('sc-project', JSON.stringify(p));
}

/* ---------- boot ---------- */
async function init() {
  const [strat, ideasRes] = await Promise.all([api('/api/strategies'), api('/api/ideas')]);
  if (strat.ok) state.strategies = strat.data.strategies;
  if (ideasRes.ok) state.ideas = { bank: ideasRes.data.bank || {}, openers: ideasRes.data.openers || {} };
  renderStrategyPicker();
  await loadStrategy(state.strategyId, { silent: true });
}

function renderStrategyPicker() {
  const sel = $('#strategyPick');
  sel.innerHTML = state.strategies.map((s) => `<option value="${s.id}" ${s.id === state.strategyId ? 'selected' : ''}>${s.name} (${s.steps} خطوة)</option>`).join('');
  sel.onchange = async () => {
    state.strategyId = sel.value;
    localStorage.setItem('sc-strategy', sel.value);
    await loadStrategy(sel.value);
    const note = state.strategy?.note ? `<div class="notice">الاستراتيجية اتغيرت. مشروعك زي ما هو — اتغيّر بس ترتيب الخطوات اللي هتمشي عليها. ${state.strategy.note}</div>` : '';
    $('#stepPanel').insertAdjacentHTML('afterbegin', note);
  };
}

async function loadStrategy(id, opts = {}) {
  const { ok, data } = await api('/api/strategies/' + id);
  if (!ok) return;
  state.strategy = data;
  $('#strategyNote').textContent = `${data.origin} — ${data.bestFor || ''}`;
  await refreshStatus();
  if (!opts.silent) renderAll();
}

async function refreshStatus() {
  const { ok, data } = await api('/api/project/status', { project: state.project, strategyId: state.strategyId });
  if (!ok) return;
  state.status = data.status;
  state.doc = data.document;
  renderMap();
  renderPath();
  renderPreview();
  renderCurrentStep();
}

/* ---------- map: where you are, nothing clickable into the future ---------- */
function renderMap() {
  const map = $('#gatemap');
  map.innerHTML = '';
  for (const s of state.status.steps) {
    const isCurrent = s.id === state.status.currentStepId;
    const cls = s.complete ? 'gate done' : isCurrent ? 'gate open' : 'gate locked';
    const g = el('div', cls, `<span class="n">${s.order}</span>${s.complete ? 'خلصت' : isCurrent ? 'دلوقتي' : 'مقفولة'}`);
    g.title = s.title;
    map.appendChild(g);
  }
}

function renderPath() {
  const list = $('#stepList');
  list.innerHTML = '';
  list.appendChild(el('div', 'phase-head', 'المسار كامل — مش بتقدر تقفز لقدام، بتقدر تراجع اللي خلص'));
  for (const s of state.status.steps) {
    const isCurrent = s.id === state.status.currentStepId;
    const card = el('div', 'step-item' + (s.complete ? ' done' : isCurrent ? ' current' : ' locked'));
    card.innerHTML = `<div class="num">${s.complete ? '✓' : s.order}</div>
      <div><h3>${s.title}</h3>
      <p>${s.artifact}${s.complete ? ' · كمّلت' : isCurrent ? (s.missing.length ? ` · محتاج: ${s.missing.length} بند` : '') : ' · مقفولة'}</p></div>`;
    if (s.complete) card.onclick = () => openStep(s.id, { readonly: true });
    list.appendChild(card);
  }
}

function renderPreview() {
  const box = $('#preview');
  if (!box) return;
  const d = state.doc;
  if (!d) { box.innerHTML = ''; return; }
  const card = el('div', 'card');
  card.innerHTML = `<div class="row"><b>مسودتك بتكبر</b>
      <span class="muted">${d.stats.answered} بند من ${d.stats.total} · ${d.stats.words} كلمة</span></div>
    <div class="doc" style="max-height:320px;overflow:auto;margin-top:10px;font-size:14px">${d.html}</div>
    <div class="row"><button class="ghost" id="openFull">افتح المستند كامل</button></div>`;
  box.innerHTML = '';
  box.appendChild(card);
  $('#openFull').onclick = () => switchTab('project');
}

function renderCurrentStep() {
  const cur = state.status.steps.find((s) => s.id === state.status.currentStepId);
  const panel = $('#stepPanel');
  if (!cur) { panel.innerHTML = '<div class="notice ok">كل خطوات المسار كمّلت. مشروعك جاهز في «مشروعي».</div>'; return; }
  openStep(cur.id, {});
}

/* ---------- step form ---------- */
function questionInput(q, value, readonly) {
  const wrap = el('div', 'q');
  wrap.appendChild(el('label', 'lbl', q.label + (q.required ? '' : ' <span class="muted">(اختياري)</span>')));
  if (q.hint) wrap.appendChild(el('p', 'why', q.hint));

  if (q.kind === 'choice') {
    const box = el('div');
    for (const opt of q.options || []) {
      const id = 'opt_' + Math.random().toString(36).slice(2, 8);
      box.appendChild(el('label', 'opt', `<input type="radio" name="q_${q.id}" value="${opt.replace(/"/g, '&quot;')}" id="${id}" ${value === opt ? 'checked' : ''} ${readonly ? 'disabled' : ''}> ${opt}`));
    }
    const custom = el('input');
    custom.type = 'text';
    custom.placeholder = 'أو اكتب اختيارك بنفسك…';
    custom.dataset.qid = q.id;
    custom.dataset.kind = 'choice';
    if (readonly) custom.disabled = true;
    if (value && !(q.options || []).includes(value)) custom.value = value;
    box.appendChild(custom);
    wrap.appendChild(box);
  } else if (q.kind === 'lines' || q.kind === 'grid') {
    const count = q.kind === 'grid' ? Number(state.project.answers[q.rowsFrom]) || 65 : q.rows || 3;
    const box = el('div', q.kind === 'grid' ? 'grid' : 'lines');
    for (let i = 0; i < count; i++) {
      const row = el('div', 'row2', `<span>${q.kind === 'grid' ? 'فصل ' + (i + 1) : i + 1}</span>`);
      const inp = el('input');
      inp.type = 'text';
      inp.dataset.qid = q.id;
      inp.dataset.kind = q.kind;
      inp.dataset.index = i;
      inp.value = (Array.isArray(value) && value[i]) || '';
      if (readonly) inp.disabled = true;
      row.appendChild(inp);
      box.appendChild(row);
    }
    wrap.appendChild(box);
  } else if (q.kind === 'number') {
    const inp = el('input');
    inp.type = 'number';
    inp.min = '1';
    inp.max = '500';
    inp.dataset.qid = q.id;
    inp.dataset.kind = 'number';
    inp.value = value || '';
    if (readonly) inp.disabled = true;
    wrap.appendChild(inp);
  } else if (q.kind === 'textarea') {
    const ta = el('textarea');
    ta.dataset.qid = q.id;
    ta.dataset.kind = 'text';
    ta.value = value || '';
    if (readonly) ta.disabled = true;
    wrap.appendChild(ta);
  } else {
    const inp = el('input');
    inp.type = 'text';
    inp.dataset.qid = q.id;
    inp.dataset.kind = 'text';
    inp.value = value || '';
    if (readonly) inp.disabled = true;
    wrap.appendChild(inp);
  }

  const bank = state.ideas.bank[q.id];
  const options = (q.options && q.options.length ? q.options : bank?.options) || [];
  if (!readonly && (options.length || bank?.example)) {
    const box = el('div', 'ideas');
    for (const opt of options) {
      const chip = el('button', 'idea', '→ ' + opt);
      chip.type = 'button';
      chip.onclick = () => showOpens(wrap, q.id, opt);
      box.appendChild(chip);
    }
    wrap.appendChild(box);
    if (bank?.example) wrap.appendChild(el('p', 'why', 'مثال: ' + bank.example));
    wrap.appendChild(el('div'));
  }
  return wrap;
}

function showOpens(wrap, slot, option) {
  const target = wrap.querySelector(`input[data-qid="${slot}"], textarea[data-qid="${slot}"]`);
  const o = state.ideas.openers[slot] || {};
  const panel = wrap.lastElementChild;
  panel.innerHTML = `<div class="notice" style="margin:8px 0">
    <b>الاتجاه ده بيفتح إيه؟</b>
    <p style="margin:6px 0"><b>النتيجة:</b> ${o.consequence || 'قرار في الحكاية'}</p>
    ${o.scenes ? `<p style="margin:6px 0"><b>مشاهد بيخليها ممكنة:</b></p><ul style="margin:0">${o.scenes.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
    <p style="margin:6px 0"><b>مشكلة هتفرضها عليك بعدين:</b> ${o.problem || 'لازم تحدد تكلفتها'}</p>
    <button class="primary" type="button">استخدم الاتجاه ده</button>
  </div>`;
  panel.querySelector('button').onclick = () => {
    if (target) { target.value = option; target.focus(); }
    panel.innerHTML = '<div class="notice ok">الاتجاه اتحط في الخانة. عدّله براحتك، والحفظ بيكتبه في المستند.</div>';
  };
}

function openStep(id, opts = {}) {
  const step = state.strategy.steps.find((s) => s.id === id);
  if (!step) return;
  const readonly = Boolean(opts.readonly);
  const panel = $('#stepPanel');
  panel.innerHTML = '';
  const card = el('div', 'card');
  card.innerHTML = `<div class="row"><h2>${readonly ? 'مراجعة' : 'الخطوة'} ${step.order}: ${step.title}</h2><span class="pill">${step.artifact}</span></div>
    ${step.why ? `<p class="muted">${step.why}</p>` : ''}`;
  if (!readonly) {
    const rollBox = el('div', 'notice');
    rollBox.innerHTML = `<div class="row"><b>واقف؟ دوّر تركيبة</b><button class="ghost" id="rollBtn" type="button">اقترح ٣ تركيبات</button></div><div id="rollOut"></div>`;
    card.appendChild(rollBox);
    rollBox.querySelector('#rollBtn').onclick = async () => {
      const seed = Math.floor(Math.random() * 99999);
      const { ok, data } = await api('/api/ideas/roll?seed=' + seed + '&n=3');
      if (!ok) return;
      const out = rollBox.querySelector('#rollOut');
      out.innerHTML = data.combos.map((c, i) => `<div class="notice" style="margin:8px 0">
        <p style="margin:0 0 6px">${c.logline}</p>
        <p class="muted" style="margin:0 0 6px">سؤال «لو»: ${c.whatIf}</p>
        <button class="ghost" data-i="${i}" type="button">حط الفكرة دي في الخانة الأولى</button></div>`).join('');
      out.querySelectorAll('button[data-i]').forEach((b) => {
        b.onclick = () => {
          const first = card.querySelector('input[data-qid], textarea[data-qid]');
          if (first) { first.value = data.combos[Number(b.dataset.i)].logline; first.focus(); }
        };
      });
    };
  }
  const warns = (state.status.steps.find((x) => x.id === step.id)?.warnings) || [];
  if (warns.length) {
    const box = el('div', 'notice warn');
    box.innerHTML = '<b>تحذير قبل ما تكمّل</b><ul style="margin:6px 0 0">' + warns.map((w) => `<li>${w}</li>`).join('') + '</ul>';
    card.appendChild(box);
  }
  const form = el('div');
  for (const q of step.questions) form.appendChild(questionInput(q, state.project.answers[q.id], readonly));
  card.appendChild(form);

  if (!readonly) {
    const bar = el('div', 'row');
    bar.appendChild(el('span', 'muted', 'الحفظ بيكتب في نفس المستند، ومش بيفتح الخطوة اللي بعدها غير لما الأثر يكتمل.'));
    const btn = el('button', 'primary', 'احفظ وكمّل');
    bar.appendChild(btn);
    card.appendChild(bar);
    const out = el('div');
    card.appendChild(out);
    btn.onclick = async () => {
      const answers = {};
      for (const q of step.questions) {
        if (q.kind === 'lines' || q.kind === 'grid') {
          const arr = [];
          form.querySelectorAll(`[data-qid="${q.id}"]`).forEach((inp) => (arr[Number(inp.dataset.index)] = inp.value));
          answers[q.id] = arr;
        } else if (q.kind === 'choice') {
          const picked = form.querySelector(`input[name="q_${q.id}"]:checked`);
          const custom = form.querySelector(`input[data-qid="${q.id}"][data-kind="choice"]`);
          answers[q.id] = (custom && custom.value.trim()) || (picked ? picked.value : '');
        } else {
          const inp = form.querySelector(`[data-qid="${q.id}"]`);
          answers[q.id] = inp ? inp.value : '';
        }
      }
      btn.disabled = true;
      btn.textContent = 'بيتحفظ…';
      const { ok, data } = await api('/api/step/answer', { stepId: step.id, strategyId: state.strategyId, answers, project: state.project });
      btn.disabled = false;
      btn.textContent = 'احفظ وكمّل';
      if (!ok) { out.innerHTML = `<div class="notice warn">${data.message || 'مش اتحفظ.'}</div>`; return; }
      saveProject(data.project);
      state.status = data.status;
      renderMap(); renderPath();
      await refreshStatus();
      const warnHtml = (data.step.warnings || []).length ? `<div class="notice warn"><b>لاحظ:</b><ul style="margin:6px 0 0">${data.step.warnings.map((w) => `<li>${w}</li>`).join('')}</ul></div>` : '';
      const note = warnHtml + (data.step.complete
        ? `<div class="notice ok">الأثر اتحفظ في المستند، والخطوة اللي بعدها اتفتحت.</div>`
        : `<div class="notice warn">اتحفظ في المستند، بس الأثر لسه ناقص: ${data.step.missing.map((m) => `${m.label} (${m.detail})`).join(' · ')}</div>`);
      $('#stepPanel').insertAdjacentHTML('afterbegin', note);
    };
  }
  panel.appendChild(card);
}

/* ---------- project ---------- */
async function loadProjectView() {
  const view = $('#view-project');
  view.innerHTML = '<div class="card"><p class="muted">بنجمّع المستند…</p></div>';
  const { ok, data } = await api('/api/project/document', { project: state.project, strategyId: state.strategyId });
  if (!ok) { view.innerHTML = '<p class="muted">المستند مش متاح.</p>'; return; }
  state.doc = data;
  view.innerHTML = `
    <div class="card">
      <div class="row"><h2>مشروعي</h2><div class="no-print">
        <button class="ghost" id="dlMd">نزّل ماركداون</button>
        <button class="ghost" id="dlJson">نزّل ملف المشروع</button>
        <button class="ghost" id="printDoc">طباعة / PDF</button>
      </div></div>
      <div class="stats">
        <span class="pill">${data.stats.answered} بند من ${data.stats.total}</span>
        <span class="pill">${data.stats.words} كلمة</span>
        <span class="pill">${data.complete ? 'المسار كامل' : 'لسه في خطوات'}</span>
      </div>
      <p class="muted">كل خطوة بتكتب في نفس المستند ده. مفيش إجابة في صندوق لوحدها.</p>
    </div>
    <div class="doc">${data.html}</div>`;
  const dl = (name, text, type) => {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $('#dlMd').onclick = () => dl('my-novel.md', data.markdown, 'text/markdown;charset=utf-8');
  $('#dlJson').onclick = () => dl('my-novel-project.json', JSON.stringify(state.project, null, 2), 'application/json');
  $('#printDoc').onclick = () => window.print();
}

/* ---------- book / rubric / api ---------- */
async function loadBook() {
  const view = $('#view-book');
  if (view.dataset.loaded) return;
  const { ok, data } = await api('/api/book');
  if (!ok) { view.innerHTML = '<p class="muted">الكتاب مش متاح.</p>'; return; }
  view.innerHTML = `<div class="card"><h2>الكتاب: ${data.title}</h2>
    <p class="muted">${data.parts.length} أجزاء · ${data.totalWords} كلمة · <a href="/book.pdf" target="_blank" style="color:var(--accent)">حمّل الـPDF</a></p>
    <p class="muted">مرجع للقراءة في أي وقت. القراءة مش بوابة، والتقدم بيقيس الأثر اللي بتكتبه مش اللي بتقراه.</p></div>`;
  for (const p of data.parts) {
    const det = el('details', 'book-part');
    det.innerHTML = `<summary>الجزء ${p.part}: ${p.title}</summary><div class="book-body">…</div>`;
    det.addEventListener('toggle', async () => {
      if (!det.open || det.dataset.loaded) return;
      const r = await api('/api/book/' + p.part);
      det.querySelector('.book-body').innerHTML = r.ok ? r.data.html : '<p class="muted">مش متاح.</p>';
      det.dataset.loaded = '1';
    });
    view.appendChild(det);
  }
  const app = el('details', 'book-part');
  app.innerHTML = '<summary>الملاحق: قوالب ومسرد ومصادر</summary><div class="book-body">…</div>';
  app.addEventListener('toggle', async () => {
    if (!app.open || app.dataset.loaded) return;
    const r = await api('/api/book/appendix');
    app.querySelector('.book-body').innerHTML = r.ok ? r.data.html : '';
    app.dataset.loaded = '1';
  });
  view.appendChild(app);
  view.dataset.loaded = '1';
}

async function loadRubric() {
  const view = $('#view-rubric');
  if (view.dataset.loaded) return;
  const { ok, data } = await api('/api/rubric');
  if (!ok) return;
  view.innerHTML = `
    <div class="card"><h2>إيه اللي بيتقاس وإيه اللي لأ</h2>
      <p>البوابة مبنية على وجود الأثر: كل سؤال لازم يتجاوب بحد أدنى من التفصيل قبل ما الخطوة اللي بعدها تفتح. مفيش درجة على الكتابة، ومفيش تقدير حرفي.</p>
      <p class="muted">الروبرك ملف JSON (<code>content/rubric.json</code>) ومدرّس يقدر يعدّله من غير كود.</p></div>
    <div class="card"><h3>إيه اللي مش بيتقاس</h3>
      <ul>${data.notJudged.map((n) => `<li>${n}</li>`).join('')}</ul>
      <p class="muted">${data.limits.join(' ')}</p></div>`;
  view.dataset.loaded = '1';
}

async function loadApi() {
  const view = $('#view-api');
  if (view.dataset.loaded) return;
  const { data } = await api('/api');
  const rows = (data.endpoints || []).map((e) => `<tr><td><code>${e.method} ${e.path}</code></td><td>${e.what}</td></tr>`).join('');
  view.innerHTML = `
    <div class="card"><h2>API مفتوح</h2>
      <p>الاستراتيجيات والخطوات والأسئلة كلها بيانات في الريبو، والـAPI بيقدمها زي ما هي. المشروع ملف JSON بيسافر مع الطلب، فمفيش قاعدة بيانات ولا حساب مدفوع.</p>
      <table><tr><th>المسار</th><th>بيعمل إيه</th></tr>${rows}</table>
      <h3>مثال</h3>
      <pre>curl -s https://${location.host}/api/strategies
curl -s https://${location.host}/api/strategies/save-the-cat

curl -s -X POST https://${location.host}/api/step/answer \\
  -H 'content-type: application/json' \\
  -d '{"strategyId":"three-act","stepId":"inciting","project":{"answers":{}},"answers":{"inciting":"..."}}'</pre>
      <p class="muted"><a href="/api/openapi.json" style="color:var(--accent)">/api/openapi.json</a> · <a href="/docs/API.md" style="color:var(--accent)">/docs/API.md</a></p></div>`;
  view.dataset.loaded = '1';
}

/* ---------- tabs ---------- */
function switchTab(tab) {
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === tab));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== 'view-' + tab));
  if (tab === 'project') loadProjectView();
  if (tab === 'book') loadBook();
  if (tab === 'rubric') loadRubric();
  if (tab === 'api') loadApi();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));

init();

const initialTab = (location.hash || '').replace('#', '');
if (initialTab && document.getElementById('view-' + initialTab)) switchTab(initialTab);
