const fs = require('fs');
const L = require('./lines.json');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CAST = [
  ['lin', '林默', '主角，夜班監測員。L 系列＝說出口的話與錄音裡的林默。', '前期克制、疲憊、務實；中期緊繃但努力保持理性；後期自我認知崩解。不要一開始就大喊。磁帶 00 與結局錄音是「另一個林默」在說話：更平靜、像早已接受一切。'],
  ['mono', '林默（內心獨白）', 'M 系列＝內心獨白，與 L 系列同一位演員。', '貼近麥克風、低聲、像自言自語。以自我說服為主（「只是設備老化」「可能是眼睛太乾」）。停頓比音量重要。'],
  ['wanru', '陳婉如', '04 號受試者（1998）。', '乾啞、克制，像在狹小空間低聲說話。不要誇張的鬼哭。最後一句「你後面那個人是誰？」要輕，像真的看見了。'],
  ['zhou', '周明哲', '09 號／前夜班人員（2023）。聲線要與林默相似。', '初期像急著救人的前輩；Z05 開始出現語句自我修正，像不確定自己是誰。最好與林默由聲線接近的演員擔任，或同一人以略低的聲音演出。'],
  ['director', '院長', '零號計畫負責人。', '冷靜、理性、沒有情緒起伏。像在念實驗紀錄。'],
  ['researcher', '研究員', '院長室錄音中的研究員。', '年輕、不安，話說得快，壓低聲音。'],
  ['zero', '第零號人員', '未知存在。', '沒有固定聲音。建議：由林默的演員以極輕的氣聲錄製，或錄林默、周明哲、陳婉如各一版，遊戲中擇一使用。X03、X04 是貼在耳邊說的。'],
  ['pa', '廣播', '院內廣播系統。', '平板、制式的女聲或男聲，像預錄的系統語音。遊戲會自動加上廣播喇叭效果，請錄乾聲。'],
];
const specs = ['每句台詞一個檔案，<b>檔名＝台詞編號</b>（例：<code>W01.wav</code>、<code>M12.mp3</code>）。', '格式：WAV 或 MP3，44.1kHz 或 48kHz，單聲道。', '請錄<b>乾聲</b>：不要加殘響、等化或磁帶效果。磁帶、廣播、牆內、耳邊等距離感由遊戲即時處理。', '頭尾各留約 0.2 秒靜音，音量峰值約 -3 dB，同一角色的音量保持一致。', '沒有錄的句子不影響遊玩：遊戲會改用原本的合成人聲（獨白則只顯示字幕）。', '台詞長度可以自由詮釋，磁帶的時間軸會自動配合錄音長度延伸。'];
let html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>配音腳本｜瞳孔與聲紋：第零號夜班</title>
<meta name="claude:search" content="恐怖遊戲《瞳孔與聲紋：第零號夜班》的配音腳本：依角色列出每句台詞的編號、場景、內容與表演備註，以及錄音規格與檔名規則。">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700&family=Noto+Serif+TC:wght@700;900&display=swap" rel="stylesheet">
<style>
/* VOICE: 錄音室裡交給演員的工作稿；IDEA: 影印的配音台本；PICTURE: 角色索引＋台詞表；COLOUR/TYPE: 白紙黑字，暗綠標記；LAYOUT: 單欄，可列印 */
:root{color-scheme:light dark;--bg:light-dark(#f6f4ee,#0e120f);--ink:light-dark(#1b1c18,#dfe6df);--mut:light-dark(#6b6a60,#8fa093);--ac:light-dark(#1f6b45,#7dffb0);--line:light-dark(#dcd8cc,#263229)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Noto Sans TC",system-ui,sans-serif}
main{max-width:980px;margin:0 auto;padding:clamp(20px,4vw,48px) max(4vw,14px)}
h1{font:900 clamp(28px,4.5vw,44px)/1.1 "Noto Serif TC",serif;margin:0 0 .3em}h2{font:700 24px/1.2 "Noto Serif TC",serif;margin:2em 0 .4em;padding-top:.6em;border-top:2px solid var(--ink)}
.mut{color:var(--mut)}code{background:var(--line);padding:0 .3em;border-radius:3px}
.nav{display:flex;flex-wrap:wrap;gap:.4em;margin:1.2em 0;position:sticky;top:0;background:var(--bg);padding:.5em 0;z-index:2}.nav a{color:var(--ac);text-decoration:none;border:1px solid var(--line);padding:.25em .7em;border-radius:20px;font-size:14px}
ul.spec li{margin:.2em 0}.dir{border-left:3px solid var(--ac);padding:.3em .9em;margin:.4em 0 1em}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:.5em .5em;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:13px;color:var(--mut);font-weight:400}
td.id{font-weight:700;color:var(--ac);white-space:nowrap;font-family:ui-monospace,monospace}td.t{font-size:17px}td.w,td.n{font-size:13px;color:var(--mut)}
@media(max-width:600px){thead{display:none}tr{display:grid;grid-template-columns:3.5em minmax(0,1fr);padding:.5em 0;border-bottom:1px solid var(--line)}td{border:0;padding:.1em .3em}td.id{grid-row:span 3}}
@media print{.nav{display:none}h2{break-before:page}}
</style></head><body><main>
<p class="mut">瞳孔與聲紋：第零號夜班</p><h1>配音腳本</h1>
<p>共 ${L.length} 句，${CAST.length} 個角色。錄好的檔案可在遊戲「設定 → 真人配音 → 匯入錄音檔」直接試聽，或交給開發者放進遊戲。</p>
<ul class="spec">${specs.map(s => `<li>${s}</li>`).join('')}</ul>
<nav class="nav">${CAST.map(([p, n]) => `<a href="#${p}">${n}（${L.filter(l => l.p === p).length}）</a>`).join('')}</nav>`;
let md = `# 《瞳孔與聲紋：第零號夜班》配音腳本\n\n共 ${L.length} 句。\n\n## 錄音規格\n\n${specs.map(s => '- ' + s.replace(/<[^>]+>/g, '')).join('\n')}\n`;
for (const [p, n, role, dir] of CAST) {
  const rows = L.filter(l => l.p === p);
  html += `<h2 id="${p}">${n}　<span class="mut" style="font-size:.6em">${rows.length} 句</span></h2><p>${esc(role)}</p><p class="dir">${esc(dir)}</p><table><thead><tr><th>編號</th><th>台詞</th><th>場景</th><th>備註</th></tr></thead><tbody>${rows.map(l => `<tr><td class="id">${l.id}</td><td class="t">${esc(l.text)}</td><td class="w">${esc(l.where)}</td><td class="n">${esc(l.note || '')}</td></tr>`).join('')}</tbody></table>`;
  md += `\n## ${n}（${rows.length} 句）\n\n${role}\n\n> 表演方向：${dir}\n\n| 編號 | 台詞 | 場景 | 備註 |\n|---|---|---|---|\n${rows.map(l => `| ${l.id} | ${l.text} | ${l.where} | ${l.note || ''} |`).join('\n')}\n`;
}
html += `</main></body></html>`;
fs.writeFileSync(__dirname + '/../script.html', html);
fs.writeFileSync(__dirname + '/../配音腳本.md', md);
console.log('written');
