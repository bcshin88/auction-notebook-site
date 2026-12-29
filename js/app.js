import { $, $$, esc, won, eok, pct, dday, days, dateK, pyeong, url, api, toast, GC, mark, SRC } from './util.js';
import { GRADES, GRADE_NOTE, gradeNow, LIMITS, TOO_LOW, MANY_FAILS } from './score.js';
import { KINDS, takeoverAt } from './rights.js';
import { loanEstimate, BUYER, LOAN_ASOF, LOAN_SRC, OFFI_SRC } from './loan.js';
import { nameOf, GU, HOUSE, HOUSE_LONG } from './seoul.js';
import { parsePasted } from './parse.js';
import { openMap, plainAddress } from './map.js';
import { cost, bidInput, bidCap, isAuto } from './cost.js';
import { ISSUES, DOCS, STEPS, PSTEPS, RULES, LINKS } from './knowledge.js';
import { openPhotos, closePhotos } from './photos.js';
import { layerOn, layerOff, layerDrop } from './layer.js';
import { dueSoon, watched, ics } from './due.js';
import { pack, unpack } from './edits.js';

const app = $('#app'), dlg = $('#dlg');
const STAGES = ['검토 전', '조사 중', '입찰 예정', '낙찰', '제외'];
const F0 = { q: '', grades: [], gu: '', src: '', max: '', area: '', fail: '', walk: '', sort: 'best', fav: false, past: false, priv: false, kinds: [], cash: false, fresh: false };
let items = [], status = {}, F = load(), me = loadMe(), map = null, mapHost = null, mapNote = '', hot = null, cur = null, poll;
function load() { try { const f = { ...F0, ...JSON.parse(localStorage.getItem('filters2') || '{}') }; f.grades = f.grades.map(gradeNow).filter(g => GRADES.includes(g)); f.kinds = (f.kinds || []).filter(k => HOUSE[k]); return f; } catch { return { ...F0 }; } }
// 대출 계산에 쓰는 내 조건. 이 브라우저에만 저장한다.
function loadMe() { try { return { goal: 'live', buyer: 'none', income: '', debt: '', rate: 4.5, years: 30, cash: '', ...JSON.parse(localStorage.getItem('me') || '{}') }; } catch { return { goal: 'live', buyer: 'none', rate: 4.5, years: 30 }; } }
// 살 집으로 볼지 투자로 볼지. 등급과 상한가가 함께 달라진다.
const living = () => me.goal !== 'invest', withGoal = p => living() ? p : `${p}?goal=invest`, itemApi = (id, ...a) => api(withGoal('/items/' + encodeURIComponent(id)), ...a);
const goalSeg = () => `<div class="seg goal" role="radiogroup" aria-label="무엇으로 볼까요">${[['live', '살 집', '모든 비용을 더해도 시세보다 싸면 됩니다'], ['invest', '투자', '비용을 빼고 시세의 10%를 남깁니다']].map(([k, l, t]) => `<label title="${t}"><input type="radio" name="goal" value="${k}"${(k === 'live') === living() ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
const save = () => localStorage.setItem('filters2', JSON.stringify(F));
const kindTag = i => `<span class="tag k ${i.house}">${HOUSE[i.house]}</span>`;
const badge = i => `${kindTag(i)}<span class="tag ${i.source}">${SRC[i.source] || ''}</span>`;
const isApt = i => i.house === 'apt', sameWord = i => isApt(i) ? '단지' : '건물';
// 온비드에서 입찰이 끝까지 유찰돼 수의계약으로 살 수 있는 물건
// 마감 시각까지 지났는지. 시각을 모르면 그날까지는 살아 있는 것으로 본다.
const clock = () => new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 5);
const isOver = i => !!i.gone || !!i.saleDate && (i.saleDate < status.today || (i.source === 'onbid' && i.saleDate === status.today && !!i.saleTime && i.saleTime <= clock()));
const isPriv = i => !i.gone && i.status === '수의계약가능' && isOver(i);
const left = i => i.gone ? '팔렸거나 취소됨' : isPriv(i) ? '수의계약 가능' : isOver(i) ? '마감됨' : dday(i.saleDate, status.today) + (i.saleDate === status.today && i.saleTime ? ` ${i.saleTime} 마감` : '');
// 더 입찰할 수 없는 물건. 이번 회차만 마감됐고 다음 회차가 남은 물건은 아직 끝난 것이 아니다.
const isEnded = i => i.gone || isOver(i) && !isPriv(i) && !(i.rounds || []).some(r => r.end > i.saleDate && r.end >= status.today);
const caseOf = i => [i.court, i.caseNo, i.itemNo && i.source === 'court' ? `물건 ${i.itemNo}` : ''].filter(Boolean).join(' · ');
// 정보 부족은 무엇이 모자란지까지 함께 적는다.
const gradeText = e => e.grade + (e.lack ? `: ${e.lack}` : ''), grade = e => `<span class="g ${GC[e.grade]}">${mark(e.grade)}${gradeText(e)}</span>`;
const star = i => `<button class="star" data-act="fav" data-id="${esc(i.id)}" aria-pressed="${!!i.favorite}" aria-label="관심 물건 ${esc(nameOf(i))}"><svg viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg></button>`;
// 상한가가 무엇을 가정한 값인지 이름에 함께 적는다.
const capText = (i, e = i.eval, c = capOf(i)) => c.price ? `${c.low && c.low !== c.best ? '많이 떠안을 때 ' : !c.low ? '적게 떠안을 때만 ' : e.broken ? '확약이 맞으면 ' : e.dark === 'reg' ? '남는 권리가 없다면 ' : e.bear != null ? '임차인이 아니라면 ' : ['감정가', '주변 시세'].includes(e.refKind) ? `${e.refKind} 기준 ` : ''}상한가 ${eok(c.low || c.best || c.price)}` : c.state === 'none' ? '남는 입찰가 없음' : '';
const capOf = i => me.buyer === 'multi' && !i.bid?.taxType && i.house !== 'offi' ? capWith(i, bidOf(i)) : i.eval.cap;
// 값은 맞아 보여도, 보증금을 많이 떠안거나 비용을 다 치면 최저가가 이미 상한가를 넘는 물건
const isTight = (i, c = capOf(i)) => (GRADES.indexOf(i.eval.grade) < 2 || ['claim', 'tax'].includes(i.eval.split)) && (c.state === 'none' || c.state === 'ok' && !(c.low >= i.minPrice));
// 값이 맞는 다음 회차. 세금 조건을 바꿨으면 바뀐 상한가로 다시 찾는다.
// 감정가와 주변 시세가 엇갈리는 물건은 낮은 쪽으로도 맞아야 값이 맞는 회차라고 한다.
const okPrice = (e, c) => Math.min(c.price || 0, e.both ? e.both.cap : Infinity);
const waitOf = (i, c = capOf(i)) => i.eval.grade !== '아직 비쌈' || !i.eval.wait || !c.price ? null : c === i.eval.cap ? i.eval.wait : (i.rounds || []).find(r => r.end > i.saleDate && r.price <= okPrice(i.eval, c)) || null;
// 먼저 확인할 일의 짧은 이름. 시세 확인은 어느 물건에나 있어 뒤로 미룬다.
const SHORT = { resident: '전입한 사람', waiver: '확약', claim: '배분요구', tenantShort: '보증금', taxFirst: '먼저 나갈 세금', noDate: '전입일', noReg: '등기부', why: '값이 내린 이유', use: '용도', offi: '전입신고', under1: '침수', price: '시세', violation: '위반 내용', vat: '부가세', special: '특별 조건', struck: '말소된 전입자', redev: '정비사업', occupant: '사는 사람', small: '배분요구', landRight: '대지권', landReg: '토지 등기', fees: '관리비' };
const firstTodo = i => { const l = i.eval.todo, t = l.find(x => x.code !== 'price' && !x.soft) || l.find(x => x.code !== 'price') || l[0]; return t ? `${SHORT[t.code] || '남는 권리'} 확인 먼저${l.length > 1 ? ` (할 일 ${l.length}개)` : ''}` : ''; };
const capWith = (i, b, e = i.eval) => bidCap(b, i.area, { ref: e.ref, refKind: e.refKind, burdens: e.analysis.burdens, taxes: e.taxes, issues: e.issues, minPrice: i.minPrice, hold: e.hold });
// 떠안을 돈이 정해지지 않았으면 적게 떠안을 때와 많이 떠안을 때를 함께 적는다.
const gapText = (e, end = ['쌈', '비쌈', '같음', '비쌈~']) => {
  if (e.gap == null) return '비교할 가격 없음'; const [a, b] = [e.gapMin ?? e.gap, e.gap].map(x => Math.round(x * 100)), k = `${e.refKind}보다 `;
  if (!a && !b) return `${e.refKind}와 ${end[2]}`; if (a < 0 && b > 0) return `${k}${-a}% ${end[3]}${b}% ${end[0]}`;
  const [x, y] = [Math.abs(a), Math.abs(b)].sort((p, q) => p - q); return `${k}${x === y ? x : `${x}~${y}`}% ${a + b > 0 ? end[0] : end[1]}`;
};
// 실제로 드는 돈: 최저가에 떠안을 보증금(많은 쪽)과 체납 관리비를 더한 값. 목록, 지도, 정렬, 가격 거르기가 모두 이 값을 쓴다.
const real = i => i.eval.totalMax || i.minPrice || 0, added = i => Math.max(0, real(i) - (i.minPrice || 0));
const costNote = i => added(i) ? `최저가 ${eok(i.minPrice)} + 떠안을 돈 ${eok(i.eval.total) === eok(i.eval.totalMax) ? '' : '최대 '}${eok(added(i))}` : i.eval.dark ? `최저가(${DARK[i.eval.dark]})` : i.eval.broken ? '최저가(확약이 맞을 때)' : '최저가';
// 떠안을 돈이 정해지지 않았으면 총액도 하나로 적지 않고 범위로 적는다. 목록과 상세가 같은 말을 쓴다.
const span = (a, b) => eok(a) === eok(b) ? eok(b) : `${eok(a)}~${eok(b)}`;
const sumText = i => span(i.eval.total || i.minPrice, real(i));
const partsText = i => { const p = i.minPrice, lo = (i.eval.total || p) - p, hi = added(i); return hi ? `최저가 ${eok(p)} + ${i.eval.fees ? (i.eval.fees >= hi ? '체납 관리비' : '떠안을 보증금과 관리비') : '떠안을 보증금'} ${lo ? span(lo, hi) : `많으면 ${eok(hi)}`}` : ''; };
const DARK = { reg: '등기 확인 전', rent: '보증금은 모름' };
const shaky = i => ['위험', '정보 부족'].includes(i.eval.grade) || isEnded(i);
const priorOf = (i, price) => price ? takeoverAt(i.eval.analysis.burdens, price, i.eval.taxes).hi : 0;
// 은행은 넘겨받는 전세 보증금도 담보에서 뺀다.
const loanOf = (i, price = i.minPrice) => loanEstimate(me, { price, appraisal: i.appraisal, ref: i.eval.ref, issues: i.eval.issues, burdens: i.eval.analysis.burdens, house: i.house, prior: priorOf(i, price) + (i.keptLease || 0) });
// 집을 가진 채 더 사면 취득세가 8%다. 물건마다 직접 고른 세율이 있으면 그것을 쓴다.
const bidOf = i => ({ ...bidInput(i), ...(me.buyer === 'multi' && !i.bid?.taxType && i.house !== 'offi' ? { taxType: '8' } : {}) });
// 그 값에 낙찰받을 때 준비할 현금을 대출 없이, 대출을 받아 둘 다 낸다. 떠안을 보증금은 많은 쪽으로 잡는다. 모자라면 그 돈을 못 내기 때문이다.
function cashOf(i, price = i.minPrice, b = bidOf(i)) {
  if (!price) return null; const L = loanOf(i, price), loan = L?.sure ? L.max : 0, takeover = isAuto(b) ? priorOf(i, price) : b.takeover, at = n => cost({ ...b, price, takeover, loan: n, months: n ? b.months : 0 }, i.area).cash;
  return { none: at(0), loan, least: loan ? at(loan) : at(0) };
}
const near6 = n => `약 ${eok(Math.ceil(n / 1e6) * 1e6)}`;
const cashText = c => c ? `대출 없이 ${near6(c.none)}${c.loan ? `, 대출 ${eok(c.loan)}을 받으면 ${near6(c.least)}` : ''}` : '–';
const canBuy = i => !shaky(i) && i.eval.bear == null && cashOf(i)?.least <= me.cash;
// 사흘 안에 새로 나왔거나 값이 내려간 물건
const lately = d => !!d && days(status.today, d) <= 3, isNew = i => lately(i.seen), isCut = i => lately(i.was?.on), isFresh = i => isNew(i) || isCut(i);

