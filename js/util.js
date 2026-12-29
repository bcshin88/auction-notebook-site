export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const won = n => n == null ? '–' : `${Math.round(n).toLocaleString('ko-KR')}원`;
export const eok = n => { if (n == null) return '–'; const neg = n < 0 ? '-' : '', m = Math.round(Math.abs(n) / 1e4); if (!m) return '0'; const e = Math.floor(m / 1e4), r = m % 1e4; return neg + (e ? `${e}억${r ? ` ${r.toLocaleString('ko-KR')}만` : ''}` : `${r.toLocaleString('ko-KR')}만`); };
export const pct = n => n == null ? '–' : `${Math.round(n * 100)}%`;
export const days = (d, today) => d ? Math.round((Date.parse(d) - Date.parse(today)) / 864e5) : null;
export const dday = (d, today) => { const n = days(d, today); return n == null ? '날짜 미정' : n === 0 ? '오늘' : n === 1 ? '내일' : n > 0 ? `${n}일 남음` : '지남'; };
export const dateK = d => { if (!d) return '–'; const [y, m, a] = d.split('-').map(Number); return `${y}.${m}.${a}(${'일월화수목금토'[new Date(Date.UTC(y, m - 1, a)).getUTCDay()]})`; };
export const pyeong = a => a ? `${a}㎡(${(a / 3.3058).toFixed(1)}평)` : '면적 미상';
export const url = u => /^https?:\/\//.test(u || '') ? esc(u) : '#';
export async function api(path, method = 'GET', body) {
  if (window.AUC_STATIC) return (await import('./static.js')).api(path, method, body);
  const r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }).catch(() => { throw new Error('사이트 프로그램이 꺼져 있습니다. 시작.cmd를 다시 실행하세요.'); });
  const j = await r.json(); if (!r.ok) throw new Error(j.error || '요청을 처리하지 못했습니다.'); return j;
}
let tid; export function toast(t, label, fn) { const e = $('#toast'); e.textContent = t; if (fn) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { e.classList.remove('on'); fn(); }; e.append(b); } e.classList.toggle('act', !!fn); e.classList.add('on'); clearTimeout(tid); tid = setTimeout(() => e.classList.remove('on', 'act'), fn ? 12000 : 4200); }
export const GC = { '검토 가능': 'go', '확인 필요': 'care', '아직 비쌈': 'wait', 위험: 'risk', '정보 부족': 'ask' };
const SH = { go: '<circle cx="8" cy="8" r="7"/><path class="k" d="M4.6 8.2l2.3 2.3 4.5-4.8"/>', care: '<path d="M8 .8l7.6 13.8H.4z"/><path class="k" d="M8 5.6v4.2M8 12v.3"/>', risk: '<path d="M4.9.6h6.2l4.3 4.3v6.2l-4.3 4.3H4.9L.6 11.1V4.9z"/><path class="k" d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2"/>', wait: '<circle cx="8" cy="8" r="7"/><path class="k" d="M8 4.2V8l2.6 1.8"/>', ask: '<rect x="1" y="1" width="14" height="14" rx="4"/><path class="k" d="M6 6.2a2 2 0 1 1 2.8 1.9c-.6.3-.8.6-.8 1.2M8 11.6v.3"/>' };
export const mark = g => `<svg class="mk ${GC[g]}" viewBox="0 0 16 16" aria-hidden="true">${SH[GC[g]]}</svg>`;
export const SRC = { court: '법원경매', onbid: '온비드 공매', sample: '예시' };
