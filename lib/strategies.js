// Writing strategies as data: ordered steps, the questions each step asks,
// the artifact it must produce, and the project slot it fills.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.CONTENT_ROOT || process.cwd();
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'strategies.json'), 'utf8'));
const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'plan.json'), 'utf8'));

// the guided path from plan.json, reshaped to the same step contract
const guided = {
  id: 'guided',
  name: 'الخطوة خطوة (المسار الافتراضي)',
  origin: 'مسار الكورس: من الفكرة للمسودة على ٨ مراحل و١٧ خطوة',
  note: 'ده المسار اللي بيجمع كل حاجة: فكرة، شخصيات، عالم، بنية، مشاهد، حوار، صوت، سيناريو، مراجعة، تجميع.',
  bestFor: 'اللي عايز يمشي من الأول للآخر من غير ما يختار مدرسة.',
  steps: plan.phases.flatMap((p) => p.steps.map((s) => ({ ...s, phaseTitle: p.title }))),
};

export const strategies = [guided, ...raw.strategies];

export const strategyById = new Map(strategies.map((s) => [s.id, s]));

export function getStrategy(id) {
  return strategyById.get(id) || strategyById.get('guided');
}

export function strategyList() {
  return strategies.map((s) => ({
    id: s.id,
    name: s.name,
    origin: s.origin,
    note: s.note,
    bestFor: s.bestFor,
    steps: s.steps.length,
    questions: s.steps.reduce((a, st) => a + st.questions.length, 0),
  }));
}

export function pathSteps(strategyId) {
  return getStrategy(strategyId).steps;
}

// ordered slots for the assembled document
export const SLOTS = [
  ['logline', 'الجملة الأساسية'], ['premise', 'الفرضية'], ['question', 'السؤال الدرامي'], ['theme', 'الثيمة / الفكرة المسيطرة'],
  ['heroName', 'البطل'], ['heroWant', 'عايز إيه'], ['heroNeed', 'محتاج إيه'], ['heroWound', 'الجرح / الكذبة'], ['heroFlaw', 'العيب'],
  ['heroPhys', 'البعد الجسدي'], ['heroSocial', 'البعد الاجتماعي'], ['heroArc', 'خط التحول'],
  ['opponent', 'الخصم'], ['fakeAlly', 'الحليف المزيف'], ['pressure', 'الضغط'], ['stakes', 'الثمن'],
  ['cast', 'الشخصيات'], ['relations', 'العلاقات'], ['world', 'عالم الحكاية'], ['place', 'المكان والزمن'], ['rules', 'قواعد العالم'], ['texture', 'تفاصيل حسية'],
  ['setup', 'البداية والوضع'], ['inciting', 'الإشعال'], ['debate', 'التردد'], ['mentor', 'المعلم'], ['act1turn', 'نقطة التحول الأولى'],
  ['bstory', 'قصة الـB'], ['fun', 'الوعود'], ['approach', 'الاقتراب'], ['midpoint', 'المنتصف'],
  ['pinch1', 'الضغطة الأولى'], ['pinch2', 'الضغطة التانية'], ['allislost', 'الخسارة'], ['darknight', 'الليل الأسود'],
  ['crisis', 'الأزمة'], ['reward', 'المكافأة'], ['changedDesire', 'الرغبة المتغيرة'], ['plan', 'الخطة'], ['oppPlan', 'خطة الخصم'],
  ['drive', 'المحرك'], ['rev2', 'الكشف التاني'], ['audRev', 'كشف الجمهور'], ['rev3', 'الكشف التالت'], ['gate', 'البوابة'],
  ['act2turn', 'نقطة التحول التانية'], ['climax', 'الذروة'], ['selfRev', 'كشف الذات'], ['moral', 'القرار الأخلاقي'],
  ['resolution', 'الحل'], ['finalImage', 'آخر صورة'],
  ['beatSheet', 'خريطة المحطات'], ['charChart', 'جداول الشخصيات'], ['chapterMap', 'خريطة الفصول'],
  ['scenes', 'المشاهد'], ['sceneDraft', 'المشهد المكتوب'], ['sceneGoal', 'هدف المشهد'], ['sceneConflict', 'صراع المشهد'], ['sceneDisaster', 'كارثة المشهد'],
  ['sequelReaction', 'رد الفعل'], ['sequelDilemma', 'المعضلة'], ['sequelDecision', 'القرار'],
  ['flashbackReveal', 'الفلاش باك: اللي بيكشفه'], ['flashbackWho', 'مين بيفتكره وليه دلوقتي'], ['flashbackChange', 'اللي بيتغير في فهم القارئ'],
  ['dialogue', 'الحوار'], ['subtext', 'النص التحتي'], ['dlgObjective', 'هدف المتكلم'], ['dlgObstacle', 'عائق الحوار'], ['dlgTactic', 'التكتيك'], ['dlgBeats', 'إيقاع الحوار'],
  ['pov', 'مين بيحكي'], ['tense', 'الزمن'], ['voiceSample', 'فقرة الصوت'], ['screenplay', 'صفحة السيناريو'], ['cut', 'اللي اتشال'],
  ['notes', 'الملاحظات'], ['decision', 'القرار'], ['plan30', 'خطة ٣٠ يوم'], ['danger', 'أخطر خطأين'], ['chapterOne', 'الفصل الأول'],
];

export const SLOT_LABEL = new Map(SLOTS);