/* ---------- 목록 ---------- */
// 검토할 만한 순: 등급이 먼저고, 같은 등급 안에서는 점수에 자료 확인율을 곱해 견준다.
// 끝난 물건은 맨 뒤로, 보증금을 많이 떠안으면 남지 않는 물건은 같은 등급의 뒤로 보낸다.
const rank = i => (isEnded(i) ? 9000 : 0) + (isTight(i) ? 500 : 0) + [0, 1, 2, 4, 3][GRADES.indexOf(i.eval.grade)] * 1000 - (i.eval.score ?? 0) * (.5 + i.eval.coverage / 200);
function filtered(skipGrade, skipKind) {
  const q = F.q.trim().toLowerCase();
  const list = items.filter(i => (!q || [nameOf(i), i.address, i.roadAddress, i.caseNo, i.court, i.memo].join(' ').toLowerCase().includes(q))
    && (skipGrade || !F.grades.length || F.grades.includes(i.eval.grade)) && (!F.gu || i.gu === F.gu) && (!F.src || i.source === F.src) && (skipKind || !F.kinds.length || F.kinds.includes(i.house))
    && (!F.max || real(i) <= F.max * 1e8) && (!F.area || (([a, b]) => i.area >= a && i.area < b)(F.area.split('-').map(Number)))
    && (!F.fail || (i.failCount || 0) >= F.fail) && (!F.walk || (walkMin(i) ?? 99) <= F.walk) && (!F.fav || i.favorite) && (!F.cash || !me.cash || canBuy(i)) && (!F.fresh || isFresh(i)) && (isPriv(i) ? F.priv || F.past : F.past || !isOver(i)));
  
  const by = { best: (a, b) => rank(a) - rank(b), date: (a, b) => (a.saleDate || '9').localeCompare(b.saleDate || '9'), score: (a, b) => (b.eval.score ?? -1) - (a.eval.score ?? -1), gap: (a, b) => shaky(a) - shaky(b) || (b.eval.gapMin ?? -9) - (a.eval.gapMin ?? -9), low: (a, b) => shaky(a) - shaky(b) || (real(a) || 9e15) - (real(b) || 9e15) }[F.sort];
  return list.sort(by);
}
const thumb = i => i.image ? `<button class="th" data-act="photos" data-id="${esc(i.id)}" aria-label="${esc(nameOf(i))} 사진 크게 보기"><img src="${url(i.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"><span class="k ${i.house}">${HOUSE[i.house]}</span></button>` : `<div class="th"><span class="k ${i.house}">${HOUSE[i.house]}</span></div>`;
// 같은 건물에서 여러 채가 나오면 가장 볼 만한 것 하나만 펼쳐 두고 나머지는 접는다.
const siteOf = i => i.jibun && `${i.gu} ${i.dong} ${i.jibun}`, opened = new Set();
function rows(list) {
  const by = new Map(); for (const i of list) { const k = siteOf(i); if (k) by.set(k, [...(by.get(k) || []), i]); }
  return list.map(i => { const k = siteOf(i), g = by.get(k) || []; if (g.length < 3) return row(i); if (g[0] !== i) return ''; const on = opened.has(k); return row(i) + `<button class="same" data-act="same" data-k="${esc(k)}" aria-expanded="${on}">${on ? '같은 건물 물건 접기' : `같은 건물 ${g.length - 1}건 더 보기 · ${eok(Math.min(...g.slice(1).map(x => real(x) || 9e15)))}부터`}</button>${on ? `<div class="kids">${g.slice(1).map(row).join('')}</div>` : ''}`; }).join('');
}
// 가격 막대: 최저가, 떠안을 돈, 남는 차이를 기준 시세 하나에 견준다. 견줄 수 없어 판단을 미룬 물건에는 그리지 않는다.
const WARN = [['violation', '위반건축물'], ['share', '지분만'], ['redev', '재개발']];
const walkMin = i => i.station && i.err <= 150 && i.geo === 'road' ? Math.max(1, Math.round(i.station.m * 1.3 / 67)) : null;
const stationText = i => { const n = walkMin(i); return n == null ? '' : `${i.station.name} 걸어서 ${n}분쯤`; };
const warnTags = i => [...WARN.filter(([k]) => i.flags?.[k] === 'yes').map(x => x[1]), i.keptLease && '전세 넘겨받음', i.eval.dark === 'reg' && '등기 미확인', i.eval.dark === 'rent' && '보증금 모름', i.eval.guess && '보증금 짐작', i.eval.lived && !i.eval.dark && !i.eval.guess && '사는 사람 있음'].filter(Boolean).map(t => `<span class="tag w">${t}</span>`).join('');
const canGauge = i => i.flags?.share !== 'yes' && !!i.minPrice && !!i.eval.ref && i.eval.gap != null && (i.eval.grade !== '정보 부족' || !!i.eval.split);
// 색의 뜻은 어느 카드에서나 같다. 초록은 내가 낼 돈, 노랑은 시세보다 싼 만큼, 빨강은 비싼 만큼. 막대 안과 시세 자리에 이름을 직접 적는다.
function gauge(i) {
  if (isEnded(i)) return { amt: `<p class="amt"><span>마지막 최저가</span> <b>${eok(i.minPrice)}</b></p>`, bar: '', say: `<p class="say">${i.gone ? '팔렸거나 취소돼 입찰할 수 없어요.' : '입찰이 마감됐어요.'}</p>`, side: '' };
  const e = i.eval, p = i.minPrice;
  if (!canGauge(i)) return { amt: `<p class="amt"><span>${added(i) ? '모두 합쳐' : '최저가'}</span> <b>${added(i) ? sumText(i) : eok(p)}</b>${added(i) ? ` <span>${partsText(i)}</span>` : ''}</p>`, bar: '', say: `<p class="say">${i.flags?.share === 'yes' ? '집의 일부(지분)만 파는 물건이라 시세와 비교하지 않아요.' : i.eval.mixed ? '감정가와 주변 시세가 엇갈려, 비싼지 아직 몰라요.' : i.eval.gap != null && i.eval.todo.some(t => t.code === 'why') ? '값이 이렇게 내린 이유를 몰라 싸다고 말할 수 없어요.' : '비교할 만한 시세가 없어요.'}</p>`, side: '' };
  const ref = e.ref, name = e.refKind === '감정가' ? '감정가' : '시세', most = real(i), least = e.total || p, lo = ref - most, hi = ref - least, more = most - least > 1e6;
  const T = hi <= 0 ? least : most, mx = Math.max(ref, T), at = v => v / mx * 100, take = Math.max(0, T - p), diff = ref - T, split = lo < 0 && hi > 0, same = Math.abs(diff) < ref * .005;
  // 비싼 물건은 시세까지만 초록으로 칠하고 넘는 부분은 모두 빨강으로 칠한다.
  const c = capOf(i), high = e.grade === '아직 비쌈', need = high ? p - (c.best || c.price || 0) : 0, tight = isTight(i, c), W = i.source === 'onbid' ? '배분' : '배당', B = e.broken;
  const seg = [['m', Math.min(p, ref), '최저가'], ['t', Math.min(T, ref) - Math.min(p, ref), '떠안을 보증금'], ['o', T - ref, split ? '비싸질 수 있는 만큼' : '비싼 만큼'], [e.dark || B ? 'd q' : 'd', diff, B ? '확약이 맞으면' : e.split === 'rent' ? '보증금이 없으면' : '싼 만큼']].filter(x => x[1] > mx * .004);
  const won1 = v => `${eok(Math.abs(v))}원`, n = Math.round(Math.abs(hi <= 0 ? e.gap : e.gapMin ?? e.gap) * 100), min = more ? '최소 ' : '', soft = e.dark || e.grade === '확인 필요';
  const than = same ? `${name}와 거의 같은 값이에요.` : `${name}보다 ${min}${won1(diff)} ${diff > 0 ? '낮아요.' : '비싸요.'}`, w = waitOf(i, c), todo = firstTodo(i);
  const say = high ? (w ? `<b>${dateK(w.end)} 회차 ${eok(w.price)}부터 값이 맞아요.</b>${todo ? ` <span class="care">${todo}</span>` : ''}` : `<span class="calm">${than}${diff > 0 && !same ? ` ${living() ? '세금과 비용까지 더하면 나을 게 없어요.' : '세금과 비용, 남길 차익을 빼면 남지 않아요.'}` : ''}</span>`)
    : e.split === 'rent' ? `떠안을 보증금을 아직 몰라요. <b class="down">${eok(e.bear)}원을 넘으면 손해예요.</b>`
    : split ? `보증금을 적게 떠안으면 <b class="up">${won1(hi)} 싸고</b>, 많이 떠안으면 <b class="down">${won1(lo)} 비싸요.</b>`
    : tight ? (c.best >= p && c.best > (c.low || 0) ? `<b class="down">보증금을 많이 떠안으면 남지 않아요.</b> 임차인이 ${W}을 다 받으면 ${eok(c.best)}까지 쓸 수 있어요.` : '<b class="down">비용까지 치면 나을 게 없어요.</b>')
    : B && diff > 0 ? `확약이 맞으면 <b class="up">${won1(diff)} 싸고</b>, 아니면 ${B.blind ? '<b class="down">떠안을 보증금을 몰라요.</b>' : ref > B.total ? `<b>${won1(ref - B.total)}까지 줄어요.</b>` : `<b class="down">많게는 ${won1(ref - B.total)} 비싸요.</b>`}`
    : same ? `${name}와 거의 같아요.` : diff > 0 ? `${name}보다 <b class="up">${min}${won1(diff)} ${soft ? '싸 보여요.' : '싸요.'}</b>${e.dark ? ` ${e.dark === 'reg' ? '등기를 확인하기 전이에요.' : '떠안을 보증금은 아직 몰라요.'}` : ''}` : `${name}보다 <b class="down">${min}${won1(diff)} 비싸요.</b>`;
  const side = high ? (need > 0 && c.price ? `<strong class="pctn need">${eok(need)}</strong><small>${c.best > (c.low || 0) || e.both?.near ? '넘게 ' : ''}더 내려야 해요</small>` : `<strong class="pctn txt">${c.price ? '남는 게 없어요' : '값이 내려도<br>남기 어려워요'}</strong>`) : e.split === 'rent' || tight ? `<strong class="pctn txt">${tight && !(c.best >= p) ? '남지 않아요' : '아직 몰라요'}</strong>` : B && diff > 0 ? '<strong class="pctn txt">확약에 달렸어요</strong>' : split ? '<strong class="pctn txt">아직 몰라요</strong>' : same ? '<strong class="pctn txt">비슷해요</strong>' : `${name === '감정가' ? '<em>감정가보다</em>' : ''}<strong class="pctn ${diff > 0 ? soft || e.grade === '위험' ? '' : 'up' : 'down'}">${n}%</strong><small>${diff > 0 ? soft ? '싸 보여요' : '싸요' : '비싸요'}</small>`;
  return { side, say: `<p class="say">${say}</p>`, amt: `<p class="amt"><span>${added(i) ? '모두 합쳐' : '최저가'}</span> <b>${sumText(i)}</b>${added(i) ? ` <span>${partsText(i)}</span>` : ''}</p>`,
    bar: `<div class="gwrap"><div class="gauge">${seg.map(([k, v, l]) => `<i class="${k}" style="width:${at(v)}%">${at(v) > l.length * 3.4 + 5 ? `<span>${l}</span>` : ''}</i>`).join('')}</div><p class="mkt${at(ref) < 45 ? ' l' : ''}" style="${at(ref) < 45 ? `margin-left:${at(ref)}%` : `margin-right:${100 - at(ref)}%`}">${name === '시세' ? '추정 시세' : name} <b>${eok(ref)}</b></p></div>` };
}
// 막대가 이미 말한 '시세보다 몇 % 쌉니다'는 목록의 이유에서 뺀다.
const whyOf = i => waitOf(i) ? i.eval.reason.replace(/ ?\d\d\.\d\d 마감 회차.*$/, '') : canGauge(i) && i.eval.reason.replace(/^[^.]{2,16}보다 (?:\d+~)?\d+%만? (?:쌉니다|비쌉니다)\. /, '').replace(/보이지 않고 [^.]+ 쌉니다\.$/, '보이지 않습니다.') || i.eval.reason;
function row(i) {
  const e = i.eval, over = isEnded(i), z = gauge(i), tags = warnTags(i), cap = over ? '' : capText(i).replace(/상한가 (.+)$/, '입찰은 $1까지만');
  return `<article class="item${over ? ' over' : ''}" data-id="${esc(i.id)}">${thumb(i)}
  <div><div class="row">${isNew(i) ? '<span class="tag new">새로 나옴</span>' : isCut(i) ? `<span class="tag new">${eok(i.was.price - i.minPrice)} 내림</span>` : ''}</div><h3><a href="#/item/${encodeURIComponent(i.id)}">${esc(nameOf(i))}</a></h3><p class="sub sm">${esc([i.gu, i.dong].filter(Boolean).join(' '))} ${stationText(i) ? `· ${esc(stationText(i))} ` : ''}· ${pyeong(i.area)}${i.under ? ' · <b class="care">지하층</b>' : i.floor ? ` · ${i.floor}층` : ''}${i.failCount ? ` · 유찰 ${i.failCount}회` : ''}${i.source === 'onbid' ? '' : ` · ${SRC[i.source]}`}</p>${tags ? `<p class="row tags">${tags}</p>` : ''}<p class="why">${esc(over ? `끝나기 전 판정은 '${e.grade}'이었습니다.` : whyOf(i))}</p></div>
  <div class="money">${z.amt}${z.bar}<div class="note1">${z.say}<p class="when"><span>${dateK(i.saleDate)} 마감 · <b>${left(i)}</b></span>${cap ? `<span>${cap}</span>` : ''}</p></div><div class="side">${z.side}${over ? '<span class="stamp ask">끝난 물건</span>' : `<span class="stamp ${GC[e.grade]}">${mark(e.grade)}${gradeText(e)}${e.score == null ? '' : ` ${e.score}점`}</span>`}</div></div>${star(i)}</article>`;
}
let listTop = 0;
let mapView = null;   // 물건을 보고 돌아왔을 때 되살릴 지도 자리
const inMap = () => !!$('.mapwin');
const redo = () => { save(); if ($('.cal')) return renderCalendar(); if (inMap()) return drawMap(); draw(); toTop(0); };
// 휴대폰은 화면 전체가, PC는 목록이나 본문 칸이 굴러간다.
const phone = () => matchMedia('(max-width:680px)').matches, scroller = () => phone() ? document.scrollingElement : $('.scroll-main') || $('.results');
const toTop = y => { listTop = y; scroller().scrollTop = y; };
function renderList() {
  const opt = (v, l, c) => `<option value="${v}"${String(c) === String(v) ? ' selected' : ''}>${l}</option>`;
  app.innerHTML = `<div class="list-page"><section class="filters" aria-label="검색 조건"><div class="fgrid">
    <input type="search" id="f-q" placeholder="단지·건물, 주소, 사건번호, 메모" aria-label="검색어" value="${esc(F.q)}"><button class="btn fmore" data-act="more" aria-expanded="false" aria-controls="fsel"></button>${goalSeg()}<button class="btn how" data-act="howto">보는 법</button><div id="fsel" class="fsel">
    <select id="f-gu" aria-label="구">${opt('', '서울 전체', F.gu)}${Object.keys(GU).sort().map(g => opt(g, g, F.gu)).join('')}</select>
    <select id="f-max" aria-label="가격 상한. 떠안을 돈까지 더한 값">${opt('', '가격 전체', F.max)}${[1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20].map(n => opt(n, `떠안을 돈까지 ${eok(n * 1e8)} 이하`, F.max)).join('')}</select>
    <select id="f-area" aria-label="전용면적">${opt('', '면적 전체', F.area)}${[['0-20', '20㎡ 미만'], ['20-30', '20~30㎡'], ['30-40', '30~40㎡'], ['40-60', '40~60㎡'], ['60-85.01', '60~85㎡'], ['85.01-9999', '85㎡ 넘음']].map(([v, l]) => opt(v, l, F.area)).join('')}</select>
    <select id="f-fail" aria-label="유찰 횟수">${opt('', '유찰 전체', F.fail)}${[1, 2, 3].map(n => opt(n, `유찰 ${n}회 이상`, F.fail)).join('')}</select>
    <select id="f-walk" aria-label="가까운 역까지 걷는 시간">${opt('', '역 거리 전체', F.walk)}${[5, 10, 15].map(n => opt(n, `역에서 ${n}분 안`, F.walk)).join('')}</select>
    <select id="f-src" aria-label="출처">${opt('', '경매·공매', F.src)}${opt('court', '법원경매', F.src)}${opt('onbid', '온비드 공매', F.src)}</select>
    <input id="f-cash" inputmode="numeric" aria-label="쓸 수 있는 현금" placeholder="내 현금(원)" value="${me.cash ? Number(me.cash).toLocaleString('ko-KR') : ''}">
    <button class="btn" data-act="reset">조건 초기화</button></div></div>
    <div class="chips" id="kinds" role="group" aria-label="종류"></div><div class="chips" id="chips" role="group" aria-label="등급과 표시 조건"></div></section>
    <section class="results" aria-label="물건 목록"><div class="rhead"><strong id="count" role="status"></strong><button class="btn vtoggle" data-act="view" title="지금 목록에 있는 물건을 새 창의 지도에 보여 줍니다"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.400a2.600 2.600 0 0 1 0 5.200z"/></svg><span>지도<i>에서 보기</i></span></button><select id="f-sort" aria-label="정렬">${opt('best', '검토할 만한 순', F.sort)}${opt('date', '기일 빠른 순', F.sort)}${opt('score', '점수 높은 순', F.sort)}${opt('gap', '시세보다 낮은 순', F.sort)}${opt('low', '드는 돈 적은 순', F.sort)}</select></div><div id="due"></div><div id="rows"></div></section></div>`;
  const y = listTop; draw(); toTop(y);
}
// 종류와 등급 단추. 목록과 지도 창이 함께 쓴다.
const condSet = () => ['gu', 'max', 'area', 'fail', 'walk', 'src'].filter(k => F[k]).length;
function chipsOf() {
  const pool = filtered(true), all = filtered(false, true), has = Object.keys(HOUSE).filter(k => items.some(i => i.house === k)), withF = o => { const was = F; F = { ...F, ...o }; try { return filtered(); } finally { F = was; } }, fresh = withF({ fresh: true, past: false }).length, privs = items.some(isPriv) ? withF({ priv: true }).filter(isPriv).length : 0;
  return { kinds: has.map(k => `<button class="chip" data-act="kind" data-k="${k}" aria-pressed="${F.kinds.includes(k)}" title="${HOUSE_LONG[k]}"><i class="k ${k}"></i>${HOUSE[k]} ${all.filter(i => i.house === k).length}</button>`).join(''),
    chips: GRADES.map(g => `<button class="chip" data-act="grade" data-g="${g}" aria-pressed="${F.grades.includes(g)}" title="${esc(GRADE_NOTE[g])}"><span class="g ${GC[g]}">${mark(g)}</span>${g} ${pool.filter(i => i.eval.grade === g).length}</button>`).join('')
    + (items.some(i => isFresh(i) && !isOver(i)) || F.fresh ? `<button class="chip" data-act="fresh" aria-pressed="${F.fresh}" title="사흘 안에 새로 나왔거나 값이 내려간 물건">새로 나옴·값 내림 ${fresh}</button>` : '') + `<button class="chip" data-act="onlyfav" aria-pressed="${F.fav}">관심 물건만</button>${me.cash ? `<button class="chip" data-act="cash" aria-pressed="${F.cash}">내 현금 ${eok(me.cash)}으로 가능</button>` : ''}<button class="chip" data-act="past" aria-pressed="${F.past}">지난 물건 포함</button>`
    + (items.some(isPriv) ? `<button class="chip" data-act="priv" aria-pressed="${F.priv}" title="끝까지 유찰되어 입찰 없이 계약할 수 있는 물건">수의계약 가능 포함 ${privs}</button>` : '') };
}
function draw() {
  const list = filtered(), set = condSet(), c = chipsOf();
  $('.fmore').textContent = set ? `조건 ${set}개` : '조건';
  const due = dueSoon(items), cut = items.filter(i => watched(i) && isCut(i) && !isOver(i)); $('#due').innerHTML = (cut.length ? `<div class="due"><strong>값이 내린 관심 물건</strong>${cut.slice(0, 5).map(i => `<a href="#/item/${encodeURIComponent(i.id)}">${esc(nameOf(i))} <b>${eok(i.was.price)}에서 ${eok(i.minPrice)}</b></a>`).join('')}</div>` : '') + (due.length ? `<div class="due"><strong>곧 마감하는 관심 물건</strong>${due.slice(0, 5).map(x => `<a href="#/item/${encodeURIComponent(x.i.id)}">${esc(nameOf(x.i))} <b>${x.left < 1 ? `${Math.max(1, Math.floor(x.left * 24))}시간` : `${Math.floor(x.left)}일`} 남음</b></a>`).join('')}</div>` : '');
  $('#kinds').innerHTML = c.kinds; $('#chips').innerHTML = c.chips; $('#count').textContent = `${list.length}건`;
  $('#rows').innerHTML = rows(list) || (items.length ? `<div class="empty"><h2>조건에 맞는 물건이 없습니다</h2><p>조건을 넓히거나 초기화해 보세요.</p><button class="btn" data-act="reset">조건 초기화</button></div>` : `<div class="empty"><h2>아직 물건이 없습니다</h2><p>법원경매 물건을 붙여넣거나, 설정에서 공공데이터포털 인증키를 넣어 온비드 공매 물건을 불러오세요.</p><div class="row"><a class="btn primary" href="#/add">물건 추가</a><a class="btn" href="#/settings">설정 열기</a></div></div>`);
}

/* ---------- 지도 창 ---------- */
// 지도는 새 창(휴대폰은 새 탭)으로 연다. 조건은 저장소를 거쳐 두 창이 함께 바뀐다.
const MAIN = 'auction-main', MAPW = 'auction-map', pageOf = h => location.pathname + location.search + h;
function openMapWindow() {
  if (window.name === MAPW && window.opener && !window.opener.closed) { location.hash = '#/map'; return; }   // 지도 창에서 목록으로 온 경우
 
  window.name = MAIN; const W = Math.round(Math.min(1300, screen.availWidth * .7)), H = Math.round(screen.availHeight * .88);
  const w = window.open(pageOf('#/map'), MAPW, `popup,width=${W},height=${H},left=${(screen.availLeft || 0) + screen.availWidth - W - 20},top=${(screen.availTop || 0) + 30}`);
  if (w) w.focus(); else { toast('브라우저가 새 창을 막아 이 화면에서 엽니다.'); location.hash = '#/map'; }
}
function renderMap() {
  app.innerHTML = `<section class="mapwrap mapwin" aria-label="지도"><div class="maphead"><div class="mapbar" id="mapbar"></div><button class="btn" data-act="mapclose">닫기</button></div><div id="map" tabindex="-1"></div><details class="legendbox"><summary>핀 보는 법</summary><p>위쪽 띠는 종류, 아래쪽 색은 등급입니다. 여러 건이 모인 핀은 가장 먼저 볼 물건의 등급 색과 점수를 보여 줍니다. –는 점수가 없는 물건입니다.</p><div>${Object.keys(HOUSE).map(k => `<span><i class="k ${k}"></i>${HOUSE[k]}</span>`).join('')}</div><div>${GRADES.map(g => `<span class="${GC[g]}">${mark(g)}<b>${g}</b></span>`).join('')}</div></details><p class="mapnote" id="mapnote" hidden></p></section>`;
  mapHost?.destroy(); map = null; const start = mapView; drawMap();
  mapHost = openMap($('#map'), status.naverId, (m, note) => { map = m; mapNote = note; $('.mapwrap').dataset.map = m.kind; drawPins(filtered(), !!start); findPlaces(); }, start);
}
function drawMap() {
  const list = filtered(), c = chipsOf(), bar = $('#mapbar'), x = bar.scrollLeft, set = condSet() + (F.q ? 1 : 0);
  bar.innerHTML = `<strong>${list.length}건</strong>${set ? `<button class="chip" data-act="reset">목록 조건 ${set}개 지우기</button>` : ''}<span class="mb">${c.kinds}</span><span class="mb">${c.chips}</span>`; bar.scrollLeft = x; drawPins(list);
}
// 네이버에서 찾은 위치는 저장하지 않고 이 창이 열려 있는 동안만 기억한다.
const places = new Map(), placeKey = i => `${i.gu}|${plainAddress(i.address)}`;
const place = i => ['exact', 'manual'].includes(i.geo) ? i : places.get(placeKey(i)) || null;
async function findPlaces() {
  const m = map; if (!m?.find) return;
  const todo = new Map(items.filter(i => i.source !== 'sample' && i.address && !place(i) && !places.has(placeKey(i))).map(i => [placeKey(i), i])), q = [...todo]; if (!q.length) return;
  let fails = 0; await Promise.all([1, 2, 3, 4].map(async () => { while (q.length && map === m && fails < 3) { const [k, i] = q.shift(); let p = await m.find(i.address, i.gu); if (p === null && i.roadAddress) p = await m.find(i.roadAddress, i.gu); if (p === undefined) fails++; else places.set(k, p); } }));
  if (map !== m) return; if (fails) mapNote = '네이버 주소 찾기가 응답하지 않아 일부는 대략 위치입니다. Application에서 Geocoding을 골랐는지 확인하세요.'; drawPins(filtered(), true);
}
const rough1 = i => (['gu', 'dong'].includes(i.geo) || i.geo === 'road' && i.err > 150) && !place(i);
const whereText = i => place(i) ? '' : i.geo === 'road' ? `위치는 ${i.err}m쯤 틀릴 수 있어요` : `${i.dong || i.gu} 중심의 대략 위치`;
function drawPins(list, keep) {
  if (!map) return; const pins = [];
  for (const i of [...list].sort((a, b) => rank(a) - rank(b))) {
    const at = place(i) || i, e = i.eval, over = isEnded(i), pt = over ? ' · 끝난 물건' : e.score == null ? '' : ` ${e.score}점`, to = `#/item/${encodeURIComponent(i.id)}`; if (at.lat == null) continue;
    pins.push({ id: i.id, lat: at.lat, lng: at.lng, cls: `${over ? 'ask' : GC[e.grade]}${rough1(i) ? ' rough' : ''}`, house: i.house, label: over ? '끝' : e.score ?? '–', title: `${HOUSE[i.house]} ${nameOf(i)} ${e.grade}${pt}`,
      popup: `${kindTag(i)} <strong>${esc(nameOf(i))}</strong><br><small>${esc([stationText(i), whereText(i)].filter(Boolean).join(' · '))}</small><br>${grade(e)}${pt}<br><b>${eok(real(i) || null)}</b> <small>${costNote(i)}</small><br>${gapText(e)} · ${left(i)}<br><a href="${to}">자세히 보기</a>`,
      line: `<a href="${to}">${mark(e.grade)}<span><strong>${esc(nameOf(i))}</strong><small>${HOUSE[i.house]} · ${e.grade}${pt} · ${eok(real(i) || null)}</small></span></a>` });
  }
  map.setPins(pins, keep);
  const rough = list.filter(rough1).length, none = list.filter(i => !place(i) && i.lat == null).length, nt = $('#mapnote');
  nt.textContent = [mapNote, rough && `점선 ${rough}건은 대략 위치입니다.`, none && `${none}건은 위치를 몰라 지도에 없습니다.`].filter(Boolean).join(' '); nt.hidden = !nt.textContent;
}

