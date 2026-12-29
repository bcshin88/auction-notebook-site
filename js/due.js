// 챙길 마감과 달력 파일. 화면과 PC 알림이 함께 쓴다.
import { nameOf } from './seoul.js';
const at = i => Date.parse(`${i.saleDate}T${i.saleTime || '10:00'}:00+09:00`);
export const watched = i => i.stage !== '제외' && (!!i.favorite || ['조사 중', '입찰 예정'].includes(i.stage));
// 관심 표시를 했거나 조사 중·입찰 예정인 물건 가운데 며칠 안에 마감하는 것
export const dueSoon = (items, now = Date.now(), days = 3) => items.filter(i => watched(i) && i.saleDate && !i.gone && i.status !== '수의계약가능').map(i => ({ i, name: nameOf(i), left: (at(i) - now) / 864e5 })).filter(x => x.left > 0 && x.left <= days).sort((a, b) => a.left - b.left);

const two = n => String(n).padStart(2, '0');
const utc = t => { const d = new Date(t); return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}00Z`; };
const text = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
// 한 줄이 75바이트를 넘으면 접는다. 한글은 한 글자가 3바이트다.
const fold = l => { let out = '', n = 0; for (const c of l) { const b = c > '\uffff' ? 4 : c > '\u07ff' ? 3 : c > '\u007f' ? 2 : 1; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
// 하루 전과 3시간 전에 울리는 달력 파일(.ics)
export function ics(items, link = i => '') {
  const ev = items.filter(i => i.saleDate).map(i => { const t = at(i), bid = i.source === 'onbid'; return ['BEGIN:VEVENT', `UID:${i.id}-${i.saleDate}@auction-notebook`, `DTSTAMP:${utc(Date.now())}`, `DTSTART:${utc(t - (bid ? 36e5 : 0))}`, `DTEND:${utc(bid ? t : t + 36e5)}`, `SUMMARY:${text(`${bid ? '입찰 마감' : '매각기일'} ${nameOf(i)}`)}`, `DESCRIPTION:${text([i.minPrice && `최저가 ${Number(i.minPrice).toLocaleString('ko-KR')}원`, i.caseNo, link(i)].filter(Boolean).join('\n'))}`, `LOCATION:${text(bid ? '온비드' : i.court || '')}`, ...['-P1D', '-PT3H'].flatMap(a => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(nameOf(i))}`, `TRIGGER;RELATED=END:${a}`, 'END:VALARM']), 'END:VEVENT']; });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//auction-notebook//KO', 'CALSCALE:GREGORIAN', ...ev.flat(), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
