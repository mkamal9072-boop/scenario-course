import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = 'content/book';
const parts = fs.readdirSync(dir).filter((f) => f.startsWith('part-')).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
const files = [...parts, 'appendix.md'];

const front = `# إزاي تبني سيناريو رواية

**دليل عملي: الفكرة والبنية والمشهد والحوار والمراجعة بمعايير السينما**

فارس كمال — ديسمبر ٢٠٢٦

---

## الدليل ده شغل، مش كلام نظري

كل اللي في الدليل ده معمول عشان تستخدمه على روايتك إنت. مش هتلاقي هنا كلام عن «فن الرواية» بشكل عام؛ هتلاقي أدوات تفتح بيها الفصل، وتشوف المشهد، وتسمع الحوار، وتحكم على المسودة قبل ما حد تاني يحكم عليها.

الفكرة إن الرواية والسيناريو بيتشاركوا نفس الهيكل اللي تحت: حد عايز حاجة، وفيه حاجة بتقف في سكته، وكل مشهد لازم يغيّر حاجة.

## الدليل ماشي إزاي

تمان أجزاء، كل جزء بيفتح بمشكلة واحدة وبيقفل بأداة: الأساس، البنية، المشهد، الحوار، السرد والصوت، الرواية والسيناريو، الملاحظات والمراجعة، الأخطاء والتقييم وخطة تلاتين يوم.

## إزاي تستخدمه من غير ما تتوه

- اقرا جزء، وطبّق تمرينه على فصل واحد من روايتك، وارجع للجزء اللي بعده.
- أي تمرين مكتوب بصيغة «افتح فصل من روايتك»، اعمل عليه نسخة منفصلة.
- القوالب في الملاحق (بطاقة مشهد، ورقة شخصية، خريطة بنية) اطبعها أو انسخها في ملف واحد واملاها بالقلم الأول.

---
`;

const body = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n\n---\n\n');
const md = front + '\n' + body;
fs.writeFileSync(path.join(dir, 'book.md'), md);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function mdToHtml(md) {
  const out = [];
  let inList = false;
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (!inList && line === '---') { out.push('<hr>'); continue; }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h${h[1].length}>${esc(h[2])}</h${h[1].length}>`);
      continue;
    }
    if (line.startsWith('- ')) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${esc(line.slice(2)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`);
      continue;
    }
    if (inList) { out.push('</ul>'); inList = false; }
    if (!line) continue;
    if (line.startsWith('> ')) { out.push(`<blockquote>${esc(line.slice(2))}</blockquote>`); continue; }
    out.push(`<p>${esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`);
  }
  if (inList) out.push('</ul>');
  return out.join('\n');
}

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
@page { size: A4; margin: 20mm 18mm; }
body { font-family: "Noto Sans Arabic", sans-serif; font-size: 11.5pt; line-height: 1.95; color: #111; }
h1 { font-size: 24pt; margin: 0 0 6pt; }
h2 { font-size: 16pt; margin: 20pt 0 8pt; color: #7a4a00; page-break-after: avoid; }
h3 { font-size: 13pt; margin: 14pt 0 6pt; page-break-after: avoid; }
p { margin: 0 0 8pt; text-align: justify; }
ul { margin: 0 0 10pt; padding-inline-start: 18pt; }
li { margin-bottom: 4pt; }
blockquote { margin: 8pt 0; padding: 6pt 10pt; background: #f6f1e6; border-inline-start: 3pt solid #b8860b; }
hr { border: 0; border-top: 1px solid #ddd; margin: 14pt 0; }
</style></head><body>${mdToHtml(md)}</body></html>`;
fs.writeFileSync('/tmp/book.html', html);

execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--user-data-dir=/tmp/cprof-book', '--print-to-pdf=public/book.pdf', '--no-pdf-header-footer', 'file:///tmp/book.html'], { stdio: 'pipe' });
console.log('book.pdf', Math.round(fs.statSync('public/book.pdf').size / 1024), 'KB', '| markdown', md.split(/\s+/).length, 'words');