/* ---------- 상세 ---------- */
function links(i) {
  const r = [['네이버 지도에서 보기', `https://map.naver.com/p/search/${encodeURIComponent(plainAddress(i.address) || nameOf(i))}`]];
  if (i.source !== 'onbid') r.push(['법원경매정보', LINKS.court]); else r.push(['온비드', LINKS.onbid]);
  if (i.link) r.push(['저장한 링크', i.link]);
  return r.map(([l, u]) => `<a class="btn s" target="_blank" rel="noopener noreferrer" href="${url(u)}">${l}</a>`).join('');
}
function priceBars(i) {
  const e = i.eval, m = e.market, hi = e.totalMax, base = e.refKind === '감정가' ? 0 : 1, own = m.over && m.over.how !== 'near', rows = [['감정가', i.appraisal], [m.level === 'manual' ? '직접 넣은 시세' : m.how === 'near' ? '주변 시세' : '추정 시세', m.est], [own ? `${m.over.basis}(감정가보다 높아 쓰지 않음)` : '', own ? m.over.est : null], [`같은 ${m.scope} 비슷한 면적 환산${m.over?.how === 'near' ? '(감정가보다 높아 쓰지 않음)' : ''}`, m.farEst || (m.nearbyEst !== m.est ? m.nearbyEst : null)], [hi > i.minPrice ? '최저가 + 떠안을 돈(최대)' : '최저가', hi, i.minPrice]].map((r, n) => [r[0], r[1], r[2], n === base && !!e.ref]).filter(r => r[1]);
  const mx = Math.max(...rows.map(r => r[1]));
  return `<div class="pbars">${rows.map(([l, v, b, on]) => `<div class="${on ? 'base' : ''}"><div class="l"><span>${esc(l)}${on ? ' <strong>(기준)</strong>' : ''}</span><b>${eok(v)}</b></div><div class="pb">${b ? `<i class="m" style="width:${b / mx * 100}%"></i>${v > b ? `<i class="t" style="width:${(v - b) / mx * 100}%"></i>` : ''}` : `<i style="width:${v / mx * 100}%"></i>`}</div></div>`).join('')}</div>`;
}
// 감정평가 관점의 단가표
function unitTable(i) {
  const e = i.eval, m = e.market, u = (l, v, n) => v && i.area ? `<tr><td>${l}</td><td class="r">${eok(v)}</td><td class="r">${eok(v / i.area)}</td><td class="r">${eok(v / i.area * 3.3058)}</td><td class="sub">${n}</td></tr>` : '';
  const age = i.appraisalDate ? Math.round(days(status.today, i.appraisalDate) / 30) : null, share = i.landArea && i.area ? i.landArea / i.area : null;
  return `<div class="wrap"><table class="units"><thead><tr><th>기준</th><th class="r">금액</th><th class="r">㎡당</th><th class="r">평당(전용)</th><th>근거</th></tr></thead><tbody>${u('감정가', i.appraisal, esc([i.appraisalOrg, i.appraisalDate && `${i.appraisalDate} 기준`, age >= 1 && `약 ${age}개월 전`].filter(Boolean).join(' · ')))}${u(e.refKind === '감정가' ? '' : e.refKind, m.est, `${esc(m.basis)}${m.n > 1 && m.low && m.high ? `, 범위 ${eok(m.low)}~${eok(m.high)}` : ''}`)}${m.last ? u('가장 최근 거래', m.last.price, `${m.last.date}${m.last.floor ? ` · ${m.last.floor}층` : ''}`) : ''}${u('최저가', i.minPrice, i.appraisal ? `감정가의 ${pct(i.minPrice / i.appraisal)}` : '')}</tbody></table></div>
  <dl class="facts" style="margin:0">${[['대지지분', i.landArea ? `${i.landArea}㎡(${(i.landArea / 3.3058).toFixed(1)}평)` : '정보 없음'], ['전용면적 대비 땅', share ? pct(share) : '–'], ['지은 해', m.built ? `${m.built}년` : '자료에 없음'], ['층', i.under ? '지하' : i.floor ? `${i.floor}층` : '–'], ['온비드 분류', esc(i.type || '–')], ...(i.house === 'house' && i.landArea && i.minPrice ? [['땅 ㎡당 최저가', eok(i.minPrice / i.landArea)]] : [])].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  ${m.est && i.appraisal && Math.abs(m.est / i.appraisal - 1) > .15 ? `<p class="note w">감정가가 ${e.refKind === '감정가' ? '추정 시세' : e.refKind}보다 ${pct(Math.abs(i.appraisal / m.est - 1))} ${i.appraisal > m.est ? '높습니다. 감정가 대비 할인율만 보면 실제보다 싸 보입니다.' : '낮습니다. 감정 뒤 시세가 올랐거나, 층·상태 때문에 낮게 평가됐을 수 있습니다.'}</p>` : ''}`;
}
function rightsRows(i) {
  const a = i.eval.analysis, evs = a.rights.map(r => ({ d: r.date || '9999', o: r.base ? 1 : 2, r })).concat(a.tenants.map(t => ({ d: t.effective || t.moveIn || '9999', o: 0, t }))).sort((x, y) => x.d.localeCompare(y.d) || x.o - y.o);
  return evs.map(({ r, t }) => {
    if (r) { const c = r.base ? 'base' : r.fate === '소멸' ? 'gone' : r.fate === '인수' ? 'take' : r.fate === '확인' ? 'maybe' : ''; return `<div class="rr ${c}"><span class="num">${r.date || '날짜 미상'}</span><span class="x">${esc(r.kind === '기타' ? r.label || '기타' : r.kind)}${r.base ? ' <span class="tag">기준</span>' : ''}</span><span><span class="x">${esc(r.holder || '')}</span><span class="sub sm" style="display:block">${esc([r.why, r.note].filter(Boolean).join(' · '))}</span></span><span class="amt x">${r.amount ? eok(r.amount) : ''}</span><span class="fate">${r.fate === '해당 없음' ? '' : r.fate}</span></div>`; }
    return `<div class="rr tenant ${t.power === false ? '' : t.power && t.assumed ? 'take' : t.power === null ? 'maybe' : ''}"><span class="num">${t.effective || t.moveIn || '날짜 미상'}<span class="sub sm" style="display:block">${t.effective ? '0시 대항력' : ''}</span></span><span>${t.kind === '전입자' ? '전입자' : t.kind === '임차권' ? '임차인(임차권등기)' : '임차인'}</span><span>${esc(t.name || '이름 미상')}${t.resident ? ` <span class="sub sm">실제 전입 ${esc(t.resident)}</span>` : ''}<span class="sub sm" style="display:block">전입 ${t.moveIn || '미상'} ${t.kind === '전입자' ? '' : ` · 확정일자 ${t.fixedDate || '미상'} · ${i.source === 'onbid' ? '배분' : '배당'}요구 ${t.claimDate || (t.claimNone ? '없음' : t.leaseRegistered ? '임차권등기로 갈음' : '미상')}`}</span><span class="sm" style="display:block">${esc([t.summary, ...t.notes].join(' '))}</span></span><span class="amt">${t.deposit != null ? `${t.guess ? '약 ' : ''}${eok(t.deposit)}${t.guess ? '<span class="sm sub" style="display:block">전월세 신고로 짐작</span>' : ''}` : t.kind === '전입자' ? '' : '보증금 미상'}${t.rent ? `<span class="sm sub" style="display:block">월 ${eok(t.rent)}</span>` : ''}</span><span class="fate">${t.power === null ? '확인' : t.power ? (t.assumed ? (t.claim === 'yes' ? '부족분 인수' : '인수 가능') : t.waiver ? '인수 없음' : '확인') : '인수 없음'}</span></div>`;
  }).join('');
}
const cbox = (i, d) => `<label class="doc c"><input type="checkbox" data-doc="${d.key}"${i.docs?.[d.key] ? ' checked' : ''}><span><strong>${esc(d.label)}</strong><p>${esc(d.note)}</p>${d.where ? `<p>${d.url ? `<a target="_blank" rel="noopener noreferrer" href="${url(d.url)}">${esc(d.where)}</a>` : esc(d.where)}</p>` : ''}</span></label>`;
const docsFor = i => DOCS.filter(g => !g.source || g.source === (i.source === 'onbid' ? 'onbid' : 'court')).map(g => ({ ...g, items: g.items.filter(d => (!d.house || d.house === i.house) && (!d.tax || i.source !== 'onbid' || i.propertyKind === '압류재산')).map(d => i.house === 'house' && d.home ? { ...d, ...d.home } : i.source === 'onbid' && i.propertyKind !== '압류재산' && d.direct ? { ...d, note: d.direct } : d) }));
// 첫 화면에서 바로 보는 두 숫자: 입찰은 최대 얼마까지, 입찰할 때 먼저 낼 돈
const capFact = i => { const c = capOf(i), n = c.low || c.best || c.price, why = i.eval.grade === '위험' ? '위험이 확인돼 내지 않습니다' : i.eval.grade === '정보 부족' && !n ? '모르는 것을 확인해야 나옵니다' : '비용을 빼면 남는 값이 없습니다'; return ['입찰은 최대', n ? `${eok(n)}<small>${capText(i).replace(/상한가 .+$/, '').trim() || (n < i.minPrice ? `지금 최저가가 ${eok(i.minPrice - n)} 더 높습니다` : '이보다 높게 쓰면 손해입니다')}</small>` : `–<small>${why}</small>`]; };
const depositFact = i => ['입찰할 때 낼 보증금', i.minPrice ? `약 ${eok(Math.ceil(i.minPrice / 1e5) * 1e4)}<small>${i.source !== 'onbid' || i.propertyKind === '압류재산' ? '최저가의 10%' : '보통 10%, 공고에서 확인하세요'} · 떨어지면 돌려받습니다</small>` : '–'];
const SEC = [['s-now', '결론'], ['s-when', '얼마에·언제'], ['s-mkt', '시세'], ['s-reg', '권리·임차인'], ['s-loan', '대출·비용'], ['s-doc', '서류'], ['s-memo', '메모']];
const DONE = { resident: ['소유자·가족으로 확인', '임차인입니다'], claim: [null, '배분요구 입력'], tenantShort: [null, '보증금 입력'], price: [null, '시세 직접 입력', 'manual'], why: ['이유를 알아냈고 괜찮음'], waiver: ['보증기관에 확인함'], taxFirst: ['세금이 임차인보다 늦음을 확인함'], noDate: ['기준일보다 늦게 전입함', '전입일 입력'], struck: ['말소된 것이 맞음', '임차인 수정'], small: ['배분을 요구한 것을 확인함'], noReg: ['남는 권리가 없음을 확인함', '등기부 입력'], vat: ['금액을 비용에 넣음'], redev: ['구청·조합에 확인함'], under1: ['침수된 적 없음을 확인함'], violation: ['위반 내용을 확인했고 감수함'], occupant: ['누가 사는지 확인함'], special: ['조건을 확인했고 괜찮음'] };
// 어떤 물건이든 입찰 전날 다시 보는 것. 필요 서류의 체크와 같은 기록을 쓴다.
const LAST = [['reg', '등기부를 새로 떼기', '받은 자료 뒤에 새 권리가 올라왔을 수 있습니다.'], ['resident', '전입세대확인서 떼기', '서류에 없는 사람이 살고 있을 수 있습니다. 주민센터를 직접 찾아가야 합니다.'], ['visit', '관리사무소에 체납 관리비 묻기', '전화로도 물을 수 있습니다. 누가 사는지도 함께 묻습니다.'], ['notice', '공고가 바뀌거나 취소되지 않았는지 보기', '입찰하는 날 아침에 한 번 더 봅니다.']];
const lastOf = i => i.house !== 'house' ? LAST : LAST.map(x => x[0] === 'reg' ? ['reg', '토지와 건물 등기부를 새로 떼기', x[2]] : x[0] === 'visit' ? ['visit', '이웃이나 가까운 중개사무소에 묻기', '누가 사는지, 비어 있는지, 집 상태가 어떤지 묻습니다.'] : x);
// 휴대폰에서는 접어 두고 PC에서는 펼쳐 보인다.
const fold = (title, html) => phone() ? `<details class="more"><summary>${title}</summary>${html}</details>` : html;
const lastList = i => `<h3>입찰 전날 꼭 볼 것</h3><div>${lastOf(i).map(([k, l, n]) => `<label class="doc c"><input type="checkbox" data-doc="${k}"${i.docs?.[k] ? ' checked' : ''}><span><strong>${l}</strong><p>${n}</p></span></label>`).join('')}</div>`;
function todoList(i) {
  const e = i.eval, done = Object.keys(i.cleared || {}).filter(k => i.cleared[k]);
  if (!e.todo.length && !done.length) return '<p class="sub">자료에서 더 풀어야 할 의문은 없습니다. 아래 네 가지는 어떤 물건이든 직접 봐야 합니다.</p>';
  return `<ol class="todo">${e.todo.map(t => { const [ok, ed, act] = DONE[t.code] || ['확인함, 문제없음', null]; return `<li><strong>${esc(t.title)}</strong><p>${esc(t.text)}</p><p class="sub sm">${esc(t.how)}</p><div class="row np">${ok && t.code !== 'spec' ? `<button class="btn s" data-act="clear" data-c="${t.code}">${ok}</button>` : ''}${ed ? `<button class="btn s" data-act="${act || 'edit'}">${ed}</button>` : ''}${t.code === 'spec' ? '<button class="btn s" data-act="goissue">이슈 표시하기</button>' : ''}</div></li>`; }).join('')}</ol>${done.length ? `<p class="sm sub np">직접 확인한 일 ${done.length}개 <button class="link" data-act="unclear">되돌리기</button></p>` : ''}`;
}
function issueRows(i) {
  const f = ISSUES.filter(x => x.flag), auto = i.source === 'onbid' && i.detailAt, st = x => i.flags?.[x.key] || '';
  const one = x => { const v = st(x), q = i.found?.[x.key]; return `<div class="issue"><div><strong>${esc(x.label)}</strong>${q ? ' <span class="tag">공고에서 찾음</span>' : ''}<p class="sm sub">${esc(q ? `"${q}"` : x.short)}</p></div><div class="seg" role="radiogroup" aria-label="${esc(x.label)}">${[['', auto ? '공고에 없음' : '미확인'], ['no', '없음'], ['yes', '있음']].map(([k, l]) => `<label><input type="radio" class="${k === 'yes' ? 'y' : ''}" name="fl-${x.key}" data-flag="${x.key}" value="${k}"${v === k ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div><details class="np"><summary>확인 방법</summary><p>${esc(x.what)}</p><p>${esc(x.how)}</p></details></div>`; };
  const yes = f.filter(x => st(x) === 'yes'), rest = f.filter(x => st(x) !== 'yes');
  return `${yes.map(one).join('')}<details class="more" id="issues"${auto ? '' : ' open'}><summary>${auto ? `공고에서 발견되지 않은 이슈 ${rest.length}개 보기·직접 표시` : `매각물건명세서를 보며 표시할 이슈 ${rest.length}개`}</summary>${rest.map(one).join('')}</details>`;
}
const TERMS = [['말소기준권리', '매각 때 지워지는 권리와 남는 권리를 가르는 기준입니다. 이보다 늦은 권리는 대부분 지워집니다.'], ['대항력', '임차인이 새 주인에게도 보증금을 돌려받을 때까지 살겠다고 할 수 있는 힘입니다. 전입한 다음 날 생깁니다.'], ['확정일자', '임차인이 매각대금에서 보증금을 받을 순서를 정하는 날짜입니다.'], ['배당요구', '임차인이 매각대금에서 보증금을 받겠다고 신청하는 일입니다. 마감일까지 해야 합니다.'], ['인수', '산 사람이 떠안는다는 뜻입니다. 낙찰가 말고 돈이 더 듭니다.']];
function renderItem(i) {
  cur = i; const over = isEnded(i), e = i.eval, m = e.market, a = e.analysis, b = bidOf(i), cash = cashOf(i), onbid = i.source === 'onbid', W = t => onbid ? t.replaceAll('배당', '배분') : t;
  const nf = (k, l, ph = '') => `<label class="f">${l}<input id="b-${k}" data-bid="${k}" inputmode="decimal" placeholder="${ph}" value="${esc(['loanRate', 'months', 'taxRate', 'target'].includes(k) ? b[k] ?? '' : b[k] === '' || b[k] == null ? '' : Number(b[k] || 0).toLocaleString('ko-KR'))}"></label>`;
  const mf = (k, l) => `<label class="f">${l}<input data-me="${k}" inputmode="decimal" value="${['rate', 'years'].includes(k) ? esc(me[k] ?? '') : me[k] ? Number(me[k]).toLocaleString('ko-KR') : ''}"></label>`;
  const li = (x, c) => x.length ? `<ul class="pc ${c}">${x.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p class="sub">${c === 'good' ? '아직 뚜렷한 장점이 없습니다.' : '자료에서 걸리는 점을 찾지 못했습니다.'}</p>`;
  app.innerHTML = `<div class="scroll-main"><div class="page">
  <header class="dhead" id="s-now"><p class="np"><a href="#/">물건 목록</a></p><div class="row sp"><div><h1>${esc(nameOf(i))}</h1><p class="sub">${esc(i.address || '')}</p>${stationText(i) ? `<p class="sub"><b>${esc(stationText(i))}</b> (직선 ${i.station.m.toLocaleString('ko-KR')}m, 어림한 위치라 조금 다를 수 있습니다)</p>` : ''}<p class="row" style="margin-top:6px">${badge(i)}${i.propertyKind ? `<span class="tag">${esc(i.propertyKind)}</span>` : ''}<span class="sub sm">${esc(caseOf(i))}</span></p></div>
  <div class="row np">${star(i)}<select id="stage" aria-label="진행 단계" style="width:auto">${STAGES.map(s => `<option${(i.stage || STAGES[0]) === s ? ' selected' : ''}>${s}</option>`).join('')}</select><button class="btn" data-act="edit">정보 수정</button><button class="btn" data-act="print">자료 인쇄·PDF</button></div></div>
  ${i.source === 'sample' ? '<p class="note">화면 확인용 가상 물건입니다. 단지, 금액, 권리, 거래가 모두 실제가 아닙니다.</p>' : ''}</header>
  ${over ? `<p class="endband" role="status"><strong>끝난 물건</strong><span>${i.gone ? '팔렸거나 취소돼 온비드 목록에서 빠졌습니다. 입찰할 수 없습니다.' : `${dateK(i.saleDate)}에 ${onbid ? '입찰이 마감됐습니다' : '매각기일이 지났습니다'}. 결과는 ${onbid ? '온비드' : '법원경매정보'}에서 확인하세요.`} 아래는 끝나기 전 자료입니다.</span></p>` : ''}
  <section class="verdict ${over ? 'ask' : GC[e.grade]}" aria-label="${over ? '끝나기 전 판정' : '평가'}"><div class="big">${e.score == null ? '–' : `${e.score}<small>점</small>`}</div><div>${over ? `<strong>끝나기 전 판정: ${e.grade}</strong>` : `${grade(e)}<p>${esc(e.reason)}</p><p class="np"><button class="link sm" data-act="howto">등급·점수·막대 보는 법</button></p>`}${e.capped ? `<p class="sm">계산 점수 ${e.capped.was}점을 ${e.score}점으로 낮췄습니다. 이유: ${esc(e.capped.why)}</p>` : ''}</div><div class="parts">${e.parts.map(p => `<div><span>${p.key}</span><span class="bar"><i style="width:${(p.got ?? 0) / p.max * 100}%"></i></span><span>${p.got == null ? p.key === '가격' && e.share ? '비교 안 함' : '자료 없음' : `${p.got}/${p.max}`}</span></div>`).join('')}<div><span>자료 확인</span><span class="bar b2"><i style="width:${e.coverage}%"></i></span><span>${e.coverage}%</span></div></div></section>
  ${!over && canGauge(i) ? (z => `<div class="money wide">${z.amt}${z.bar}<div class="note1">${z.say}<p class="sub">${esc(m.basis ? `시세는 ${m.basis}으로 어림했습니다.` : '실거래가 없어 감정가와 견줬습니다.')}</p></div><div class="side">${z.side}</div></div>`)(gauge(i)) : ''}
  <dl class="facts key">${[[over ? '마지막 최저가' : added(i) ? '모두 합쳐 드는 돈' : '최저가', `${over || !added(i) ? eok(i.minPrice || null) : sumText(i)}<small>${!over && added(i) ? partsText(i) : !over && (e.dark || e.broken) ? costNote(i) : [i.appraisal && i.minPrice && `감정가의 ${pct(i.minPrice / i.appraisal)}`, i.failCount && `유찰 ${i.failCount}회`].filter(Boolean).join(' · ')}</small>`], ...(over ? [] : [capFact(i), depositFact(i), ['필요한 현금', cash ? `${near6(cash.none)}<small>대출 없이${cash.loan ? ` · 대출 ${eok(cash.loan)}을 받으면 ${near6(cash.least)}` : ''}${e.dark ? '<br>모르는 보증금은 빠져 있습니다' : e.broken ? '<br>확약이 깨지면 떠안을 보증금은 빠져 있습니다' : i.keptLease ? `<br>전세 ${eok(i.keptLease)}은 나중에 돌려줄 돈입니다` : ''}</small>` : '–']]), [onbid ? '입찰 마감' : '매각기일', `${dateK(i.saleDate)}<small>${esc(i.saleTime || '')} · ${left(i)}</small>`]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  <nav class="jump np" aria-label="이 물건 안에서 이동">${SEC.filter(s => !over || s[0] !== 's-when').map(([k, l]) => `<button data-act="jump" data-to="${k}">${l}</button>`).join('')}</nav>
  ${i.photos?.length ? `<div class="photos">${i.photos.map((p, n) => `<button data-act="photos" data-n="${n}" aria-label="사진 ${n + 1} 크게 보기"><img src="${url(p)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('bad')"></button>`).join('')}</div>` : ''}
  <div class="three"><section><h2>좋은 점</h2>${li(e.pros, 'good')}</section><section><h2>걸리는 점</h2>${li(e.cons, 'bad')}</section>${over ? '' : `<section><h2>확인할 일 ${e.todo.length || ''}</h2>${todoList(i)}${phone() ? fold('입찰 전날 꼭 볼 것 4가지', lastList(i)) : lastList(i)}</section>`}</div>
  <details class="more src"><summary>무엇을 보고 판단했는지 보기</summary><div class="srcs">${e.sources.map(x => `<div class="${x.v === 1 ? 'y' : x.v ? 'h' : 'n'}"><strong>${x.label}</strong><span>${x.v === 1 ? '확인' : x.v ? '일부' : '없음'}</span><p>${esc(x.text)}</p></div>`).join('')}</div><p class="sm sub">온비드 공고, 등기 요약, 현황조사, 국토교통부 실거래가를 자동으로 읽은 결과입니다. 집 내부 상태와 공고 뒤에 바뀐 등기는 알 수 없습니다.</p></details>
  <dl class="facts" style="margin:0">${[['최저가', eok(i.minPrice)], [`기준 시세(${e.refKind || '없음'})`, eok(e.ref)], ['감정가', eok(i.appraisal)], ['전용면적', pyeong(i.area)], ['유찰', i.failCount == null ? '–' : `${i.failCount}회${i.failCount >= 2 && i.appraisal && i.minPrice >= i.appraisal * .97 ? '<small>이번 공고는 감정가부터 다시 시작했습니다</small>' : ''}`], ...(i.keptLease ? [['넘겨받는 전세 보증금', `${eok(i.keptLease)}<small>잔금에서 뺍니다</small>`]] : []), [i.source === 'onbid' ? '배분요구 종기' : '배당요구 종기', dateK(i.claimDeadline)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  <div class="row np">${links(i)}${i.source === 'onbid' ? `<button class="btn s" data-act="copyno" title="온비드 검색창에 붙여넣으세요">물건번호 복사</button>` : ''}${i.saleDate && !isOver(i) ? '<button class="btn s" data-act="ics" title="하루 전과 3시간 전에 알려 줍니다">달력에 넣기</button>' : ''}${i.appraisalUrl ? `<a class="btn s" target="_blank" rel="noopener noreferrer" href="${url(i.appraisalUrl)}">감정평가서 받기</a>` : ''}</div><div id="kin"></div>
  ${i.surroundings || i.usage ? `<section class="near"><h2>위치와 주변</h2><p>${esc(i.surroundings || '')}</p>${i.usage ? `<p class="sub sm">이용 상태: ${esc(i.usage)}</p>` : ''}<p class="sm sub">감정평가서에 적힌 내용입니다. 위치도와 평면도가 있으면 사진 뒤쪽에 있습니다.</p></section>` : ''}
  <section class="sec" id="s-when"${over ? ' hidden' : ''}><h2 id="caph" aria-live="polite"></h2><div class="two"><div style="display:grid;gap:14px;align-content:start"><div style="max-width:240px">${nf('target', '남기고 싶은 차익(기준 시세의 %)')}</div><div class="row np">${goalSeg()}<span class="sm sub">${living() ? '살 집: 모든 비용을 더해도 시세를 넘지 않는 값까지' : '투자: 비용을 빼고 시세의 10%가 남는 값까지'}</span></div><div id="capnote" style="display:grid;gap:10px"></div></div><div class="sum" id="cap"></div></div><div id="sold"></div><div id="rounds"></div></section>
  <section class="sec" id="s-mkt"><div class="row sp"><h2>${e.share ? '지분만 파는 물건이라 시세와 비교하지 않습니다' : e.gap == null ? '비교할 시세가 없습니다' : `${added(i) ? '떠안을 돈까지 더하면' : '지금 최저가는'} ${gapText(e, ['쌉니다', '비쌉니다', '같습니다', '비싸거나 '])}`}</h2><button class="btn s np" data-act="manual">시세 직접 입력</button></div>
  ${e.share ? '<p class="note w">집 한 채가 아니라 공유 지분의 값입니다. 아래 거래는 집 한 채를 통째로 판 값이라 그대로 견주면 싸 보입니다. 지분만으로는 들어가 살거나 은행에서 빌리기도 어렵습니다.</p>' : m.est ? '' : `<p class="note w">${m.far ? `같은 ${sameWord(i)}의 거래가 없습니다. ${e.both ? `주변 비슷한 집의 시세(${eok(m.farEst)})는 감정가보다 훨씬 낮습니다. 높은 쪽인 감정가로 쳐도 비싸서 '아직 비쌈'으로 봤습니다. ` : `최저가가 주변 비슷한 집의 시세(${eok(m.farEst)})보다 두 배 넘게 높아 그 시세를 기준으로 쓰지 않았습니다. `}` : i.house === 'offi' && status.apis?.offi?.need ? '옵텔 실거래가는 활용신청이 승인되면 저절로 비교합니다. ' : i.house === 'house' ? '단독·다가구는 땅과 건물이 집마다 달라 실거래와 자동으로 비교하지 않습니다. ' : `${m.over ? `같은 ${sameWord(i)}의 1년 안 거래가 없습니다. ${m.over.how === 'near' ? `주변 ${(i.trades?.nearby || []).length}건(${sameWord(i)} ${m.homes}곳)` : esc(m.over.basis)}으로 낸 값이 감정가보다 높아 낮은 쪽인 감정가를 씁니다. ` : '비교할 실거래가 없습니다. '}`}${i.appraisal ? '그래서 감정가를 기준으로 계산했습니다. 감정가는 시세보다 높을 수 있으니 주변 매물 가격을 확인해 직접 입력하세요.' : '시세를 직접 입력하면 계산합니다.'}</p>`}
  <div class="two"${e.share ? ' hidden' : ''}><div style="display:grid;gap:14px">${priceBars(i)}<p class="sm sub">${m.est ? `추정 근거: ${esc(m.basis)} · 신뢰도 ${esc(m.confidence)}${m.agree ? '(감정가와도 비슷함)' : ''}.${m.err ? ` 이 방법은 보통 ${m.err[0]}% 틀리고, 열에 둘은 ${m.err[1]}% 넘게 틀립니다.` : ''}` : ''}</p>${m.how === 'same' && m.n === 1 && m.nearbyEst && Math.abs(m.nearbyEst / m.est - 1) > .3 ? `<p class="note w">거래가 1건뿐인데 주변 환산(${eok(m.nearbyEst)})과 크게 다릅니다. 매물 가격을 한 번 더 확인하세요.</p>` : ''}</div><div><div class="chart" id="chart"></div></div></div>${e.share ? '' : fold('㎡당 값과 집 정보', unitTable(i))}${tradeTable(i)}</section>
  <section class="sec" id="s-reg"><div class="row sp"><h2>등기 순서와 임차인</h2><button class="btn s np" data-act="edit">권리·임차인 수정</button></div>
  ${a.rights.length || a.tenants.length ? `<div class="reg">${rightsRows(i)}</div><p class="sm sub">'기준'이 붙은 줄이 말소기준권리입니다. 취소선은 매각으로 지워지는 권리, 붉은 바탕은 낙찰자가 떠안을 수 있는 권리입니다.</p><details class="more"><summary>어려운 말 풀이</summary><dl class="terms">${TERMS.map(([k, v]) => `<div><dt>${W(k)}</dt><dd>${W(v)}</dd></div>`).join('')}</dl></details>` : `<p class="note w">${a.general ? '직접 매각 물건이라 온비드가 등기 요약을 주지 않습니다. 등기부를 떼어 입력하면 순서를 계산합니다.' : '등기부 권리와 임차인 정보가 없습니다. 매각물건명세서와 등기부를 보고 입력하면 떠안을 것이 있는지 계산합니다.'}</p>`}
  ${e.take.hi ? `<p class="note w">최저가에 낙찰받으면 떠안을 보증금은 ${e.take.lo === e.take.hi ? eok(e.take.hi) : e.take.lo ? `${eok(e.take.lo)}에서 ${eok(e.take.hi)} 사이` : `없을 수도, 많으면 ${eok(e.take.hi)}`}입니다.${i.askedTotal ? ` 세금 등 다른 채권자가 청구한 ${eok(i.askedTotal)}이 먼저 배분될수록 커집니다.` : ''}</p>` : ''}${e.bear != null ? `<p class="note w">먼저 전입한 사람이 임차인이라면, ${e.bear ? `보증금이 ${eok(e.bear)} 이하일 때만 ${e.refKind}를 넘지 않습니다.` : `보증금이 얼마든 ${e.refKind}를 넘습니다.`}</p>` : ''}
  ${i.survey ? `<details class="more"${phone() ? '' : ' open'}><summary>현황조사 결과${i.surveyDate ? `(${i.surveyDate})` : ''}</summary><p class="pre">${esc(i.survey)}</p></details>` : ''}${i.caution ? `<details class="more"><summary>공고 유의사항 전문</summary><p class="pre">${esc(i.caution)}</p></details>` : ''}${i.extra ? `<details class="more"><summary>기관이 적은 물건 설명</summary><p class="pre">${esc(i.extra)}</p></details>` : ''}
  <h3>권리 이슈</h3><div>${issueRows(i)}</div></section>
  <section class="sec" id="s-loan"><h2 id="loanh"></h2><div class="two"><div class="form" style="grid-template-columns:repeat(2,minmax(0,1fr))"><label class="f">내 상황<select data-me="buyer">${BUYER.map(([k, l]) => `<option value="${k}"${me.buyer === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>${mf('income', '연소득(원)')}${mf('debt', '기존 대출 한 해 상환액(원)')}${mf('rate', '예상 금리(%)')}${mf('years', '상환 기간(년)')}${mf('cash', '쓸 수 있는 현금(원)')}</div><div class="sum" id="loan" aria-live="polite"></div></div><div id="loanwarn"></div>
  <h3 id="costs">총 취득 비용</h3><div class="two"><details class="more" id="bidbox"${phone() ? '' : ' open'}><summary>비용 조건 바꾸기</summary><div class="form" id="bid" style="grid-template-columns:repeat(2,minmax(0,1fr))">${nf('price', '낙찰 예상가(원)')}<label class="f">취득세<select data-bid="taxType" id="b-taxType">${[['base', '주택 기본 1~3%'], ['offi', '오피스텔 4.6%'], ['8', '중과 8%'], ['12', '중과 12%'], ['custom', '직접 입력(부가세 포함)']].map(([v, l]) => `<option value="${v}"${String(b.taxType) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>${nf('taxRate', '직접 입력 세율(%)')}${nf('takeover', '떠안을 보증금', '비우면 자동 계산')}${nf('legal', '법무사·등기')}${nf('evict', '명도 비용')}${nf('repair', '수리비')}${nf('fees', '체납 관리비')}${nf('etc', '기타')}${nf('loan', '대출금')}${nf('loanRate', '대출 이율(%)')}${nf('months', '이자 계산 개월')}</div></details><div class="sum" id="sum" aria-live="polite"></div></div></section>
  <section class="sec" id="s-doc"><h2>필요 서류</h2>${docsFor(i).map((g, n) => `<details class="more"${n < 3 && !phone() ? ' open' : ''}><summary>${esc(g.phase)} (${g.items.filter(d => i.docs?.[d.key]).length}/${g.items.length})</summary><div class="cols">${g.items.map(d => cbox(i, d)).join('')}</div></details>`).join('')}</section>
  <section class="sec" id="s-memo"><h2>메모</h2><textarea id="memo" aria-label="메모" placeholder="현장 확인, 관리사무소 통화, 중개사 의견 등">${esc(i.memo || '')}</textarea></section>
  ${status.static ? '<p class="sm sub">메모, 관심 표시, 고친 내용은 지금 쓰는 기기에만 저장됩니다.</p>' : '<div class="np"><button class="btn danger" data-act="del">이 물건 삭제</button></div>'}</div></div>`;
  drawChart(i); sums(); loanView(); kin(i); if (!over) sold(i); $('#chart') && new ResizeObserver(() => drawChart(cur)).observe($('#chart'));
}
// 같은 건물에서 함께 나온 다른 물건
async function kin(i) {
  if (!siteOf(i)) return; if (!items.length) items = await api(withGoal('/items')).catch(() => []); const el = $('#kin'); if (cur?.id !== i.id || !el) return;
  const l = items.filter(x => x.id !== i.id && siteOf(x) === siteOf(i) && !isOver(x)).sort((a, b) => rank(a) - rank(b)); if (!l.length) return;
  el.innerHTML = `<details class="more"><summary>같은 건물에서 나온 다른 물건 ${l.length}건</summary><ul class="kin">${l.slice(0, 30).map(x => `<li><a href="#/item/${encodeURIComponent(x.id)}">${esc(nameOf(x))}</a> ${grade(x.eval)}${x.eval.score == null ? '' : ` ${x.eval.score}점`} · ${pyeong(x.area)} · ${eok(real(x) || null)}</li>`).join('')}</ul></details>`;
}
// 실제 낙찰가와 견준다. 상한가는 넘기면 안 되는 값이고, 보통 얼마에 팔리는지는 따로 있다.
let won90 = null;
async function sold(i) {
  won90 ??= api('/results').catch(() => null); const R = await won90, m = R?.market?.find(x => x.house === i.house), el = $('#sold'); if (!R) won90 = null; if (cur?.id !== i.id || !el || !m?.over || m.n < 20 || !i.minPrice) return;
  const p = i.minPrice, k = x => Math.round(x * p / 1e5) * 1e5, c = capOf(i), top = c.low || c.best || 0, [a, b, z] = m.over, up = x => `${Math.round((x - 1) * 100)}%`, own = i.eval.take.hi > 0;
  const lim = c.low && c.low < (c.best || 0) ? '많이 떠안을 때 ' : '';
  const say = i.eval.grade === '위험' || i.eval.share ? '위험이 확인된 물건이라 얼마에 쓸지 셈하지 않습니다.' : !top ? '상한가를 낼 수 없는 물건이라, 팔리는 값에 맞춰 쓰면 안 됩니다.' : top < p ? `지금 회차는 최저가가 상한가(${lim}${eok(top)})보다 높습니다.` : k(a) > top ? `보통 팔리는 값이 상한가(${lim}${eok(top)})를 넘습니다. 상한가까지만 쓰고, 떨어지면 다음 물건을 보는 편이 낫습니다.` : `상한가는 ${lim}${eok(top)}이지만, 비슷한 집은 보통 ${eok(k(a))}~${eok(Math.min(k(z), top))}에서 팔렸습니다. 처음부터 상한가를 쓸 까닭은 없습니다.`;
  el.innerHTML = `<h3>비슷한 집은 실제로 얼마에 팔렸나</h3><p><strong>${say}</strong></p><dl class="facts sold"><div><dt>그 회차 최저가보다</dt><dd>보통 ${up(b)} 높게<small>가운데 절반은 ${up(a)}~${up(z)} · 이 집이면 ${span(k(a), k(z))}</small></dd></div><div><dt>감정가에 견주면</dt><dd>보통 ${pct(m.ratio)}<small>가운데 절반은 ${pct(m.ratios[0])}~${pct(m.ratios[2])}${i.appraisal ? ` · 이 집 최저가는 ${pct(p / i.appraisal)}` : ''}</small></dd></div>${m.solo == null ? '' : `<div><dt>혼자 입찰해 산 경우</dt><dd>${pct(m.solo)}<small>경쟁이 없으면 최저가에 가깝게도 팔립니다</small></dd></div>`}</dl><p class="sm sub">최근 90일 서울 공매에서 팔린 ${esc(HOUSE_LONG[i.house] || '')} ${m.n}건입니다. 권리에 문제가 있어 싸게 팔린 집도 섞여 있습니다.${own ? ' 이 집은 떠안을 보증금이 낙찰가 말고 더 듭니다.' : ''}</p>`;
}
function loanView() {
  const p = bidVals().price || cur.minPrice, L = loanOf(cur, p), w = [];
  if (!L) { $('#loanh').textContent = '대출은 가격을 알아야 계산합니다'; $('#loan').innerHTML = ''; return; }
  $('#loanh').textContent = L.sure ? `대출은 많아야 ${eok(L.max)} 정도입니다` : '대출 없이 살 돈을 준비하세요';
  $('#loan').innerHTML = L.rows.map(([k, v, n]) => `<div${k === L.bind ? ' class="bind"' : ''}><span>${k}<small>${n}</small></span><b class="num">${eok(Math.floor(v / 1e6) * 1e6)}</b></div>`).join('') + `<div class="tot"><span>${L.sure ? '어림 한도' : '받아 주는 은행이 있더라도'}</span><span class="num">${eok(L.max)}</span></div>${L.sure ? `<div><span>소액임차 보증금을 빼는 은행이면</span><b class="num">${eok(Math.floor(L.min / 1e6) * 1e6)}</b></div><div><span>한도까지 빌릴 때 매달</span><b class="num">약 ${eok(Math.round(L.month / 1e4) * 1e4)}</b></div><button class="btn s np" data-act="useloan" data-v="${L.max}">비용 계산에 넣기</button>` : ''}`;
  if (!me.income) w.push('연소득을 넣으면 소득 기준 한도까지 계산합니다.');
  $('#loanwarn').innerHTML = `${L.warn.length ? `<ul class="t note w" style="padding-left:34px">${L.warn.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<p class="sm sub" style="margin-top:8px">${w.join(' ')} ${cur.house === 'offi' ? `오피스텔 비율은 <a target="_blank" rel="noopener noreferrer" href="${OFFI_SRC}">금융위원회 문답</a>을 따랐고, 은행마다 크게 다릅니다.` : `서울 규제지역의 ${LOAN_ASOF} <a target="_blank" rel="noopener noreferrer" href="${LOAN_SRC}">공개 자료</a>로 어림한 금액입니다.`} 은행마다 담보로 보는 값이 다르니 입찰 전에 두 곳 이상 물어보세요. 대출을 받으면 전입 의무가 생길 수 있습니다.${cur.house === 'apt' && cur.source === 'onbid' ? (cur.propertyKind === '압류재산' ? ' 세금 체납으로 나온 공매는 토지거래허가 예외입니다.' : ' 토지거래허가가 필요한지 공고 기관에 확인하세요.') : ''}</p>`;
}
function tradeTable(i) {
  const t = { same: [], bldg: [], nearby: [], ...i.trades }, r = (x, s) => `<tr><td class="num">${x.date}</td><td>${s}</td><td>${esc(x.apt)}<span class="sub sm" style="display:block">${esc(x.jibun || '')}${x.built ? ` · ${x.built}년` : ''}</span></td><td class="r">${x.area.toFixed(1)}㎡</td><td class="r">${floorK(x.floor)}</td><td class="r">${eok(x.price)}</td><td class="r">${eok(x.price / x.area)}</td></tr>`;
  if (!t.same.length && !t.bldg.length && !t.nearby.length) return '';
  const [S, B, N] = [t.same, t.bldg, t.nearby].map(l => [...l].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20));
  return `<details class="more np"><summary>거래 내역 표로 보기</summary><div class="wrap"><table class="deals"><thead><tr><th>계약일</th><th>구분</th><th>이름</th><th class="r">전용</th><th class="r">층</th><th class="r">거래가</th><th class="r">㎡당</th></tr></thead><tbody>${S.map(x => r(x, `같은 ${sameWord(i)}`)).join('')}${B.map(x => r(x, `같은 ${sameWord(i)}, 다른 면적`)).join('')}${N.map(x => r(x, '주변')).join('')}</tbody></table></div><p class="sm sub">같은 ${sameWord(i)}은 최근 3년, 주변은 최근 1년입니다. 취소 거래와 직거래는 뺐습니다. 구분별 최근 20건까지 표시합니다.</p></details>`;
}
const floorK = n => n == null ? '–' : n < 0 ? '지하' : `${n}층`;
function drawChart(i) {
  const el = $('#chart'); if (!el || !i) return; const t = i.trades || {}, long = i.eval.market.how === 'old' || i.eval.market.over?.how === 'old', mon = long ? 36 : 12, from = new Date(Date.parse(status.today) - mon * 30.5 * 864e5).toISOString().slice(0, 10), N = (t.nearby || []).filter(x => x.date >= from), S = (t.same || []).filter(x => x.date >= from), all = [...N.map(x => ({ ...x, s: 0 })), ...S.map(x => ({ ...x, s: 1 }))];
  if (!all.length) { el.innerHTML = '<p class="note">표시할 실거래가 없습니다.</p>'; return; }
  const w = el.clientWidth || 520, h = 270, l = 58, r = 14, tp = 14, bt = 30, T = d => Date.parse(d), x1 = T(status.today), x0 = x1 - mon * 30.5 * 864e5, tot = i.eval.totalMax, ys = all.map(p => p.price).concat(tot || []), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * .1 || 1e7;
  const raw = (hi - lo + 2 * pad) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(k => k * mag).find(s => s >= raw), y0 = Math.floor((lo - pad) / step) * step, y1 = Math.ceil((hi + pad) / step) * step;
  const X = d => l + (T(d) - x0) / (x1 - x0) * (w - l - r), Y = v => tp + (y1 - v) / (y1 - y0) * (h - tp - bt);
  const ticks = []; for (let v = y0; v <= y1 + 1; v += step) ticks.push(v);
  const months = []; for (let k = 0; k < mon; k += (w < 420 ? 4 : 3) * mon / 12) { const d = new Date(x1); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); months.push(d.toISOString().slice(0, 10)); }
  el.innerHTML = `<div class="legend"><span><i style="background:#0b57d0"></i>같은 ${sameWord(i)} ${S.length}건</span><span><i style="background:#9aa3af"></i>같은 ${esc(i.eval.market.scope)} 비슷한 면적 ${N.length}건</span></div><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="최근 ${mon}개월 실거래가와 최저가 비교. 자세한 값은 아래 표에 있습니다.">
  ${ticks.map(v => `<line x1="${l}" x2="${w - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e4e7eb"/><text x="${l - 7}" y="${Y(v) + 4}" text-anchor="end">${(v / 1e8).toFixed(step < 1e7 ? 2 : step < 1e8 ? 1 : 0)}억</text>`).join('')}
  ${months.filter(d => T(d) > x0).map(d => `<text x="${X(d)}" y="${h - 8}" text-anchor="middle">${d.slice(2, 7).replace('-', '.')}</text>`).join('')}
  ${all.map((p, k) => `<circle data-k="${k}" cx="${X(p.date)}" cy="${Y(p.price)}" r="${p.s ? 6 : 4.5}" fill="${p.s ? '#0b57d0' : '#9aa3af'}" stroke="#fff" stroke-width="2"/>`).join('')}
  ${tot ? `<line x1="${l}" x2="${w - r}" y1="${Y(tot)}" y2="${Y(tot)}" stroke="#14171c" stroke-width="2" stroke-dasharray="6 4"/><text x="${w - r}" y="${Y(tot) + (Y(tot) > h - bt - 22 ? -8 : 17)}" text-anchor="end" style="fill:#14171c;font-weight:700">${tot > i.minPrice ? '최저가+부담금' : '최저가'} ${eok(tot)}</text>` : ''}</svg><div class="tip" hidden></div>`;
  const tip = $('.tip', el), svg = $('svg', el);
  svg.onpointermove = ev => { const b = svg.getBoundingClientRect(), mx = ev.clientX - b.left, my = ev.clientY - b.top; let best = null, bd = 22; all.forEach(p => { const d = Math.hypot(X(p.date) - mx, Y(p.price) - my); if (d < bd) { bd = d; best = p; } }); if (!best) { tip.hidden = true; return; } tip.hidden = false; tip.innerHTML = `<strong>${eok(best.price)}</strong><br>${esc(best.apt)} ${best.area.toFixed(1)}㎡ ${floorK(best.floor)}<br>${best.date}`; const tx = X(best.date); tip.style.left = Math.max(0, Math.min(tx + 12, w - tip.offsetWidth)) + 'px'; tip.style.top = svg.offsetTop + Math.max(0, Y(best.price) - tip.offsetHeight - 10) + 'px'; };
  svg.onpointerleave = () => { tip.hidden = true; };
}
const bidVals = () => Object.fromEntries($$('[data-bid]').map(e => [e.dataset.bid, e.dataset.bid === 'taxType' ? e.value : e.dataset.bid === 'takeover' && !e.value.trim() ? '' : Number(String(e.value).replace(/[^\d.]/g, '')) || 0]));
function sums() {
  const b = { ...bidVals(), kept: cur.keptLease || 0 }, e = cur.eval, auto = isAuto(b), dark = auto && e.dark, t = takeoverAt(e.analysis.burdens, b.price, e.taxes), c = cost({ ...b, takeover: auto ? t.hi : b.takeover }, cur.area), lost = auto && e.broken ? takeoverAt(e.broken.burdens, b.price, e.taxes).hi : 0; capView(b); $('#b-taxRate').closest('label').hidden = b.taxType !== 'custom';
  const L = [['낙찰 예상가', b.price], [`취득세 ${c.rate}%${c.edu ? ` + 지방교육세 ${+c.edu.toFixed(3)}%` : ''}${c.rural ? ` + 농특세 ${c.rural}%` : ''}`, c.tax], [dark && t.hi ? '떠안을 보증금(아는 것만)' : auto && t.hi !== t.lo ? '떠안을 보증금(최대)' : '떠안을 보증금', dark && !t.hi ? '모름' : c.takeover], ...(lost ? [['확약이 깨지면 더 떠안을 돈(최대)', lost]] : []), ['명도·수리·등기 등', c.extra], ['대출 이자', c.interest]];
  $('#sum').innerHTML = L.map(([k, v]) => `<div><span>${k}</span><b class="num">${typeof v === 'string' ? v : won(v)}</b></div>`).join('') + `<div class="tot"><span>총 비용${dark ? '(모르는 보증금 빼고)' : ''}</span><span class="num">${eok(c.total)}</span></div>${auto && t.hi !== t.lo ? `<div><span>보증금을 가장 적게 떠안으면</span><b>${eok(c.total - t.hi + t.lo)}</b></div>` : ''}${c.kept ? `<div><span>넘겨받는 전세 보증금(잔금에서 뺌)</span><b class="num">−${won(c.kept)}</b></div>` : ''}<div><span>${b.loan ? '대출을 뺀 필요 현금' : '필요한 현금(대출 없이)'}</span><b>${eok(c.cash)}</b></div>${e.ref ? `<div><span>${e.refKind}와의 차이${dark ? '(모르는 보증금 빼고)' : ''}</span><b>${eok(e.ref - c.total)}</b></div>` : ''}<p class="sm sub">취득세율은 집을 몇 채 가졌는지에 따라 달라집니다.${c.takeover ? ' 떠안는 보증금도 취득가격에 넣어 계산했습니다.' : ''} 구청에서 확인하세요.${cur.vat ? ' <strong class="care">부가가치세를 따로 내는 물건입니다. 금액을 물어 기타 칸에 넣으세요.</strong>' : ''}</p>`;
}
// 최저가가 상한가보다 높을 때 무엇을 해야 하는지. 남은 회차가 상한가까지 내려오는 물건에만 기다리라고 한다.
function waitText(c, e) {
  if (c.low && c.best > c.low && c.best >= cur.minPrice) return `${e.analysis.burdens.some(b => b.mode === 'maybe') ? '임차인이 배분(배당)을 요구했는지' : '임차인보다 먼저 나갈 세금이 얼마인지'} 확인하기 전에는 입찰하지 마세요.`.replace('배분(배당)', cur.source === 'onbid' ? '배분' : '배당');
  const todo = e.todo.length, md = d => d.slice(5).replace('-', '.'), next = (cur.rounds || []).filter(r => r.end > (cur.saleDate || status.today) && r.price < cur.minPrice), ok = next.find(r => r.price <= okPrice(e, c)), last = next.at(-1);
  return ok ? `${md(ok.end)} 마감 회차(${eok(ok.price)})까지 유찰되면 들어옵니다.${todo ? ` 그 전에 확인할 일이 ${todo}개 있습니다.` : ''}` : e.both?.near ? '주변 시세는 감정가보다 훨씬 낮아, 상한가까지 내려와도 비쌀 수 있습니다. 매물 가격을 먼저 확인하세요.' : last ? `마지막 회차(${md(last.end)}, ${eok(last.price)})도 상한가보다 높아 이번 일정에서는 입찰하지 않는 편이 낫습니다.` : '다음 회차가 자료에 없습니다. 유찰되면 새 공고가 나오는지 담당자에게 물어보세요.';
}
function capView(b) {
  const e = cur.eval, m = e.market, tax = e.taxes, c = capWith(cur, b), N = [];
  const span = c.low && c.best && c.low !== c.best;
  $('#caph').textContent = c.price ? `${span ? `보증금을 많이 떠안으면 ${eok(c.low)}, 적게 떠안으면 ${eok(c.best)}` : !c.low ? `보증금을 적게 떠안을 때만 ${eok(c.best)}` : `${e.broken ? '확약이 맞으면 ' : e.dark === 'reg' ? '남는 권리가 없다면 ' : e.bear != null ? '임차인이 아니라면 ' : e.refKind === '감정가' ? '감정가가 시세와 같다면 ' : ''}${eok(c.price)}`}까지 쓸 수 있습니다` : c.state === 'none' ? '남는 입찰가가 없습니다' : '입찰 상한가를 낼 수 없습니다';
  if (!c.price) N.push(`<p class="note w">${esc(c.why)}</p>`);
  else {
    if (span) N.push(`<p>임차인이 ${cur.source === 'onbid' ? '배분' : '배당'}을 다 못 받으면 ${eok(c.low)}, 다 받으면 ${eok(c.best)}까지입니다. 확실하지 않으면 낮은 쪽을 쓰세요.</p>`); else if (!c.low) N.push(`<p class="note w">임차인이 ${cur.source === 'onbid' ? '배분' : '배당'}을 모두 받을 때의 금액입니다. 못 받으면 남는 것이 없습니다.</p>`);
    if (c.room != null) N.push(`<p>${c.room >= 0 ? `지금 최저가 ${eok(cur.minPrice)}보다 ${eok(c.room)} 높습니다.` : `지금 최저가 ${eok(cur.minPrice)}보다 ${eok(-c.room)} 낮습니다. ${waitText(c, e)}`}</p>`);
    if (e.broken) { const x = capWith(cur, b, { ...e, analysis: { burdens: e.broken.burdens } }); N.push(`<p class="note w">보증기관의 확약이 맞을 때의 금액입니다. 확약이 적용되지 않으면 ${e.broken.blind ? '떠안을 보증금을 몰라 상한가를 낼 수 없습니다.' : `보증금을 많게는 ${eok(e.broken.hi)}까지 떠안고, 그때 상한가는 ${x.low ? `${eok(x.low)}입니다.` : '없습니다(얼마에 사도 남지 않습니다).'}`}</p>`); }
    if (e.bear != null) N.push(`<p class="note w">먼저 전입한 사람의 보증금은 빠져 있습니다. 임차인이면 상한가에서 그 금액만큼 빼야 합니다.</p>`);
    if (e.refKind === '감정가') N.push('<p class="note w">실거래 시세가 없어 감정가로 계산했습니다. 실제 시세가 감정가보다 낮으면 상한가도 낮아집니다.</p>');
    else if (m.confidence === '낮음') N.push(`<p class="note w">시세 근거가 약합니다. ${esc(m.basis)}으로 추정했습니다.</p>`);
  }
  if (cur.house === 'apt' && cur.source !== 'sample') N.push(`<p class="sm sub">참고: 2026년 11월 서울 아파트 법원경매의 평균 낙찰가는 감정가의 94.4%였습니다(<a target="_blank" rel="noopener noreferrer" href="https://www.hankyung.com/article/2026120738086">지지옥션 집계</a>). 최저가로는 낙찰받지 못할 때가 많습니다.</p>`);
  N.push(`<p class="sm sub">입력한 조건으로 거꾸로 계산한 값이며 투자 권유가 아닙니다. 팔 때 드는 세금과 중개보수는 빠져 있습니다.</p>`, `<div class="row np">${c.price ? '<button class="btn s" data-act="usecap">이 금액으로 비용 계산</button>' : ''}<button class="btn s" data-act="gocost">비용 조건 바꾸기</button></div>`);
  $('#capnote').innerHTML = N.join('');
  const R = (cur.rounds || []).filter(r => r.end >= (cur.saleDate || status.today) && r.end >= status.today);
  $('#rounds').innerHTML = R.length > 1 ? `<h3>유찰되면 이렇게 내려갑니다</h3><div class="rounds">${R.map((r, n) => `<div class="${c.price && r.price <= okPrice(e, c) ? 'ok' : ''}"><span class="sub sm">${r.begin ? `${r.begin.slice(5).replace('-', '.')}~` : ''}${r.end.slice(5).replace('-', '.')}</span><b>${eok(r.price)}</b><span class="sm">${c.price && r.price <= okPrice(e, c) ? '상한가 안' : n ? '' : '지금'}</span></div>`).join('')}</div><p class="sm sub">앞 회차에 누가 낙찰받으면 뒤 회차는 열리지 않습니다.</p>` : '';
  $('#cap').hidden = !c.price; if (!c.price) return;
  const P = c.low || c.price, k = cost({ ...b, price: P, takeover: isAuto(b) ? takeoverAt(e.analysis.burdens, P, tax)[c.low ? 'hi' : 'lo'] : b.takeover }, cur.area), slack = e.ref - k.total - c.margin, kc = cashOf(cur, P, b);
  $('#cap').dataset.price = P;
  $('#cap').innerHTML = [[`기준 시세(${e.refKind})`, e.ref], [`남길 차익 ${c.target}%`, -c.margin], ['떠안을 보증금', -k.takeover], ['취득세', -k.tax], ['명도·수리·등기 등', -k.extra], ['대출 이자', -k.interest], ['10만 원 아래 버림', -slack]].filter(([, v]) => v).map(([n, v]) => `<div><span>${n}</span><b class="num">${v < 0 ? '−' : ''}${won(Math.abs(v))}</b></div>`).join('') + `<div class="tot"><span>입찰 상한가${span ? '(많이 떠안을 때)' : ''}</span><span class="num">${eok(P)}</span></div><div><span>이 값이면 필요한 현금</span><b>${cashText(kc)}</b></div>${c.even && c.target ? `<div><span>차익이 0원이 되는 금액</span><b>${eok(c.even)}</b></div>` : ''}`;
}

/* ---------- 입력 ---------- */
const V = (o, k) => esc(o?.[k] ?? '');
const inp = (k, l, o, t = 'text', c = '') => `<label class="f ${c}">${l}<input name="${k}" type="${t === 'won' ? 'text' : t}" ${t === 'won' ? 'inputmode="numeric" data-won' : t === 'number' ? 'step="any"' : ''} value="${t === 'won' && o?.[k] != null && o[k] !== '' ? Number(o[k]).toLocaleString('ko-KR') : V(o, k)}"></label>`;
const rline = (r = {}) => `<div class="line rt" data-r><label class="f">설정일<input type="date" name="date" value="${V(r, 'date')}"></label><label class="f">권리<select name="kind">${KINDS.map(k => `<option${(r.kind || '근저당권') === k ? ' selected' : ''}>${k}</option>`).join('')}</select></label>${inp('holder', '권리자', r)}${inp('amount', '금액(원)', r, 'won')}${inp('note', '목적·비고', r)}${inp('receipt', '접수번호', r)}<button type="button" class="btn s" data-act="rmline">빼기</button><label class="c sm"><input type="checkbox" name="claimed"${r.claimed ? ' checked' : ''}>전세권 배당요구</label></div>`;
const tline = (t = {}) => `<div class="line tn" data-t><input type="hidden" name="resident" value="${V(t, 'resident')}"><input type="hidden" name="waiverText" value="${V(t, 'waiverText')}"><label class="f">구분<select name="kind">${['임차인', '임차권', '전입자'].map(k => `<option value="${k}"${(t.kind || '임차인') === k ? ' selected' : ''}>${{ 임차권: '임차인(임차권등기)', 전입자: '전입자(관계 모름)' }[k] || k}</option>`).join('')}</select></label>${inp('name', '임차인', t)}${inp('deposit', '보증금(원)', t, 'won')}${inp('rent', '월세(원)', t, 'won')}${inp('moveIn', '전입일', t, 'date')}${inp('possession', '입주(점유)일', t, 'date')}${inp('fixedDate', '확정일자', t, 'date')}${inp('claimDate', '배당요구일', t, 'date')}${inp('leaseRegistered', '임차권등기일', t, 'date')}<label class="c sm"><input type="checkbox" name="claimNone"${t.claimNone ? ' checked' : ''}>배당요구 없음 확인</label><label class="c sm"><input type="checkbox" name="waiver"${t.waiver ? ' checked' : ''}>대항력 포기 조건 있음</label><button type="button" class="btn s" data-act="rmline">빼기</button></div>`;
const baseForm = i => `<div class="form">${inp('address', '소재지(예: 서울특별시 강서구 화곡동 123-4 ○○아파트 101동 501호)', i, 'text', 'w4')}${inp('complex', '단지·건물 이름', i, 'text', 'w2')}<label class="f">종류<select name="type">${[...new Set(['아파트', '다세대주택', '연립주택', '도시형생활주택', '오피스텔', '단독주택', '다가구주택', i.type || '아파트'])].map(k => `<option${(i.type || '아파트') === k ? ' selected' : ''}>${k}</option>`).join('')}</select></label>${inp('court', '법원', i)}${inp('caseNo', '사건번호', i)}${inp('itemNo', '물건번호', i)}${inp('area', '전용면적(㎡)', i, 'number')}${inp('floor', '층', i, 'number')}${inp('failCount', '유찰 횟수', i, 'number')}${inp('appraisal', '감정가(원)', i, 'won')}${inp('minPrice', '최저가(원)', i, 'won')}${inp('saleDate', '매각기일', i, 'date')}${inp('saleTime', '시간', i)}${inp('claimDeadline', '배당요구 종기', i, 'date')}${inp('unpaidFees', '체납 관리비(원)', i, 'won')}${inp('link', '참고 링크', i, 'url', 'w2')}</div>`;
function openEdit(i) {
  dlg.innerHTML = `<form class="dl" id="edit" method="dialog"><h2>정보 수정</h2>${baseForm(i)}
  <div class="lines"><div class="row sp"><h3>등기부 권리</h3><button type="button" class="btn s" data-act="addr">권리 추가</button></div><div class="lines" id="rl">${(i.rights || []).map(rline).join('')}</div></div>
  <div class="lines"><div class="row sp"><h3>임차인·점유자</h3><button type="button" class="btn s" data-act="addt">임차인 추가</button></div><label class="c"><input type="checkbox" name="noTenants"${i.noTenants ? ' checked' : ''}>매각물건명세서와 전입세대확인서에서 임차인이 없음을 확인했습니다</label><div class="lines" id="tl">${(i.tenants || []).map(tline).join('')}</div></div>
  <div class="row"><button class="btn primary" type="submit">저장</button><button class="btn" type="button" data-act="close">취소</button>${i.source === 'onbid' && i.edited?.length ? '<button class="btn danger" type="button" data-act="original">처음 받은 자료로 되돌리기</button>' : ''}</div></form>`;
  if (i.source === 'onbid') for (const l of $$('label, h3', dlg)) for (const n of l.childNodes) if (n.nodeType === 3) n.data = n.data.replaceAll('배당', '배분').replace('법원', '공매 기관').replace('사건번호', '물건관리번호').replace('매각기일', '입찰 마감일').replace('매각물건명세서', '공매재산명세서');
  editWas = readEdit($('#edit')); dlg.showModal();
}
let editWas = {};
function readEdit(f) { const o = readForm(f); o.rights = $$('[data-r]', f).map(readBox).filter(r => r.date || r.holder); o.tenants = $$('[data-t]', f).map(readBox).filter(r => r.name || r.moveIn || r.deposit); o.rights.concat(o.tenants).forEach(r => { for (const k in r) if (r[k] === '' || r[k] === null || r[k] === false) delete r[k]; }); o.noTenants = !o.tenants.length && $('[name=noTenants]', f).checked; return o; }
const val = e => e.type === 'checkbox' ? e.checked : 'won' in e.dataset ? (e.value.replace(/\D/g, '') ? Number(e.value.replace(/\D/g, '')) : null) : e.type === 'number' ? (e.value === '' ? null : Number(e.value)) : e.value.trim();
const readBox = (box) => Object.fromEntries($$('[name]', box).map(e => [e.name, val(e)]));
function readForm(f) { const o = {}; $$('.form [name]', f).forEach(e => { o[e.name] = val(e); }); return o; }

function renderAdd() {
  app.innerHTML = `<div class="scroll-main"><div class="page"><header class="dhead"><h1>물건 추가</h1><p class="sub">법원경매정보에서 본 물건을 복사해 붙여넣으면 사건번호, 주소, 가격, 기일을 나눠 담습니다.</p></header>
  <section class="sec"><h2>붙여넣기</h2><ol class="t"><li><a target="_blank" rel="noopener noreferrer" href="${LINKS.court}">법원경매정보 물건상세검색</a>을 열어 용도를 건물, 주거용건물, 아파트(또는 연립·다세대)로 고르고 검색합니다. 로그인하지 않아도 됩니다.</li><li>관심 있는 물건 줄을 마우스로 끌어 복사합니다.</li><li>아래에 붙여넣고 내용을 확인한 뒤 저장합니다.</li></ol><textarea id="paste" aria-label="복사한 내용" placeholder="복사한 내용을 여기에 붙여넣으세요"></textarea><div><button class="btn primary" data-act="parse">내용 나누기</button></div><div id="parsed"></div></section>
  <section class="sec"><h2>직접 입력</h2><form id="manual" style="display:grid;gap:16px">${baseForm({ caseNo: '', court: '' })}<div><button class="btn primary">저장하고 권리 입력하기</button></div></form></section></div></div>`;
}
let parsed = [];
function showParsed() {
  $('#parsed').innerHTML = parsed.length ? `<p style="margin-bottom:10px"><strong>${parsed.length}건을 찾았습니다.</strong> 잘못 나뉜 칸은 고친 뒤 저장하세요.</p><div style="display:grid;gap:18px">${parsed.map((p, n) => `<fieldset class="note" data-p="${n}" style="border:0;margin:0"><label class="c" style="margin-bottom:10px"><input type="checkbox" data-use checked><strong>${esc(p.caseNo)}</strong></label>${baseForm(p)}</fieldset>`).join('')}</div><p style="margin-top:14px"><button class="btn primary" data-act="saveparsed">선택한 물건 저장</button></p>` : '<p class="note w">사건번호가 있는 물건을 찾지 못했습니다. "2025타경1234"처럼 사건번호가 들어가도록 복사하거나 아래에 직접 입력하세요.</p>';
}

/* ---------- 나머지 화면 ---------- */
async function renderCalendar() {
  const by = {}, all = items.filter(i => i.saleDate && !isOver(i) && i.stage !== '제외'), soon = all.filter(i => (!F.grades.length || F.grades.includes(i.eval.grade)) && (!F.kinds.length || F.kinds.includes(i.house))).sort((a, b) => a.saleDate.localeCompare(b.saleDate)), mine = soon.filter(watched), pick = calMine ? mine : soon; pick.forEach(i => (by[i.saleDate] ??= []).push(i));
  app.innerHTML = `<div class="scroll-main"><div class="page"><div class="row sp"><h1>입찰 일정</h1><div class="row"><div class="seg" role="radiogroup" aria-label="볼 물건">${[['', `전체 ${soon.length}`], ['1', `관심·입찰 예정 ${mine.length}`]].map(([v, l]) => `<label><input type="radio" name="calmine" value="${v}"${!!v === calMine ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>${mine.length ? '<button class="btn" data-act="icsall" title="하루 전과 3시간 전에 알려 줍니다">관심 물건 달력에 넣기</button>' : ''}</div></div>
  <div class="chips">${Object.keys(HOUSE).filter(k => all.some(i => i.house === k)).map(k => `<button class="chip" data-act="kind" data-k="${k}" aria-pressed="${F.kinds.includes(k)}"><i class="k ${k}"></i>${HOUSE[k]}</button>`).join('')}${GRADES.map(g => `<button class="chip" data-act="grade" data-g="${g}" aria-pressed="${F.grades.includes(g)}"><span class="g ${GC[g]}">${mark(g)}</span>${g}</button>`).join('')}</div>
  <div class="cal">${Object.entries(by).map(([d, l]) => `<div><div><strong>${dateK(d)}</strong><p class="sub">${dday(d, status.today)} · ${l.length}건</p></div><ul>${calRows(d, l).map(([i, same]) => `<li><span class="row">${grade(i.eval)}<a href="#/item/${encodeURIComponent(i.id)}"><strong>${esc(nameOf(i))}</strong></a>${same ? `<span class="sub sm">같은 건물 ${same}건 더</span>` : ''}</span><b class="num">${eok(real(i) || null)}</b><span class="sub sm">${kindTag(i)}${esc([i.gu, i.saleTime && `${i.saleTime} 마감`, i.source === 'onbid' ? '' : caseOf(i), i.stage && i.stage !== STAGES[0] ? i.stage : ''].filter(Boolean).join(' · '))}</span>${i.source !== 'onbid' && days(d, status.today) <= 14 ? `<span class="sm">${days(d, status.today) <= 7 ? '매각물건명세서를 볼 수 있는 기간입니다.' : '현황조사서와 감정평가서를 볼 수 있는 기간입니다.'}</span>` : ''}</li>`).join('')}${!calOpen.has(d) && calRows(d, l).length < l.length ? `<li><button class="link" data-act="calmore" data-d="${d}">이 날 ${l.length}건 모두 보기</button></li>` : ''}</ul></div>`).join('') || `<p class="pad">${calMine ? '별표를 누르거나 진행 단계를 입찰 예정으로 바꾼 물건이 여기에 모입니다.' : '예정된 기일이 없습니다.'}</p>`}</div>
  <section class="sec" id="past"><h2>지난 결과로 본 점수</h2><p class="sub">불러오는 중입니다.</p></section></div></div>`;
  const R = await api('/results').catch(() => null), el = $('#past'); if (el && R) el.innerHTML = pastView(R);
}
let calMine = false; const calOpen = new Set();
// 하루치를 볼 만한 순으로 놓고 같은 건물은 한 줄로 묶는다. 열두 줄이 넘으면 여덟 줄만 보인다.
function calRows(d, l) { const L = [...l].sort((a, b) => rank(a) - rank(b)); if (calOpen.has(d)) return L.map(i => [i, 0]); const g = new Map(); for (const i of L) { const k = siteOf(i) || i.id; g.has(k) ? g.get(k)[1]++ : g.set(k, [i, 0]); } const r = [...g.values()]; return r.length > 12 ? r.slice(0, 8) : r; }
const D = d => dateK(d).slice(5);
// 회차가 끝나기 전에 적어 둔 판정과 실제 결과를 견준다. 건수가 적으면 적다고 말한다.
function pastView(R) {
  const p = (a, b) => b ? pct(a / b) : '–', more = R.need && !status.static ? `<p class="note">지금은 목록에서 사라졌는지로만 짐작합니다. <a target="_blank" rel="noopener noreferrer" href="https://www.data.go.kr/data/15157252/openapi.do">온비드 입찰결과목록</a> 활용신청이 승인되면 실제 낙찰가를 저절로 받아 옵니다.</p>` : '';
  const head = `<h2>지난 결과로 본 점수</h2>`;
  if (!R.settled && !R.rows.length) return `${head}<p>아직 끝난 회차가 없습니다. 지금까지 ${R.forecasts}건의 판정을 적어 두었고${R.next ? `, 첫 결과는 ${D(R.next)} 마감이 지나면 나옵니다` : ''}.</p>${more}`;
  return `${head}<p>${R.settled ? `판정을 적어 둔 회차 가운데 ${R.settled}건이 끝났습니다. ${R.settled < 30 ? '아직 건수가 적어 점수가 맞는지 말하기 이릅니다.' : ''}` : '적어 둔 판정 가운데 끝난 회차는 아직 없습니다.'}</p>${more}
  ${R.grades.length ? `<div class="wrap"><table><thead><tr><th>그때 등급</th><th class="r">끝난 회차</th><th class="r">팔렸거나 취소</th><th class="r">유찰</th><th class="r">낙찰가/기준 시세</th></tr></thead><tbody>${R.grades.map(g => `<tr><td>${grade({ grade: g.grade })}</td><td class="r">${g.n}</td><td class="r">${g.sold} (${p(g.sold, g.n)})</td><td class="r">${g.failed}</td><td class="r">${g.winRef ? pct(g.winRef) : '–'}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${R.market.length ? `<h3>최근 90일 서울 공매 낙찰가</h3><div class="wrap"><table><thead><tr><th>종류</th><th class="r">낙찰</th><th class="r">감정가 대비 중간값</th><th class="r">입찰자 중간값</th></tr></thead><tbody>${R.market.map(m => `<tr><td>${HOUSE_LONG[m.house] || ''}</td><td class="r">${m.n}건</td><td class="r">${pct(m.ratio)}</td><td class="r">${m.bidders == null ? '–' : `${m.bidders}명`}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${R.rows.length ? `<details class="more"><summary>끝난 회차 ${R.rows.length}건 보기</summary><div class="wrap"><table><thead><tr><th>마감</th><th>물건</th><th>결과</th><th>그때 등급</th><th class="r">최저가</th><th class="r">낙찰가</th></tr></thead><tbody>${R.rows.map(x => `<tr><td class="num">${D(x.end)}</td><td><a href="#/item/${encodeURIComponent(x.id)}">${esc(x.name || x.id)}</a><span class="sub sm" style="display:block">${esc([x.gu, HOUSE[x.house]].filter(Boolean).join(' '))}</span></td><td>${x.status}${x.sure || x.status === '모름' ? '' : ' (추정)'}</td><td>${x.grade ? `${grade({ grade: x.grade })}${x.score == null ? '' : ` ${x.score}점`}` : '–'}</td><td class="r">${eok(x.price)}</td><td class="r">${x.win ? eok(x.win) : '–'}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`;
}
function renderGuide() {
  const blk = s => DOCS.filter(g => !g.source || g.source === s).map(g => `<h3>${esc(g.phase)}</h3>${g.items.map(d => `<div style="padding:9px 0;border-bottom:1px solid var(--line)"><strong>${esc(d.label)}</strong><p class="sm sub">${esc(d.note)}</p>${d.where ? `<p class="sm">${d.url ? `<a target="_blank" rel="noopener noreferrer" href="${url(d.url)}">${esc(d.where)}</a>` : esc(d.where)}</p>` : ''}</div>`).join('')}`).join('');
  const steps = l => `<ol class="steps">${l.map(([a, b]) => `<li><strong>${esc(a)}</strong><span>${esc(b)}</span></li>`).join('')}</ol>`;
  app.innerHTML = `<div class="scroll-main"><div class="page"><div class="row sp"><h1>서류와 절차</h1><button class="btn np" data-act="print">인쇄·PDF</button></div><section class="sec"><h2>온비드 공매 진행 순서</h2>${steps(PSTEPS)}</section><section class="sec"><h2>온비드 공매 서류</h2><div class="cols">${blk('onbid')}</div></section><details class="more sec"><summary><strong>법원경매 순서와 서류 보기</strong></summary><h2>법원경매 진행 순서</h2>${steps(STEPS)}<h2>법원경매 서류</h2><div class="cols">${blk('court')}</div></details><section class="sec"><h2>대출·세금·절차 규정</h2><p class="sub">2026년 12월 23일에 확인한 내용입니다. 바뀔 수 있으니 입찰 전에 다시 확인하세요.</p>${RULES.map(r => `<div><h3>${esc(r.title)} <span class="tag">${esc(r.conf)}</span></h3><p>${esc(r.text)}</p>${r.url ? `<p class="sm"><a target="_blank" rel="noopener noreferrer" href="${url(r.url)}">${esc(r.src || '출처')}</a></p>` : ''}</div>`).join('')}</section></div></div>`;
}
function renderIssues() {
  app.innerHTML = `<div class="scroll-main"><div class="page"><h1>권리 이슈</h1><div class="cols">${ISSUES.map(x => `<article style="padding:14px 0;border-bottom:1px solid var(--line);display:grid;gap:6px"><h2>${esc(x.label)}</h2><p class="${x.level === 'danger' ? 'risk' : 'care'}"><strong>${esc(x.short)}</strong></p><p>${esc(x.what)}</p><p class="sub">${esc(x.how)}</p></article>`).join('')}</div></div></div>`;
}
const APIS = [['list', 15157207, '온비드 부동산 물건목록', '물건, 최저가, 입찰 일정'], ['detail', 15157247, '온비드 부동산 물건상세', '등기 권리, 임차인, 사진'], ['apt', 15126468, '아파트 매매 실거래가 상세', '아파트 시세'], ['villa', 15126467, '연립다세대 매매 실거래가', '빌라·도시형 시세'], ['offi', 15126464, '오피스텔 매매 실거래가', '옵텔 시세'], ['results', 15157252, '온비드 입찰결과목록', '실제 낙찰가로 점수 검증']];
const EXTRAS = [['villaRent', 15126473, '연립다세대 전월세 실거래가', '빌라의 모르는 보증금 짐작'], ['offiRent', 15126475, '오피스텔 전월세 실거래가', '옵텔의 모르는 보증금 짐작'], ['ledger', 15134735, '건축물대장', '지은 해가 비슷한 집끼리 견주기']];
async function autoView() {
  const el = $('#auto'); if (!el) return; let a; try { a = await api('/auto'); } catch (e) { el.innerHTML = `<p class="note w">${esc(e.message)}</p>`; return; }
  const T = t => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), p = status.published;
  el.innerHTML = !a.can ? '<p>이 컴퓨터에서는 자동 갱신을 켤 수 없습니다. Windows에서만 됩니다.</p>' : `<p><strong>${a.on ? '켜져 있습니다.' : '꺼져 있습니다.'}</strong> ${a.on ? `하루 세 번(${a.times.join(', ')}) 물건과 시세를 새로 받고 외부 주소까지 바꿉니다. 경매수첩을 열어 두지 않아도 됩니다.` : '켜면 경매수첩을 열어 두지 않아도 하루 세 번 물건과 시세를 새로 받고 외부 주소까지 바꿉니다.'}</p><p class="sub">PC가 켜져 있고 로그인한 상태여야 합니다. 그 시각에 꺼져 있었으면 다음에 켰을 때 받습니다.</p>${a.on ? `<p class="sm sub">다음 실행 ${T(a.next)}${a.last ? ` · 지난 실행 ${T(a.last)}${a.running ? '(진행 중)' : a.code === 0 ? '(정상)' : `(멈춤, 코드 ${a.code})`}` : ''}${p ? ` · 외부 주소 ${p.ok ? `${T(p.at)}에 바꿈` : `바꾸지 못함: ${esc(p.error)}`}` : ''}</p>` : ''}<div class="row"><button class="btn${a.on ? '' : ' primary'}" data-act="auto" data-on="${a.on ? '' : 1}">${a.on ? '자동 갱신 끄기' : '자동 갱신 켜기'}</button></div>`;
}
async function checkExtra() { toast('세 자료를 확인하는 중입니다.'); const r = await api('/extra', 'POST'); toast(`${r.all}개 가운데 ${r.open}개가 열립니다.`); }
function renderSettings() {
  const j = status.job || {}, on = b => b ? '저장됨' : '없음';
  app.innerHTML = `<div class="scroll-main"><div class="page"><h1>설정</h1>
  ${status.static ? `<section class="sec"><h2>외부용 보기 화면</h2><p>PC의 경매수첩에서 만든 자료를 보여 줍니다. ${status.auto ? 'PC가 켜져 있으면 하루 세 번(08:00, 13:00, 18:30) 저절로 새 자료로 바뀝니다.' : '새 자료는 PC에서 "외부사이트-올리기"를 실행하면 바뀝니다.'} 메모, 관심 표시, 대출 조건은 지금 쓰는 기기에만 저장되고 다른 사람에게 보이지 않습니다.</p></section>` : `
  <section class="sec"><h2>자동 갱신</h2><div id="auto"><p class="sub">상태를 확인하는 중입니다.</p></div></section>
  <section class="sec"><h2>공공데이터포털 인증키</h2><p>온비드 공매 물건과 실거래가를 불러옵니다. 무료입니다.</p><ol class="t"><li><a target="_blank" rel="noopener noreferrer" href="https://www.data.go.kr">공공데이터포털</a>에 가입하고 로그인합니다.</li><li>아래 표에 있는 자료마다 활용신청을 누릅니다. 키는 모두 같습니다.</li><li>마이페이지에 나온 일반 인증키를 아래에 붙여넣습니다.</li></ol>
  <form class="row" data-key="dataKey"><input type="password" autocomplete="off" aria-label="공공데이터포털 인증키" placeholder="인증키 붙여넣기" style="max-width:460px"><button class="btn primary">저장</button><span class="sub">현재: ${on(status.hasDataKey)}</span></form><div class="row"><button class="btn" data-act="sync"${status.hasDataKey && !j.running ? '' : ' disabled'}>지금 새로 받기</button><span class="sub sm">${j.lastOk ? `마지막 갱신 ${new Date(j.lastOk).toLocaleString('ko-KR')}` : '아직 받은 적이 없습니다.'}</span></div>
  <div class="wrap"><table><thead><tr><th>자료</th><th>쓰는 곳</th><th>상태</th></tr></thead><tbody>${APIS.map(([k, n, l, u]) => { const a = status.apis?.[k], rest = k === 'detail' && status.waiting; return `<tr><td><a target="_blank" rel="noopener noreferrer" href="https://www.data.go.kr/data/${n}/openapi.do">${l}</a></td><td>${u}</td><td>${!a ? '아직 부르지 않음' : a.ok ? `받고 있음${rest ? `(남은 물건 ${rest}건)` : ''}` : rest && /한도/.test(a.error) ? `오늘 한도까지 받았습니다. 남은 ${rest}건은 내일 이어서 받습니다.` : a.need ? '<strong class="care">활용신청 필요</strong>' : `<span class="risk">${esc(a.error || '오류')}</span>`}</td></tr>`; }).join('')}</tbody></table></div><p class="sm sub">활용신청이 승인되면 다음 갱신 때부터 저절로 씁니다. 따로 누를 것은 없습니다.</p></section>
  <section class="sec"><h2>전월세·건축물대장 키</h2><p>위의 키와 <strong>다른 계정</strong>에서 신청했을 때만 넣습니다. 위의 키는 그대로 두세요. 저장하면 세 자료가 열리는지 바로 확인합니다.</p>
  <form class="row" data-key="moreKey"><input type="password" autocomplete="off" aria-label="전월세·건축물대장 인증키" placeholder="인증키 붙여넣기" style="max-width:460px"><button class="btn primary">저장하고 확인</button><span class="sub">현재: ${on(status.hasMoreKey)}</span></form><div class="row"><button class="btn" data-act="extra"${status.hasMoreKey || status.hasDataKey ? '' : ' disabled'}>다시 확인</button></div>
  <div class="wrap"><table><thead><tr><th>자료</th><th>쓰는 곳</th><th>상태</th></tr></thead><tbody>${EXTRAS.map(([k, n, l, u]) => { const a = status.apis?.[k]; return `<tr><td><a target="_blank" rel="noopener noreferrer" href="https://www.data.go.kr/data/${n}/openapi.do">${l}</a></td><td>${u}</td><td>${!a ? '아직 확인하지 않음' : a.ok ? '열림' : a.need ? '<strong class="care">이 키로는 열리지 않음</strong>' : `<span class="risk">${esc(a.error || '오류')}</span>`}</td></tr>`; }).join('')}</tbody></table></div><p class="sm sub">방금 승인받았다면 열리기까지 시간이 걸릴 수 있습니다. 열린 자료는 갱신할 때마다 저절로 씁니다.</p></section>
  <section class="sec"><h2>네이버 지도 키(선택)</h2><p>Client ID를 넣으면 지도가 네이버 지도로 바뀌고 주소의 정확한 위치를 찾습니다. 없어도 됩니다. 그때는 공개 지도에 주소로 어림한 위치(보통 40~70m 차이)를 표시합니다. 주소와 역 자료는 © OpenStreetMap 기여자(ODbL)입니다.</p><ol class="t"><li><a target="_blank" rel="noopener noreferrer" href="https://console.ncloud.com/maps/application">네이버 클라우드 콘솔</a>에 로그인하고 Services, Application Services, Maps, Application으로 들어갑니다. 결제수단을 먼저 등록하라고 나올 수 있습니다.</li><li>Application 등록을 누르고 이름은 경매수첩, API는 <strong>Dynamic Map</strong>과 <strong>Geocoding</strong>을 고릅니다.</li><li>Web 서비스 URL에 <strong>http://localhost:4580</strong>, <strong>http://localhost</strong>, <strong>https://bcshin88.github.io</strong>을 모두 넣고 저장합니다.</li><li>한도 및 알림 설정에서 한도를 무료 이용량 이하로 낮춥니다. 그러면 무료분까지만 쓰고 멈춥니다.</li><li>등록한 Application의 인증 정보에서 <strong>Client ID</strong>를 복사해 아래에 저장합니다. Client Secret은 필요 없습니다.</li></ol>
  <form class="row" data-key="naverId"><input type="text" autocomplete="off" spellcheck="false" aria-label="네이버 Client ID" placeholder="Client ID 붙여넣기" style="max-width:460px"><button class="btn primary">저장</button><span class="sub">현재: ${on(status.naverId)}</span></form>
  <p class="sm sub">무료 이용량은 신청 없이 계정 하나에 자동으로 주어집니다. API마다 달라 월 3,000건에서 600만 건까지입니다(2026년 12월 확인). <a target="_blank" rel="noopener noreferrer" href="https://www.ncloud.com/support/faq/all/2828">네이버 클라우드 안내</a></p></section>
  <section class="sec"><h2>백업</h2><p>직접 넣은 물건, 메모, 점검 내용을 파일로 보관합니다. 인증키는 들어가지 않습니다.</p><div class="row"><button class="btn" data-act="export">백업 내려받기</button><label class="btn">백업 불러오기<input type="file" id="import" accept="application/json,.json" hidden></label></div></section>
  ${status.samples ? `<section class="sec"><h2>예시 물건</h2><p>화면 확인용 가상 물건 ${status.samples}건이 들어 있습니다.</p><div><button class="btn danger" data-act="nosample">예시 모두 지우기</button></div></section>` : ''}
`}
  <section class="sec"><h2>메모와 관심 표시 옮기기</h2><p>PC와 휴대폰은 메모와 관심 표시를 따로 저장합니다. 한쪽에서 복사해 다른 쪽에 붙여넣으면 합쳐집니다. 두 기기의 메모가 다르면 둘 다 남깁니다.</p><div class="row"><button class="btn" data-act="copyedits">이 기기의 기록 복사</button></div><form id="moveform" class="row"><textarea aria-label="다른 기기에서 복사한 기록" placeholder="다른 기기에서 복사한 기록 붙여넣기" style="min-height:44px;height:44px;max-width:460px"></textarea><button class="btn primary">합치기</button></form></section>
  <section class="sec"><h2>등급과 점수</h2><div class="wrap"><table><thead><tr><th>등급</th><th>뜻</th></tr></thead><tbody>${GRADES.map(g => `<tr><td>${grade({ grade: g })}</td><td>${GRADE_NOTE[g]}</td></tr>`).join('')}</tbody></table></div><div class="wrap"><table><thead><tr><th>항목</th><th class="r">배점</th><th>기준</th></tr></thead><tbody><tr><td>권리</td><td class="r">45</td><td>떠안을 권리가 없으면 만점입니다. 확인할 일마다 5~12점, 떠안을 보증금이 있으면 10~15점 줄고, 위험이 확인되면 0점입니다. 등기를 못 본 물건은 이 점수를 매기지 않습니다.</td></tr><tr><td>가격</td><td class="r">40</td><td>최저가에 떠안을 보증금을 더해 기준 시세와 비교합니다. 25% 넘게 싸면 만점입니다. 같은 건물의 1년 안 거래가 아니면 80%까지만, 감정가뿐이면 50~70%까지만 줍니다.</td></tr><tr><td>명도·상태</td><td class="r">15</td><td>사람이 살고 있거나, 인도명령이 없는 공매이거나, 위반건축물이면 줄어듭니다.</td></tr></tbody></table></div><p>자료가 없는 항목은 감점하지 않고 빼고 계산합니다. 대신 얼마나 확인했는지를 자료 확인율로 따로 보여 줍니다. 배점은 이 사이트에서 정한 참고 기준입니다.</p><div class="wrap"><table><thead><tr><th>모르는 것이 클 때</th><th class="r">점수 상한</th></tr></thead><tbody>${Object.values(LIMITS).sort((a, b) => a[0] - b[0]).map(([n, w]) => `<tr><td>${w}</td><td class="r">${n}점</td></tr>`).join('')}<tr><td>감정가의 ${TOO_LOW * 100}% 이하이거나 ${MANY_FAILS}번 넘게 유찰됐는데 이유를 모름</td><td class="r">점수 없음</td></tr><tr><td>세금이나 배분요구 하나에 결론이 뒤집히거나, 가등기를 지워 준다는 말이 약속뿐임</td><td class="r">점수 없음</td></tr></tbody></table></div></section></div></div>`;
  autoView();
}

/* ---------- 이동·이벤트 ---------- */
async function refresh() { [status, items] = await Promise.all([api('/status'), api(withGoal('/items'))]); syncBar(); }
function syncBar() {
  const s = $('#sync'), j = status.job || {};
  if (status.static) { const old = days(status.today, (j.lastOk || '').slice(0, 10)); s.className = 'sync'; s.hidden = false; s.textContent = `${new Date(j.lastOk).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}에 받은 자료입니다.${old >= 2 ? ` ${old}일 지났으니 입찰 전에 온비드에서 확인하세요.` : ''}`; return; } s.className = 'sync' + (j.error && !j.running ? ' err' : ''); s.hidden = !j.running && !j.error; s.textContent = j.running ? `새 자료를 받는 중입니다. ${j.step || ''}` : j.error || '';
  clearTimeout(poll); if (j.running) poll = setTimeout(async () => { const was = true; try { status = await api('/status'); syncBar(); if (was && !status.job.running) { await refresh(); if (/^#?\/?$/.test(location.hash)) draw(); else if (inMap()) drawMap(); else if (location.hash.startsWith('#/settings')) renderSettings(); else if (cur && location.hash.startsWith('#/item/') && !dlg.open) route(); toast(status.job.error ? '일부 자료를 받지 못했습니다.' : '새 자료를 받았습니다.'); } } catch { } }, 2000);
}
async function route() {
  const [, p = '', id] = location.hash.split('/'); layerDrop(); closePhotos(); mapView = map?.view() || mapView; if (dlg.open) dlg.close(); mapHost?.destroy(); mapHost = map = null; document.body.classList.toggle('mapbody', p === 'map'); cur = null;
  $$('[data-nav]').forEach(a => a.dataset.nav === (p || 'list') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  try {
    if (p === 'item') { let it; [status, it] = await Promise.all([api('/status'), itemApi(decodeURIComponent(id))]); syncBar(); renderItem(it); } else { await refresh(); ({ '': renderList, map: renderMap, add: renderAdd, calendar: renderCalendar, guide: renderGuide, issues: renderIssues, settings: renderSettings }[p] || renderList)(); }
    if (!['', 'map'].includes(p)) scroller().scrollTop = 0;
    document.title = (p === 'item' && cur ? nameOf(cur) : { map: '지도', add: '물건 추가', calendar: '일정', guide: '서류와 절차', issues: '권리 이슈', settings: '설정' }[p] || '물건') + ' - 경매수첩';
  } catch (e) { app.innerHTML = `<div class="empty"><h2>화면을 열지 못했습니다</h2><p>${esc(e.message)}</p><a class="btn" href="#/">물건 목록</a></div>`; }
}
async function patch(o, re = true) { const y = scroller()?.scrollTop, open = $$('.issue details').map(d => d.open), f = document.activeElement, sel = f?.dataset?.flag ? `[data-flag="${f.dataset.flag}"][value="${f.value}"]` : null; const all = { ...pend, ...o }, i = await (Object.keys(all).length ? itemApi(cur.id, 'PATCH', all) : itemApi(cur.id)); if (!re) { Object.assign(cur, o); return; } const at = items.findIndex(x => x.id === i.id); if (at >= 0) items[at] = { ...items[at], ...i }; renderItem(i); scroller().scrollTop = y; $$('.issue details').forEach((d, k) => { d.open = open[k]; }); if (sel) $(sel)?.focus({ preventScroll: true }); }

const webLink = i => i.source === 'onbid' ? `https://bcshin88.github.io/auction-notebook-site/#/item/${encodeURIComponent(i.id)}` : '';
function saveFile(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name.replace(/[\\/:*?"<>|]/g, ' '); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

const ACT = {
  howto() {
    const c = (k, t, d) => `<div><span class="gauge one"><i class="${k}"></i></span><p><strong>${t}</strong> ${d}</p></div>`;
    dlg.innerHTML = `<div class="dl"><div class="row sp"><h2>보는 법</h2><button class="btn" data-act="close">닫기</button></div><section class="howto"><h3>막대</h3>${c('m', '진한 초록', '입찰 최저가')}${c('t', '연한 초록', '최저가 말고 떠안을 수 있는 보증금')}${c('d', '노랑', '시세보다 싼 만큼. 빗금이면 아직 확실하지 않습니다.')}${c('o', '빨강', '시세보다 비싼 만큼')}<p class="sub">검은 세로줄이 견주는 시세입니다. 노랑이 길수록 쌉니다.</p></section>
    <section class="howto"><h3>등급</h3>${GRADES.map(g => `<div>${grade({ grade: g })}<p>${GRADE_NOTE[g]}</p></div>`).join('')}</section>
    <section class="howto"><h3>점수</h3><p>100점 만점입니다. 권리 45점, 가격 40점, 집을 비우는 일과 상태 15점으로 매기고, 모르는 것이 크면 더 오르지 못하게 막습니다. 자세한 기준은 <a href="#/settings">설정</a>에 있습니다.</p></section>
    <section class="howto"><h3>자주 나오는 말</h3><dl class="terms"><div><dt>정보 부족: ○○</dt><dd>○○을 몰라 결론을 내지 못했습니다. 그것만 확인하면 등급이 나옵니다.</dd></div><div><dt>보증금 짐작</dt><dd>공개되지 않은 보증금을, 같은 건물에서 비슷한 때 신고된 전월세 계약으로 어림했습니다.</dd></div>${TERMS.map(([k, v]) => `<div><dt>${k.replace('배당요구', '배분요구(배당요구)')}</dt><dd>${v}</dd></div>`).join('')}</dl></section></div>`; dlg.showModal(); dlg.scrollTop = 0;
  },
  async photos(b) { const i = b.dataset.id ? await api('/items/' + encodeURIComponent(b.dataset.id)) : cur, l = i.photos?.length ? i.photos : i.image ? [i.image] : []; if (l.length) openPhotos(l, Number(b.dataset.n) || 0, nameOf(i), cur ? '' : `#/item/${encodeURIComponent(i.id)}`); },
  same(b) { const k = b.dataset.k; opened.has(k) ? opened.delete(k) : opened.add(k); $('#rows').innerHTML = rows(filtered()); $$('.same').find(x => x.dataset.k === k)?.focus({ preventScroll: true }); },
  kind(b) { const k = b.dataset.k; F.kinds = F.kinds.includes(k) ? F.kinds.filter(x => x !== k) : [...F.kinds, k]; redo(); $(`[data-act=kind][data-k="${k}"]`)?.focus(); },
  more(b) { b.setAttribute('aria-expanded', $('#fsel').classList.toggle('open')); },
  calmore(b) { calOpen.add(b.dataset.d); const y = scroller().scrollTop; renderCalendar(); scroller().scrollTop = y; },
  ics() { saveFile(`${nameOf(cur)} 입찰 마감.ics`, ics([cur], webLink), 'text/calendar'); toast('받은 파일을 열면 달력에 들어갑니다. 하루 전과 3시간 전에 알려 줍니다.'); },
  icsall() { const l = items.filter(i => watched(i) && !isOver(i)); saveFile('관심 물건 입찰 마감.ics', ics(l, webLink), 'text/calendar'); toast(`관심 물건 ${l.length}건을 담았습니다. 받은 파일을 열면 달력에 들어갑니다.`); },
  async auto(b) { b.disabled = true; try { await api('/auto', 'PUT', { on: !!b.dataset.on }); toast(b.dataset.on ? '자동 갱신을 켰습니다.' : '자동 갱신을 껐습니다.'); } finally { autoView(); } },
  async copyedits() { const e = await api('/edits'), n = Object.keys(e).length; if (!n) return toast('이 기기에는 아직 메모나 관심 표시가 없습니다.'); await navigator.clipboard.writeText(await pack(e)); toast(`물건 ${n}건의 기록을 복사했습니다. 다른 기기의 설정 화면에 붙여넣으세요.`); },
  async copyno() { await navigator.clipboard.writeText(cur.caseNo); toast(`${cur.caseNo} 복사했습니다. 온비드 검색창에 붙여넣으세요.`); },
  jump(b) { $('#' + b.dataset.to).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); },
  async clear(b) { await patch({ cleared: { ...cur.cleared, [b.dataset.c]: true } }); toast('확인한 것으로 보고 다시 계산했습니다.'); }, async unclear() { await patch({ cleared: {} }); },
  goissue() { const d = $('#issues'); d.open = true; d.scrollIntoView(); },
  useloan(b) { const t = $('#b-loan'); t.value = Number(b.dataset.v).toLocaleString('ko-KR'); t.dispatchEvent(new Event('input', { bubbles: true })); $('#costs').scrollIntoView(); },
  usecap() { const t = $('#b-price'); t.value = Number($('#cap').dataset.price).toLocaleString('ko-KR'); t.dispatchEvent(new Event('input', { bubbles: true })); $('#costs').scrollIntoView(); },
  gocost() { $('#bidbox').open = true; $('#costs').scrollIntoView(); $('#b-taxType').focus({ preventScroll: true }); },
  async fav(b) { const i = items.find(x => x.id === b.dataset.id) || cur, v = !i.favorite; await api('/items/' + encodeURIComponent(i.id), 'PATCH', { favorite: v }); i.favorite = v; if (cur) cur.favorite = v; b.setAttribute('aria-pressed', v); if (F.fav && !cur) draw(); },
  grade(b) { const g = b.dataset.g; F.grades = F.grades.includes(g) ? F.grades.filter(x => x !== g) : [...F.grades, g]; redo(); $(`[data-g="${g}"]`)?.focus(); },
  cash() { F.cash = !F.cash; redo(); }, onlyfav() { F.fav = !F.fav; redo(); }, fresh() { F.fresh = !F.fresh; redo(); }, past() { F.past = !F.past; redo(); }, priv() { F.priv = !F.priv; redo(); }, reset() { F = { ...F0, sort: F.sort }; if ($('.cal')) return redo(); save(); inMap() ? drawMap() : renderList(); },
  view() { openMapWindow(); },
  mapclose() { if (window.name === MAPW && window.opener) window.close(); setTimeout(() => { location.hash = '#/'; }, 150); },
  edit() { openEdit(cur); }, async original() { dlg.close(); await patch({ unset: cur.edited }); toast('처음 받은 자료로 되돌렸습니다.'); }, print() { window.print(); }, close() { dlg.close(); },
  addr() { $('#rl').insertAdjacentHTML('beforeend', rline()); $('#rl').lastElementChild.querySelector('input').focus(); }, addt() { $('#tl').insertAdjacentHTML('beforeend', tline()); $('[name=noTenants]').checked = false; $('#tl').lastElementChild.querySelector('input').focus(); }, rmline(b) { b.closest('.line').remove(); },
  manual() { dlg.innerHTML = `<form class="dl" id="mprice" method="dialog"><h2>시세 직접 입력</h2><p class="sub">KB시세나 중개사에게 확인한 금액을 넣으면 이 값으로 비교합니다. 비우면 실거래가로 돌아갑니다.</p>${inp('manualPrice', '시세(원)', cur, 'won')}<p id="mperr" role="status">${cur.manualPrice ? `${eok(cur.manualPrice)} 원` : ''}</p><div class="row"><button class="btn primary">저장</button><button type="button" class="btn" data-act="close">취소</button></div></form>`; dlg.showModal(); },
  del() { dlg.innerHTML = `<div class="dl"><h2>이 물건을 삭제할까요?</h2><p>${esc(nameOf(cur))}의 권리, 메모, 점검 내용이 함께 지워지며 되돌릴 수 없습니다.</p><div class="row"><button class="btn danger" data-act="delyes">삭제</button><button class="btn" data-act="close">취소</button></div></div>`; dlg.showModal(); },
  async delyes() { await api('/items/' + encodeURIComponent(cur.id), 'DELETE'); dlg.close(); location.hash = '#/'; toast('물건을 삭제했습니다.'); },
  parse() { parsed = parsePasted($('#paste').value); showParsed(); },
  async saveparsed() { const l = $$('[data-p]').filter(b => $('[data-use]', b).checked).map(b => ({ ...parsed[b.dataset.p], sido: '', gu: '', dong: '', jibun: '', ...readForm(b) })); if (!l.length) return toast('저장할 물건을 선택하세요.'); const r = await api('/items', 'POST', l); toast(`${r.ids.length}건을 저장했습니다.`); location.hash = r.ids.length === 1 ? '#/item/' + r.ids[0] : '#/'; },
  async sync() { await api('/sync', 'POST'); status = await api('/status'); renderSettings(); syncBar(); },
  async extra() { await checkExtra(); await refresh(); renderSettings(); },
  async nosample() { const r = await api('/samples', 'DELETE'); await refresh(); renderSettings(); toast(`예시 ${r.removed}건을 지웠습니다.`); },
  async export() { saveFile(`경매수첩-백업-${status.today}.json`, JSON.stringify(await api('/export'), null, 1), 'application/json'); },
};
document.addEventListener('click', async e => {
  // 지도 창에서 물건을 누르면 원래 창에 띄운다. 휴대폰은 창을 나란히 볼 수 없어 그 탭에서 바로 연다.
  const to = e.target.closest('.mapwin a[href^="#/item/"]'); if (to && window.name === MAPW && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); const w = window.open(pageOf(to.hash), MAIN); if (w) w.focus(); else location.hash = to.hash; return; }
  const sk = e.target.closest('.skip'); if (sk) { e.preventDefault(); return $(sk.hash)?.focus(); }
  const b = e.target.closest('[data-act]'); if (b) { e.preventDefault(); try { await ACT[b.dataset.act](b); } catch (x) { toast(x.message); } return; }
  const it = e.target.closest('.item'); if (it && !e.target.closest('a,button')) location.hash = '#/item/' + encodeURIComponent(it.dataset.id);
});
document.addEventListener('mouseover', e => { const it = e.target.closest?.('.item'); const id = it?.dataset.id || null; if (id === hot) return; if (hot) map?.highlight(hot, false); hot = id; if (id) map?.highlight(id, true); });
let tm, mt, bt, pend = {}; document.addEventListener('input', e => {
  const t = e.target; if (t.name === 'manualPrice') { const n = Number(t.value.replace(/\D/g, '')); $('#mperr').textContent = n ? `${eok(n)} 원` : ''; }
  else if (t.id === 'f-cash') { me.cash = Number(t.value.replace(/\D/g, '')) || ''; if (!me.cash) F.cash = false; localStorage.setItem('me', JSON.stringify(me)); clearTimeout(tm); tm = setTimeout(draw, 300); }
  else if (t.id === 'f-q') { F.q = t.value; save(); clearTimeout(tm); tm = setTimeout(draw, 150); }
  else if (t.id === 'memo') { const v = t.value, id = cur.id; pend.memo = cur.memo = v; clearTimeout(mt); mt = setTimeout(() => { delete pend.memo; api('/items/' + encodeURIComponent(id), 'PATCH', { memo: v }).catch(x => toast(x.message)); }, 400); }
  else if (t.dataset.me) { me[t.dataset.me] = t.dataset.me === 'buyer' ? t.value : Number(t.value.replace(/[^\d.]/g, '')) || ''; localStorage.setItem('me', JSON.stringify(me)); if (t.dataset.me === 'buyer' && !cur.bid?.taxType) $('#b-taxType').value = bidOf(cur).taxType; loanView(); sums(); }
  else if (t.dataset.bid) { sums(); if (t.dataset.bid === 'price') loanView(); const k = t.dataset.bid, id = cur.id, v = cur.bid = pend.bid = { ...cur.bid, [k]: bidVals()[k] }; clearTimeout(bt); bt = setTimeout(() => { delete pend.bid; api('/items/' + encodeURIComponent(id), 'PATCH', { bid: v }).catch(x => toast(x.message)); }, 500); }
});
document.addEventListener('change', async e => {
  const t = e.target; try {
    if (t.name === 'goal') { me.goal = t.value; localStorage.setItem('me', JSON.stringify(me)); toast('다시 계산하는 중입니다.'); if (cur) { items = []; await patch({}); } else { $('.results')?.setAttribute('aria-busy', 'true'); await refresh(); renderList(); } $(`[name=goal][value=${t.value}]`)?.focus({ preventScroll: true }); toast(living() ? '살 집 기준입니다. 비용까지 더해 시세보다 싸면 됩니다.' : '투자 기준입니다. 비용을 빼고 시세의 10%를 남깁니다.'); }
    else if (t.name === 'calmine') { calMine = !!t.value; renderCalendar(); }
    else if (/^f-(gu|max|area|fail|walk|src|sort)$/.test(t.id)) { F[t.id.slice(2)] = t.value; redo(); }
    else if (t.id === 'stage') { await patch({ stage: t.value }, false); toast('진행 단계를 저장했습니다.'); }
    else if (t.dataset.flag) await patch({ flags: { ...cur.flags, [t.dataset.flag]: t.value } });
    else if (t.dataset.doc) await patch({ docs: { ...cur.docs, [t.dataset.doc]: t.checked } }, false);
    else if ('won' in t.dataset || t.id === 'f-cash' || ['income', 'debt', 'cash'].includes(t.dataset.me) || (t.dataset.bid && !['taxType', 'loanRate', 'months', 'taxRate', 'target'].includes(t.dataset.bid))) { const n = t.value.replace(/\D/g, ''); t.value = n ? Number(n).toLocaleString('ko-KR') : ''; }
    else if (t.id === 'import' && t.files[0]) { const r = await api('/import', 'POST', JSON.parse(await t.files[0].text())); await refresh(); toast(`${r.imported}건을 불러왔습니다.`); }
  } catch (x) { toast(x instanceof SyntaxError ? '백업 파일을 읽을 수 없습니다.' : x.message); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; try {
    if (f.dataset.key) { const v = $('input', f).value; if (!v.trim()) return toast('키를 붙여넣으세요.'); await api('/config', 'PUT', { [f.dataset.key]: v }); toast('키를 저장했습니다.'); if (f.dataset.key === 'naverId') return location.reload(); if (f.dataset.key === 'dataKey') await api('/sync', 'POST'); if (f.dataset.key === 'moreKey') await checkExtra(); await refresh(); renderSettings(); }
    else if (f.id === 'edit') { // 바꾼 칸만 저장한다. 모두 저장하면 최저가와 마감일이 그 값에 묶여 자동 갱신이 보이지 않는다.
      const now = readEdit(f), o = Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(editWas[k]))), ks = Object.keys(o); dlg.close(); if (!ks.length) return toast('바뀐 내용이 없습니다.');
      const had = ks.filter(k => cur.edited?.includes(k)), back = { ...Object.fromEntries(had.map(k => [k, cur[k] ?? null])), unset: ks.filter(k => !had.includes(k)) }, id = cur.id; if (cur.source !== 'onbid') { for (const k of ks) back[k] = cur[k] ?? null; back.unset = []; }
      await patch(o); toast('저장하고 다시 계산했습니다.', '되돌리기', async () => { if (cur?.id !== id) return; await patch(back); toast('되돌렸습니다.'); }); }
    else if (f.id === 'moveform') { const t = $('textarea', f), e = await unpack(t.value), n = Object.keys(e).length, { merged } = await api('/edits', 'PUT', e); t.value = ''; await refresh(); toast(`물건 ${merged}건의 기록을 합쳤습니다.${merged < n ? ` ${n - merged}건은 이 기기에 없는 물건입니다.` : ''}`); }
    else if (f.id === 'mprice') { const raw = $('[name=manualPrice]', f).value.trim(), v = readBox(f).manualPrice; if (raw && (!v || v < 1e7)) { $('#mperr').textContent = v ? '1,000만 원보다 작습니다. 만 원이 아니라 원 단위로 넣어 주세요.' : '숫자만 넣어 주세요.'; $('[name=manualPrice]', f).focus(); return; } dlg.close(); await patch({ manualPrice: v }); }
    else if (f.id === 'manual') { const o = readForm(f); if (!o.address) return toast('소재지를 입력하세요.'); const r = await api('/items', 'POST', o); location.hash = '#/item/' + r.ids[0]; }
  } catch (x) { toast(x.message); }
});
// 저장을 기다리던 입력이 있으면 먼저 저장해야 목록에 바뀐 값이 보인다.
history.scrollRestoration = 'manual';
// 다른 창에서 조건을 바꾸면 이 창도 따라 바꾼다.
addEventListener('storage', async e => { if (e.key === 'me') { const g = me.goal; me = loadMe(); if (me.goal !== g && !cur) await refresh(); } else if (e.key === 'filters2') F = load(); else return; if (inMap()) drawMap(); else if ($('.list-page')) renderList(); });
addEventListener('resize', () => map?.resize());
document.addEventListener('scroll', e => { if (e.target.matches?.('.results')) listTop = e.target.scrollTop; else if (e.target === document && phone() && $('.list-page')) listTop = document.scrollingElement.scrollTop; }, true);
addEventListener('hashchange', async () => { const p = pend, id = cur?.id; pend = {}; clearTimeout(bt); clearTimeout(mt); if (id && Object.keys(p).length) await api('/items/' + encodeURIComponent(id), 'PATCH', p).catch(x => toast(x.message)); route(); }); route();

// 열어 둔 창으로 돌아왔을 때 새 화면이 나와 있으면 한 번 새로 연다. 글을 쓰거나 창을 띄운 중이면 다음에 돌아올 때 한다.
async function freshen() {
  if (document.hidden || !window.UI_VER) return;
  const v = await fetch('data/version.json', { cache: 'no-store' }).then(r => r.json()).then(j => j.v).catch(() => null);
  if (!v || v === window.UI_VER || sessionStorage.getItem('ui') === v || document.querySelector('dialog[open]') || document.activeElement?.matches('input,textarea,select')) return;
  sessionStorage.setItem('ui', v); location.reload();
}
document.addEventListener('visibilitychange', freshen); addEventListener('focus', freshen); freshen();
