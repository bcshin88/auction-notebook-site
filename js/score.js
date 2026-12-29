import { analyze, takeoverAt, taxesOf } from './rights.js';
import { estimate, oddUse } from './market.js';
import { ISSUES } from './knowledge.js';
import { bidInput, bidCap, cost, maxPrice, goalTarget } from './cost.js';
import { houseOf } from './seoul.js';
import { eok } from './util.js';

// 등급은 확인된 사실로만 정한다. 자료가 없는 항목은 감점하지 않는 대신, 모르는 것이 큰 물건은 점수에 상한을 두고 '확인할 일'로 보여 준다.
export const GRADES = ['검토 가능', '확인 필요', '아직 비쌈', '위험', '정보 부족'];
// 이름을 바꾸기 전에 저장한 기록과 거르기 조건도 새 이름으로 읽는다.
const WAS = { '입찰 검토 가능': '검토 가능', 조건부: '확인 필요', '가격 대기': '아직 비쌈', '판단 보류': '정보 부족' };
export const gradeNow = g => WAS[g] || g;
export const GRADE_NOTE = {
  '검토 가능': '떠안을 돈을 모두 더해도 같은 건물 실거래보다 싸고, 자료에서 더 풀어야 할 의문이 없습니다.', '확인 필요': '보증금을 가장 많이 떠안는 경우까지 쳐도 지금 값은 괜찮습니다. 등기부 확인처럼 남은 일이 풀리면 결론이 납니다.',
  '아직 비쌈': '떠안을 돈과 비용(투자로 보면 남길 차익까지)을 더하면 시세보다 나을 것이 없습니다. 얼마나 더 내려야 하는지 함께 적습니다.', 위험: '떠안을 권리나 돈이 자료로 확인됐거나, 신고된 전세 계약으로 보아 그럴 가능성이 큽니다. 값이 더 내려와도 풀리지 않습니다.', '정보 부족': '견줄 시세가 없거나, 감정가와 주변 시세가 엇갈리거나, 떠안을 보증금을 모르거나, 값이 지나치게 낮은데 이유를 모르거나, 아직 모르는 사실 하나에 따라 결론이 뒤집힙니다. 무엇이 모자란지 등급 옆에 적고, 점수는 내지 않습니다.',
};
// 점수 상한: 모르는 것이 큰 물건이 맨 위로 올라오지 않게 한다. 상한 아래 20점 구간으로 고르게 눌러 물건끼리의 순서는 지킨다.
export const LIMITS = { danger: [30, '위험이 확인됨'], half: [55, '감정가의 절반 아래로 내려온 이유를 모름'], appraisal: [60, '실거래 시세가 없어 감정가와 비교함'], noReg: [60, '등기 권리를 확인하지 못함'], rent: [60, '먼저 전입한 사람의 보증금을 모름'], guess: [70, '보증금을 전월세 신고로 짐작함'], solo: [60, '감정가가 없어 주변 시세로만 추정함'], thin: [75, '같은 건물 거래가 1건뿐이고 감정가와 차이가 큼'], backed: [70, '같은 건물의 실거래가 없어 감정가와 비교함'], near: [75, '같은 건물의 실거래가 없음'], old: [85, '같은 건물의 1년 안 실거래가 없음'] };
export const softCap = (score, max) => score <= max - 20 ? score : Math.round(max - 20 + (score - max + 20) * 20 / (120 - max));
export const TOO_LOW = 0.3, MANY_FAILS = 6;
// 확인할 일: 무엇을 어디에서 보면 되는지
const TODO = {
  guess: ['짐작한 보증금이 맞는지 확인', '공매재산명세서의 임대차 칸을 보거나, 온비드 물건 화면의 담당자에게 임차보증금을 물어봅니다.'],
  resident: ['먼저 전입한 사람이 임차인인지 확인', '온비드 물건 화면의 담당자나 관리사무소에 물어보고, 주민센터에서 전입세대확인서를 뗍니다.'],
  claim: ['임차인이 배분(배당)을 요구했는지 확인', '배분요구 종기가 지나면 공매재산명세서에 나옵니다. 요구했으면 낙찰가에서 먼저 받는 만큼 떠안을 돈이 줄어듭니다.'],
  tenantShort: ['임차보증금이 얼마인지 확인', '공매재산명세서나 매각물건명세서의 임대차 칸을 봅니다.'],
  general: ['공고문에서 남는 권리와 명도 조건 확인', '파는 기관에 등기 권리를 지워 주는지, 집을 비워 주는지 묻습니다.'],
  surface: ['지상권의 목적 확인', '토지 등기부에서 지하철·전선 같은 지하 시설용인지 봅니다.'], keepRights: ['매각 뒤 남는 권리 확인', '토지 등기부에서 설정 목적과 범위를 봅니다.'],
  tie: ['같은 날 설정된 권리의 접수번호 확인', '등기부에서 접수번호가 빠른 쪽이 앞섭니다.'], etc: ['성격을 모르는 권리 확인', '등기부에서 등기 목적을 봅니다.'], laterInj: ['가처분의 목적 확인', '건물 철거나 소유권을 다투는 가처분이면 피하세요.'],
  leaseReg: ['임차권등기의 보증금 확인', '보증금이 모두 배당되는지 봅니다.'], use: ['주거용이 맞는지 확인', '건축물대장의 용도를 봅니다.'], spec: ['매각물건명세서에서 권리 이슈 확인', '아래 이슈 칸에 표시하면 바로 다시 계산합니다.'],
  violation: ['위반 내용과 이행강제금 확인', '정부24 건축물대장과 구청 건축과에서 봅니다. 대출이 막힐 수 있습니다.'], landReg: ['토지 별도등기 내용 확인', '토지 등기부를 따로 뗍니다.'], landRight: ['대지권 미등기 이유 확인', '감정평가서에 땅값이 들어 있는지 봅니다.'], fees: ['체납 관리비 금액 확인', '관리사무소에 공용부분 체납액을 묻습니다.'],
  why: ['값이 이렇게 내려온 이유 확인', '온비드 담당자에게 묻고, 전입세대확인서와 감정평가서의 사진, 현장 상태(누수·반지하·불법 증축)를 봅니다.'],
  price: ['실제 시세 확인', '네이버 부동산의 매물 가격이나 가까운 중개사무소 두 곳에 물어본 금액을 넣으면 그 값으로 다시 계산합니다.'],
  offi: ['전입신고를 할 수 있는지 확인', '업무용으로만 쓰는 오피스텔이 있습니다. 관리사무소와 건축물대장에서 확인합니다.'], special: ['공고에 적힌 특별 조건 확인', '공매공고문이나 매각물건명세서 비고란을 끝까지 읽습니다.'],
  taxFirst: ['임차인보다 먼저 배분될 세금이 얼마인지 확인', '공매 담당자에게 세금의 법정기일이 임차인의 확정일자보다 빠른지 묻습니다. 늦으면 임차인이 먼저 받아 떠안을 돈이 줄어듭니다.'],
  noDate: ['임차인이 언제 전입했는지 확인', '주민센터에서 전입세대확인서를 떼거나 온비드 담당자에게 묻습니다. 기준일보다 빠르면 보증금을 떠안습니다.'], struck: ['말소된 전입자가 맞는지 확인', '전입세대확인서를 새로 떼어 지금도 올라 있는지 봅니다.'],
  small: ['소액임차인이 배분을 요구했는지 확인', '배분요구 종기까지 요구하고 그날까지 살고 있어야 먼저 받습니다. 온비드 담당자에게 묻습니다.'], noReg: ['등기부를 떼어 남는 권리 확인', '인터넷등기소에서 집합건물 등기부를 떼고, 파는 기관에 권리를 모두 지워 주는지 묻습니다.'],
  waiver: ['보증기관의 확약이 지금도 유효한지 확인', '공고에 적힌 보증기관에 전화해, 넘겨받은 금액이 보증금 전액인지, 못 받은 돈을 낙찰자에게 청구하지 않고 임차권등기를 지워 주는지 묻습니다.'],
  redev: ['정비사업 단계와 입주권 자격 확인', '구청 정비사업 담당 부서나 조합에 지금 단계, 분양받을 자격을 넘겨받을 수 있는지, 추가 분담금을 묻습니다.'],
  vat: ['부가가치세가 얼마인지 확인', '공고에 부가가치세를 따로 낸다고 적혀 있습니다. 파는 기관에 금액을 묻고 비용의 기타 칸에 넣습니다. 건물값의 10%라 큰돈입니다.'],
  under1: ['침수 이력과 습기 확인', '구청 치수과나 이웃에게 침수된 적이 있는지 묻고, 비 온 뒤에 현장을 봅니다. 대출이 덜 나오기도 합니다.'],
  occupant: ['점유자가 누구인지 확인', '전입세대확인서와 현장에서 확인합니다.'], oldOwner: ['전 소유자 가압류 인수 조건 확인', '매각물건명세서를 봅니다.'], jeonseBase: ['전세권자의 전입신고 여부 확인', '전입했다면 못 받은 보증금을 떠안을 수 있습니다.'],
};

// 기관 설명에서 임차보증금 금액이 적힌 문장과 바로 아래 딸린 줄
export const leaseText = i => (String(i.extra || '').match(/[^\n]*보증금[^\n]{0,15}\d[\d,]{5,}[^\n]*(?:\n\s*-[^\n]*)?/)?.[0] || '').replace(/^\s*\d+\.\s*/, '').replace(/\s+/g, ' ').trim();

// 감정가와 주변 시세가 엇갈려도 높은 쪽인 감정가로 쳐서 남지 않으면, 어느 쪽이 맞든 비싼 물건이다. 등기나 보증금을 몰라도 결론은 같다.
function dearBoth(item, a, m) {
  const price = Number(item.minPrice), top = Number(item.appraisal), n = m.farEst || (m.how === 'near' ? m.est : null); if (!price || !top || m.over || m.est && !n || n > top) return null;
  const cap = v => { const b = bidInput(item); return maxPrice(b, item.area, v - Math.round(v * Math.max(0, Number(b.target) || 0) / 100), p => takeoverAt(a.burdens, p, taxesOf(item)).lo) || 0; };
  return cap(top) >= price || n && m.how === 'near' && !(n < top * 0.7 && price > n) ? null : { near: n || null, cap: n ? cap(n) : cap(top) };
}

// 보증금이 공개되지 않은 사람에게, 전입한 무렵 같은 건물 같은 층에서 신고된 계약의 보증금을 넣는다. 한 집에는 한 번만 넣는다.
// 보증금을 이미 아는 집 42건으로 맞혀 보니 36건은 금액이 같았고, 한 건을 빼면 나머지도 15% 안쪽으로 달랐다(2026-12-28).
function guessRent(item, today) {
  if (item.ownerUse || item.cleared?.resident || !item.leases?.some(l => l.deposit)) return item;
  let done = false; const who = analyze(item, today).tenants;
  const tenants = (item.tenants || []).map((t, n) => { const l = !done && t.deposit == null && who[n]?.power && !t.waiver && item.leases.find(x => x.deposit && x.moveIn === t.moveIn); if (!l) return t; done = true; return { ...t, kind: t.kind === '전입자' ? '임차인' : t.kind, deposit: l.deposit, guess: l }; });
  return done ? { ...item, tenants } : item;
}

export function evaluate(raw, trades, today) {
  const item = guessRent(raw, today), a = analyze(item, today), m0 = estimate(item, trades, today, item.manualPrice), both = dearBoth(item, a, m0), flags = item.flags || {}, found = item.found || {};
  // 비싼 것이 분명하면 너그러운 쪽인 감정가를 기준으로 '적어도 얼마'를 말한다.
  const m = both && m0.how === 'near' ? { ...m0, est: null, how: null, level: null, basis: '', confidence: '없음', n: 0, err: null, low: null, high: null, farEst: m0.est, nearbyEst: null, far: true } : m0;
  const issues = [...a.issues], missing = [...a.missing], onbid = item.source === 'onbid', noticeRead = onbid && !!item.detailAt;
  for (const i of ISSUES) if (i.flag && flags[i.key] === 'yes') issues.push({ level: i.level, code: i.key, text: `${i.label}: ${found[i.key] ? `공고 문구 "${found[i.key]}"` : i.short}` });
  const guess = a.tenants.find(t => t.guess)?.guess, whose = guess ? '전월세 신고로 짐작한 임차인의 보증금' : '먼저 들어온 임차인의 보증금';
  if (guess) issues.push({ level: 'check', code: 'guess', text: `보증금이 공개되지 않아, 전입한 무렵 같은 층에서 신고된 계약(${guess.date.replaceAll('-', '.')}, 보증금 ${eok(guess.deposit)} 원${guess.monthly ? `, 월세 ${eok(guess.monthly)} 원` : ''})으로 짐작했습니다.` });
  const odd = item.useNote ? `${item.useNote} 건축물대장에서 용도를 확인하세요.` : oddUse(item), house = houseOf(item); if (odd) issues.push({ level: 'check', code: 'use', text: odd });
  // 전입 기록을 받아 보고 없는 것과, 아직 받지 못한 것은 다르다.
  if (house === 'offi' && !(item.tenants || []).some(t => t.moveIn)) issues.push({ level: 'check', code: 'offi', text: item.noTenants ? '전입한 기록이 없는 오피스텔입니다. 전입신고를 막는 건물이면 살 집으로 쓰기 어렵습니다.' : '전입한 사람이 있는지는 자료를 받지 못했습니다. 전입신고를 막는 오피스텔이면 살 집으로 쓰기 어렵습니다.' });
  // 등기 요약이 없는 물건도 감정평가서의 이용 상태에는 전입한 사람이 적혀 있기도 하다. 전세를 넘겨받는 조건이면 보증금을 이미 안다.
  const living = a.general && !a.tenants.length && !item.keptLease && !item.ownerUse && !issues.some(i => i.code === 'resident') && String(item.usage || '').match(/전입세대[^:)]{0,12}있음[^)]{0,60}|임차인\s*(?:거주|점유)[^)]{0,40}/)?.[0];
  if (living) issues.push({ level: 'check', code: 'resident', text: `감정평가서에 "${living.trim()}"이라고 적혀 있습니다. 임차인이면 보증금을 떠안을 수 있습니다.` });
  if (item.vat) issues.push({ level: 'check', code: 'vat', text: '공고에 낙찰가 말고 부가가치세를 따로 낸다고 적혀 있습니다. 금액이 적혀 있지 않아 비용에 넣지 못했습니다.' });
  const open = ISSUES.filter(i => i.flag && i.critical && !flags[i.key]);
  if (open.length && !noticeRead) issues.push({ level: 'check', code: 'spec', text: `매각물건명세서에서 볼 이슈 ${open.length}개가 아직 표시되지 않았습니다.` });
  if (!item.minPrice) missing.push('최저가');

  if (item.under) issues.push({ level: 'check', code: 'under1', text: '지하층입니다. 같은 건물의 지상층보다 싸게 거래되고, 침수와 습기를 확인해야 합니다.' });

  // 기준 시세: 실거래 추정값이 없으면 감정평가액을 대신 쓰고 그렇게 밝힌다.
  const ref = m.est || Number(item.appraisal) || null, refKind = m.level === 'manual' ? '직접 넣은 시세' : m.how === 'near' ? '주변 시세' : m.est ? '추정 시세' : ref ? '감정가' : null, E = n => `${eok(n)} 원`;
  const cleared = item.cleared || {}, taxes = cleared.taxFirst ? 0 : taxesOf(item), fees = Number(item.unpaidFees) || 0, price = Number(item.minPrice) || null, take = price ? takeoverAt(a.burdens, price, taxes) : { lo: 0, hi: 0 };
  const total = price ? price + take.lo + fees : null, totalMax = price ? price + take.hi + fees : null;
  // 지분만 파는 물건은 집 한 채의 시세와 견주지 않는다. 견주면 싸 보인다.
  const share = flags.share === 'yes', live = item.goal === 'live', want = goalTarget(item) / 100;
  const gap = ref && total && !share ? 1 - total / ref : null, gapMin = ref && totalMax && !share ? 1 - totalMax / ref : null, P = n => `${Math.round(Math.abs(n) * 100)}%`;
  const noReg = a.general && !a.rights.length && !cleared.noReg;                      // 기관이 직접 파는 물건은 온비드가 등기 요약을 주지 않는다
  const sunk = a.burdens.reduce((s, b) => s + b.deposit, 0);        // 떠안거나 낙찰가에서 나갈 보증금 합
  // 먼저 들어온 임차인의 보증금은 낙찰가에서 나가거나 산 사람이 떠안는다. 그래서 총액이 보증금 아래로 내려가지 않고, 유찰을 기다려도 싸지지 않는다.
  // 주변 시세는 많이 틀리므로, 감정가가 더 높으면 그쪽과 견주어도 남지 않을 때만 위험으로 본다.
  const bar = m.how === 'near' ? Math.max(ref, Number(item.appraisal) || 0) : ref, barKind = bar > ref ? '감정가' : refKind;
  const dead = ref && price && sunk > 0 && gapMin < 0 && !maxPrice(bidInput({ ...item, bid: { ...item.bid, target: want * 100 } }), item.area, bar * (1 - want), p => takeoverAt(a.burdens, p, taxes).lo);
  if (ref && sunk >= bar) issues.push({ level: 'danger', code: 'under', text: `${whose}(${E(sunk)})만으로 ${barKind}를 넘습니다. 얼마에 낙찰받아도 시세보다 비싸집니다.` });
  else if (dead) issues.push({ level: 'danger', code: 'under', text: `${whose}(${E(sunk)})이 ${barKind}(${E(bar)})의 ${Math.round(sunk / bar * 100)}%입니다. 이 돈은 낙찰가에서 나가거나 산 사람이 떠안아서, 값이 더 내려와도 세금과 비용을 ${live ? '더하면 시세보다 비쌉니다' : '빼면 남지 않습니다'}.` });
  // 떠안을 보증금을 더해 감정가의 절반을 넘으면 값이 내려간 이유를 아는 것이다. 아니면 남들이 피한 이유를 찾을 때까지 추천하지 않는다.
  const ratio = price && ref ? price / ref : null, off = price ? price / (item.appraisal || ref) : null, fails = item.failCount || 0, explained = take.hi > 0 && price + take.hi >= ref * 0.5, blindRent = a.tenants.some(t => t.power && t.deposit == null && !t.waiver);
  // 시세에 가까운 값이면 여러 번 유찰된 것은 비싸서일 뿐이라 이유를 따로 묻지 않는다.
  const tooLow = ratio != null && !explained && (ratio <= TOO_LOW || (fails >= MANY_FAILS && ratio < 0.7)), belowHalf = ratio != null && !explained && !tooLow && ratio < 0.5;
  if (tooLow || belowHalf) issues.push({ level: 'check', code: 'why', text: `${fails ? `${fails}번 유찰되어 ` : ''}${item.appraisal ? '감정가' : refKind}의 ${Math.max(1, Math.round(off * 100))}%까지 내려왔는데 ${flags.violation === 'yes' ? '위반건축물이라는 것 말고는 ' : ''}이유가 자료에 없습니다. ${blindRent ? '먼저 전입한 사람의 보증금 때문일 수 있습니다.' : '다른 사람들이 피한 이유가 있을 수 있습니다.'}` });
  // 주변 시세가 감정가보다 높으면 낮은 쪽인 감정가를 기준으로 쓴다. 거래가 1건이면 감정가와 비슷할 때만 믿는다.
  const backed = !m.est && !!m.over, thin = m.how === 'same' && m.n === 1 && !m.agree, spread = m.err ? m.err[1] / 100 : 0;
  // 주변 시세와 감정가가 크게 어긋나고 최저가가 그 사이에 있으면 비싼지 싼지 말할 수 없다.
  const mixed = m.how === 'near' && !!item.appraisal && m.est < item.appraisal * 0.7 && price > m.est && price <= item.appraisal * 1.02;
  const priceNote = !price || !ref || share ? '' : both?.near ? `감정가와 견줬습니다. 주변 비슷한 집의 시세는 ${E(both.near)}으로 더 낮습니다.` : m.far ? `주변 비슷한 집의 시세(${E(m.farEst)})가 최저가의 절반도 안 됩니다. 감정가와 주변 시세 가운데 하나는 이 집과 맞지 않습니다.` : backed ? `같은 건물의 1년 안 거래가 없어 감정가와 견줬습니다. ${m.over.how === 'near' ? '주변 비슷한 집의 시세는' : `${m.over.basis}으로 낸 이 집의 값은`} ${E(m.over.est)}으로 더 높지만 낮은 쪽을 기준으로 씁니다.`
    : !m.est ? '비교할 실거래가 없어 감정가와 견줬습니다. 실제 시세는 감정가보다 낮을 수 있습니다.'
    : thin ? `같은 건물의 거래가 1건뿐이고 ${item.appraisal ? '감정가와 차이가 큽니다' : '감정가가 없습니다'}. 실제 시세를 한 번 더 확인하세요.`
    : m.how === 'near' ? `같은 건물의 거래가 없어 ${m.basis}으로 추정했습니다. 이 방법은 보통 ${m.err[0]}% 틀리고, 열에 둘은 ${m.err[1]}% 넘게 틀립니다.`
    : m.err && gapMin >= 0.03 && gapMin < spread ? `${take.hi > take.lo ? '보증금을 많이 떠안으면 ' : ''}시세보다 싼 폭이 ${P(gapMin)}인데, 시세 추정도 그만큼 틀릴 수 있습니다(${m.basis}, 열에 둘은 ${m.err[1]}% 넘게 틀림).` : '';
  // 배분을 요구했더라도 남는 돈을 숫자로 적는다. '크게 줄어든다'고만 하면 괜찮은 집처럼 읽힌다.
  for (const x of issues) if (x.code === 'claim' && take.lo > 0) x.text += ` 최저가에 낙찰받으면 배분(배당)을 요구했더라도 ${E(take.lo)}은 떠안습니다.`;
  if (priceNote) issues.push({ level: 'check', code: 'price', text: priceNote });
  if (noReg) issues.push({ level: 'check', code: 'noReg', text: '온비드가 등기 요약을 주지 않는 물건입니다. 등기부를 떼기 전에는 남는 권리가 있는지 모릅니다.' });
  // 공매는 세금이 임차인보다 먼저 배분될 수 있다. 청구액이 공개되기 전에는 보증금 전액을 떠안는 경우까지 본다.
  if (take.hi > take.lo && a.burdens.some(b => b.mode === 'claim')) issues.push({ level: 'check', code: 'taxFirst', soft: gapMin >= 0.03, text: `${taxes < 0 ? '세금 청구액이 아직 공개되지 않았습니다. ' : ''}세금이 임차인보다 먼저 배분되면 떠안을 보증금이 ${E(take.lo)}에서 ${E(take.hi)}까지 늘어납니다.` });
  // 조사원이 아무도 만나지 못한 집은 누가 사는지 서류로만 안다.
  if (/폐문|부재/.test(item.survey || '') && !item.vacant && !issues.some(i => ['resident', 'occupant', 'noDate', 'struck'].includes(i.code))) issues.push({ level: 'check', code: 'occupant', soft: true, text: '조사원이 찾아갔지만 아무도 만나지 못했습니다(폐문부재). 서류에 없는 사람이 살고 있을 수 있습니다.' });
  // 사용자가 직접 확인했다고 누른 일은 다시 묻지 않는다. soft는 결론을 바꾸지 않지만 입찰 전에 볼 일이다.
  const danger = issues.filter(i => i.level === 'danger'), costly = issues.filter(i => i.level === 'cost'), open1 = issues.filter(i => i.level === 'check' && !cleared[i.code]), check = open1.filter(i => !i.soft);

  // 점수: 자료가 있는 항목만 100점으로 환산한다.
  let rights = null;
  if (danger.length) rights = 0;
  else if (a.base || (a.general && cleared.noReg)) rights = Math.max(5, 45 - (costly.length ? 15 : 0) - (take.hi > 0 && !costly.length ? 10 : 0) - [...new Set(check.map(c => c.code))].reduce((s, c) => s + ({ resident: 12, claim: 12, tenantShort: 12, noDate: 12, general: 12, spec: 12, why: 10, violation: 10, landReg: 8, landRight: 8, waiver: 8, price: 0, taxFirst: 5, vat: 0, redev: 0 }[c] ?? 5), 0));
  // 가격 점수는 시세 근거가 약할수록 덜 준다.
  const mid = gap == null ? null : (gap + gapMin) / 2, trust = !m.est ? (backed ? 0.7 : 0.5) : ['old', 'bldg', 'near'].includes(m.how) || thin ? 0.8 : 1, pricePart = mid == null || m.far && !both ? null : Math.round(Math.max(0, Math.min(1, (mid + 0.05) / 0.3)) * 40 * trust);
  let handling = null;
  if (item.noTenants || a.tenants.length) {
    handling = 15; if (item.vacant) handling += 0; else if (a.tenants.length) handling -= 4;
    if (a.tenants.some(t => t.power === false && t.claim !== 'yes')) handling -= 3;
    if (onbid) handling -= 3;                                       // 공매에는 인도명령이 없다
    for (const k of ['fees', 'violation', 'resale']) if (flags[k] === 'yes') handling -= 2;
    handling = Math.max(0, handling);
  }
  const parts = [{ key: '권리', got: rights, max: 45 }, { key: '가격', got: pricePart, max: 40, trust }, { key: '명도·상태', got: handling, max: 15 }], known = parts.filter(p => p.got != null);
  let score = known.length ? Math.round(known.reduce((s, p) => s + p.got, 0) / known.reduce((s, p) => s + p.max, 0) * 100) : 0;
  // 전입한 사람이 있다고만 알려진 집도 보증금을 모르는 집이다. 0원이라고 적으면 안 된다.
  const unknownRent = !cleared.resident && (!!living || blindRent || issues.some(i => i.code === 'resident') || a.tenants.some(t => t.kind !== '전입자' && !t.moveIn)) && !cleared.noDate;
  const limit = Object.entries({ danger: danger.length, half: belowHalf && !cleared.why, appraisal: ref && !m.est && !backed, noReg, rent: unknownRent, guess: !!guess && !cleared.guess, solo: m.how === 'near' && !item.appraisal, thin, backed, near: m.how === 'near', old: ['old', 'bldg'].includes(m.how) }).filter(([, on]) => on).map(([k]) => LIMITS[k]).sort((x, y) => x[0] - y[0])[0] || null;
  const eased = limit ? (danger.length ? Math.min(score, limit[0]) : softCap(score, limit[0])) : score, capped = eased < score ? { max: limit[0], why: limit[1], was: score } : null; score = eased;

  // 무엇을 보고 판단했는지. 자료 확인율은 이 줄들의 평균이다.
  const S = (label, v, text) => ({ label, v, text });
  const sources = [
    S('시세', m.est ? (m.level === 'near' || thin ? 0.5 : 1) : backed ? 0.5 : 0, m.est ? m.basis : backed ? '같은 건물 거래가 없어, 주변 시세보다 낮은 감정가를 기준으로 썼습니다.' : ref ? '비교할 실거래가가 없어 감정가를 기준으로 썼습니다.' : '없음'),
    S('감정평가', item.appraisal ? 1 : 0, item.appraisal ? [item.appraisalOrg, item.appraisalDate && `${item.appraisalDate} 기준`].filter(Boolean).join(' · ') || '감정가만 있음' : '없음'),
    S('등기 권리', a.rights.length ? (a.base ? 1 : 0.5) : 0, a.rights.length ? `${onbid ? '온비드 등기 요약' : '입력한 권리'} ${a.rights.length}건` : a.general ? '직접 매각 물건이라 온비드가 등기 요약을 주지 않습니다.' : '없음'),
    S('임차인·전입', item.noTenants || a.tenants.length ? (a.tenants.some(t => t.power === null || (t.power && t.deposit == null && !t.waiver)) && !cleared.resident ? 0.5 : 1) : 0, item.vacant ? '빈집으로 적혀 있음' : a.tenants.length ? `${a.tenants.length}세대` : item.noTenants ? '전입·임차인 없음' : '없음'),
    S('현황조사', item.survey ? 1 : 0, item.survey ? `조사원 방문 기록${item.surveyDate ? ` · ${item.surveyDate}` : ''}` : '아직 공개되지 않음'),
    S('공고 유의사항', noticeRead && item.caution ? 1 : noticeRead ? 0.5 : open.length ? 0 : 1, noticeRead ? (item.caution ? '공고문을 읽어 이슈를 표시했습니다.' : '공고에 적힌 유의사항이 없습니다.') : open.length ? '매각물건명세서를 보고 표시해야 합니다.' : '이슈를 모두 표시했습니다.'),
  ];
  const coverage = Math.round(sources.reduce((s, x) => s + x.v, 0) / sources.length * 100);

  // 값을 견줄 근거가 하나뿐인데 등기도 모르거나, 근거끼리 두 배 넘게 어긋나는 물건(blind)은 비싸 보여도 판단하지 않는다.
  const blind = !both && (!!m.far || ((noReg || unknownRent) && !m.est && !backed));
  const promise = /우선하는\s*가등기|가등기\s*말소\s*협조/.test(found.special || '') && !cleared.special;
  // 결론을 낼 수 없는 물건은 이유를 하나로 적고, 상한가도 내지 않는다.
  const hold = danger.length ? '' : item.bulk ? '여러 채를 한꺼번에 파는 물건입니다. 한 채 값으로 견줄 수 없습니다. 따로 살 수 있는지 파는 기관에 물어보세요.'
    : onbid && !item.detailAt ? '등기 권리와 임차인 자료를 아직 받지 못했습니다. 다음 갱신 때 저절로 받아 다시 계산합니다.'
    : !price || !ref ? (m.far ? `주변 비슷한 집은 ${E(m.farEst)}인데 최저가가 그 두 배를 넘습니다. 감정가가 없어 왜 비싼지 알 수 없습니다. 매물 가격을 직접 넣으면 계산합니다.` : a.general && !ref ? '기관이 직접 파는 물건이라 온비드에 감정가와 등기 정보가 없고, 비교할 실거래도 없습니다. 시세를 직접 넣으면 계산합니다.' : '최저가나 비교할 가격이 없습니다.')
    : !a.rights.length && !a.general ? '등기 권리가 없어 떠안을 것이 있는지 판단할 수 없습니다.'
    : m.far && !both ? `주변 비슷한 집은 ${E(m.farEst)}인데 최저가가 그 두 배를 넘습니다. 감정가와 주변 시세 가운데 하나는 이 집과 맞지 않습니다. 매물 가격을 직접 넣으면 계산합니다.`
    : promise ? `공고에 "${found.special}"라고 적혀 있습니다. 가등기를 지워 준다는 말이 약속뿐이라, 권리자나 파는 기관에서 서면으로 받기 전에는 판단하지 않습니다.`
    : blind && !noReg ? '임차인의 보증금을 모르고 견줄 실거래도 없습니다. 감정가 하나로는 싸다고 말할 수 없어 판단하지 않습니다. 보증금을 확인하고 시세를 직접 넣으면 계산합니다.'
    : blind ? '등기도 실거래 시세도 확인할 수 없습니다. 감정가 하나로는 싸다고 말할 수 없어 판단하지 않습니다. 시세를 직접 넣으면 계산합니다.'
    : mixed ? `${price < item.appraisal * 0.995 ? `감정가보다는 ${P(1 - price / item.appraisal)} 싸지만` : '감정가와는 비슷하지만'} 주변 시세보다는 ${P(gap)} 비쌉니다. 같은 건물 거래가 없어 어느 쪽이 맞는지 모릅니다. 매물 가격을 직접 넣으면 계산합니다.`
    : tooLow && !cleared.why ? check.find(c => c.code === 'why').text : '';
  // 보증기관의 확약이 깨졌을 때: 확약이 없는 임차인으로 다시 계산한다.
  const promised = cleared.waiver ? [] : a.tenants.filter(t => t.waiver && t.power), broken = !promised.length || !price ? null : (L => { const t = takeoverAt(L, price, taxes), all = price + t.hi + fees; return { burdens: L, hi: t.hi, total: all, gap: ref ? 1 - all / ref : null, blind: promised.some(t => t.deposit == null) }; })(analyze({ ...item, tenants: item.tenants.map(t => ({ ...t, waiver: false })) }, today).burdens);
  const lack = !hold ? '' : item.bulk ? '여러 채' : onbid && !item.detailAt ? '받는 중' : !price || !ref ? '시세' : !a.rights.length && !a.general ? '등기' : m.far && !both ? '시세' : promise ? '가등기' : blind ? (noReg ? '등기·시세' : '보증금') : mixed ? '시세' : '내린 이유';
  const cap = bidCap(bidInput(item), item.area, { ref, refKind, burdens: a.burdens, taxes, issues, minPrice: price, hold });
  const rounds = (item.rounds || []).filter(r => r.end >= today && r.end >= (item.saleDate || today) && !(price && r.end === item.saleDate && r.price > price)).map(r => ({ ...r, ok: !!cap.price && r.price <= Math.min(cap.price, both ? both.cap : Infinity) }));
  const wait = rounds.find(r => r.ok) || null, last = rounds.at(-1), md = d => d.slice(5).replace('-', '.');
  // 값이 내려가면 임차인이 배당에서 덜 받아 떠안을 돈이 그만큼 늘어나는 물건이 있다.
  const flat = !!last && last.price < price * 0.9 && take.hi > 0 && last.price + takeoverAt(a.burdens, last.price, taxes).hi > (price + take.hi) * 0.97;
  // 값이 맞는 회차를 알려도 남은 확인이 끝난 것은 아니다. 가장 먼저 할 일을 함께 적는다.
  const first = check.find(c => c.code !== 'price' && TODO[c.code]) || check.find(c => TODO[c.code]);
  const later = wait ? `${md(wait.end)} 마감 회차(${E(wait.price)})부터 값이 맞습니다.${first ? ` 먼저 할 일: ${TODO[first.code][0]}.` : ''}` : flat ? '값이 내려가도 임차인이 덜 받는 만큼 떠안을 돈이 늘어, 기다려도 싸지지 않습니다.' : cap.price && last && last.price < price && last.price > cap.price ? `이번 일정의 마지막 회차(${md(last.end)})도 상한가보다 높아, 이번 일정에서는 살 값이 나오지 않습니다.` : '';
  // 보증금을 모를 때: 이 금액까지는 떠안아도 기준 시세를 넘지 않는다.
  const costOf = t => cost({ ...bidInput(item), price, takeover: t }, item.area), left = unknownRent && ref && price ? ref - costOf(0).total : null;
  const bear = left == null ? null : left > 0 ? Math.max(0, Math.round((left - costOf(left).tax + costOf(0).tax) / 1e5) * 1e5) : 0;
  const side = both?.near ? `주변 비슷한 집은 ${E(both.near)}으로 더 낮아, 어느 쪽으로 봐도 비쌉니다. ` : '';
  const than = refKind === '감정가' ? '감정가' : refKind;
  let grade, reason, split = '';
  if (danger.length) { grade = '위험'; reason = danger[0].text; }
  else if (hold) { grade = '정보 부족'; reason = hold; }
  else if (gap < 0.03) { grade = '아직 비쌈'; reason = `${take.lo ? '떠안을 보증금까지 더하면 ' : ''}${than}${gap >= 0.005 ? `보다 ${P(gap)}만 쌉니다` : gap > -0.005 ? '와 같은 값입니다' : `보다 ${P(gap)} 비쌉니다`}. ${side}${later || (live ? '지금 가격으로는 일반 매매로 사는 것보다 나을 것이 없습니다.' : '지금 가격으로는 남는 것이 없습니다.')}`; }
  else if (cap.state === 'none' || (cap.best && cap.best < price)) { grade = '아직 비쌈'; reason = `${than}보다 ${P(gap)} 싸지만 세금과 비용${want ? ', 목표 차익을 빼면 남지 않습니다' : '까지 더하면 나을 것이 없습니다'}. ${side}${later}`.trim(); }
  // 소유자 쪽 전입으로 적힌 집과 전세를 넘겨받는 집은 보증금을 짐작할 수 있어 여기서 멈추지 않는다.
  else if (unknownRent && !item.ownerUse && !item.keptLease) { grade = '정보 부족'; split = 'rent'; const c = check.find(x => ['resident', 'noDate', 'claim', 'tenantShort'].includes(x.code)); reason = `${c ? `${c.text} ` : ''}떠안을 보증금이 ${E(bear)}을 넘으면 ${than}보다 비싸집니다.`; }
  else if (gapMin < 0) { grade = '정보 부족'; split = a.burdens.some(b => b.mode === 'maybe') ? 'claim' : 'tax'; reason = `${split === 'claim' ? '임차인이 배분(배당)을 요구했는지' : `임차인보다 먼저 나갈 세금이 얼마인지${taxes < 0 ? '(아직 공개되지 않음)' : ''}`}에 따라 떠안을 보증금이 ${take.lo ? `${eok(take.lo)}에서 ${E(take.hi)}까지 갈립니다` : `없을 수도, ${E(take.hi)}까지 늘 수도 있습니다`}. 적게 떠안으면 ${than}보다 ${P(gap)} 싸고, 많이 떠안으면 ${P(gapMin)} 비쌉니다. 이것을 확인하기 전에는 결론을 내지 않습니다.`; }
  // 많이 떠안으면 상한가가 최저가 아래로 내려가는 집은 값이 맞는지부터 모르는 것이다.
  else if (cap.state === 'ok' && !(cap.low >= price) && take.hi > take.lo) { grade = '정보 부족'; split = a.burdens.some(b => b.mode === 'maybe') ? 'claim' : 'tax'; reason = `${split === 'claim' ? '임차인이 배분(배당)을 요구했는지' : `임차인보다 먼저 나갈 세금이 얼마인지${taxes < 0 ? '(아직 공개되지 않음)' : ''}`}에 따라 결론이 갈립니다. 떠안을 보증금이 ${take.lo ? eok(take.lo) : '없'}${take.lo ? `이면 ${than}보다 ${P(gap)} 싸지만` : `으면 ${than}보다 ${P(gap)} 싸지만`}, ${E(take.hi)}이면 세금과 비용${want ? ', 목표 차익' : ''}까지 쳐서 남는 것이 없습니다.`; }
  else if (check.length || gapMin < 0.03 || (cap.state === 'ok' && !(cap.low >= price))) { grade = '확인 필요'; const c = check.find(x => x.code === 'guess') || check.find(x => ['resident', 'noDate', 'claim', 'tenantShort', 'waiver', 'use', 'why', 'noReg'].includes(x.code)) || check[0]; reason = `${than}보다 ${P(gap) === P(gapMin) ? '' : `${Math.round(gapMin * 100)}~`}${P(gap)} 쌉니다. ${cap.state === 'ok' && !(cap.low >= price) && take.hi > take.lo && c ? '보증금을 많이 떠안으면 비용과 목표 차익을 빼고 남는 것이 없습니다. ' : ''}${take.hi > take.lo && !(cap.low >= price) && !c ? '다만 보증금이 배당에서 얼마나 빠지는지에 따라 달라집니다.' : c?.text || ''}`; }
  else { grade = '검토 가능'; const w = a.tenants.some(t => t.waiver); reason = `${take.hi ? '떠안을 보증금을 모두 더해도' : a.burdens.length ? '먼저 들어온 임차인이 있지만 최저가에 팔려도 보증금을 모두 배당받을 것으로 계산되고,' : w ? '보증기관이 못 받은 보증금을 포기한다고 확약했고,' : '떠안을 권리가 보이지 않고'} ${than}보다 ${P(take.hi ? gapMin : gap)} 쌉니다.`; }

  if (item.keptLease && !hold) reason = `세입자의 전세 보증금 ${E(item.keptLease)}을 넘겨받는 조건입니다. ${reason}`;
  if (flags.violation === 'yes' && !/위반건축물/.test(reason)) reason += ' 공고에 위반건축물이라고 적혀 있습니다.';
  if (grade === '정보 부족') score = null;
  // 배분요구를 언제 어디서 확인하는지. 종기가 지났으면 기다리라고 하지 않는다.
  const claimEnd = item.claimDeadline, until = item.saleDate >= today ? ` ${onbid ? '입찰 마감' : '매각기일'}(${md(item.saleDate)}) 전에 끝내세요.` : '', doc = onbid ? '공매재산명세서는 입찰 시작 7일 전부터 온비드 물건 화면에서 볼 수 있습니다.' : '매각물건명세서는 매각기일 7일 전부터 볼 수 있습니다.';
  const askHow = claimEnd && claimEnd < today ? `배분요구 종기(${md(claimEnd)})가 지났으니 지금 확인할 수 있습니다. ${doc} 보이지 않으면 ${onbid ? '온비드 담당자' : '법원 경매계'}에게 물어보세요.${until}` : `배분요구 종기${claimEnd ? `(${md(claimEnd)})` : ''}가 지나면 알 수 있습니다. ${doc}${until}`;
  const howOf = c => c.code === 'claim' ? `${askHow} 요구했으면 낙찰가에서 먼저 받는 만큼 떠안을 돈이 줄어듭니다.` : c.code === 'small' ? `종기까지 요구하고 그날까지 살고 있어야 먼저 받습니다. ${askHow}` : TODO[c.code][1];
  const todo = [...new Map([...check, ...costly, ...open1.filter(c => c.soft)].filter(c => TODO[c.code]).map((c, n, l) => [c.code, { code: c.code, soft: !!c.soft, title: TODO[c.code][0], how: c.code === 'fees' && item.allFees ? '공고에 전체 체납금을 산 사람이 낸다고 적혀 있습니다. 관리사무소에 공용부분과 전유부분 체납액을 모두 묻습니다.' : howOf(c), text: [...new Set(l.filter(x => x.code === c.code).map(x => x.text))].join(' ') }])).values()];
  const pros = [], cons = [];
  if (gap >= 0.03 && !['위험', '정보 부족'].includes(grade)) pros.push(P(gap) === P(gapMin) ? `${refKind}보다 ${P(gap)} 쌉니다.` : gapMin > 0 ? `떠안을 돈까지 더해도 ${refKind}보다 ${Math.round(gapMin * 100)}~${P(gap)} 쌉니다.` : `보증금을 가장 적게 떠안으면 ${refKind}보다 ${P(gap)} 쌉니다.`);
  if (a.base && !danger.length && !a.burdens.length && !unknownRent && !a.tenants.some(t => t.waiver) && a.rights.every(r => ['소멸', '해당 없음'].includes(r.fate))) pros.push('확인된 등기 권리는 매각으로 모두 지워집니다.');
  if (a.tenants.some(t => t.waiver)) pros.push('보증기관이 못 받은 보증금을 청구하지 않겠다고 확약했습니다.');
  if (item.vacant) pros.push('빈집이라 집을 비우는 부담이 적습니다.'); else if (item.noTenants) pros.push('조사 기록에 전입한 사람이 없습니다.');
  if (a.burdens.length && !take.hi && price) cons.push('임차인이 보증금을 다 받는다는 계산에는 공매 비용과 늦게 들어올 세금이 빠져 있습니다. 여유가 적으면 일부를 떠안을 수 있습니다.');
  if (noReg) cons.push('등기부와 임차인을 확인하지 못했습니다. 문제가 없다는 뜻이 아닙니다.');
  else if (!a.tenants.length && !item.noTenants && price) cons.push('누가 살고 있는지 자료가 없습니다.');
  if (price && ref && !m.est && !share) cons.push('값의 근거가 감정가뿐입니다. 실거래로 확인한 값이 아닙니다.');
  if (item.under) cons.push('지하층입니다.'); if (item.useNote) cons.push(item.useNote);
  if (item.keptLease) cons.push(`세입자 보증금 ${E(item.keptLease)}을 넘겨받는 조건입니다. 잔금은 그만큼 덜 내지만, 계약이 끝나면 돌려줘야 집을 비울 수 있습니다.`);
  if (a.general && /낙찰|매수/.test(item.evictionDuty || '') && !item.vacant) cons.push('집을 비우는 일은 산 사람이 맡는다고 공고에 적혀 있습니다.');
  if (fails >= 2 && item.appraisal && off < 0.95 && !tooLow && !belowHalf && !take.hi && !['위험', '정보 부족'].includes(grade)) pros.push(`${fails}번 유찰되어 감정가의 ${Math.round(off * 100)}%까지 내려왔습니다.`);
  for (const x of check.filter(c => c.code === 'why' || c.code === 'violation')) cons.push(x.text);
  for (const t of a.tenants) if (t.waiver && t.deposit) cons.push(`보증기관의 확약이 적용되지 않으면 보증금 ${E(t.deposit)}을 떠안습니다.`);
  if (living) cons.push('감정평가서에 전입한 세대가 있다고 적혀 있습니다. 임차인인지, 보증금이 얼마인지 모릅니다.');
  for (const x of [...danger, ...costly]) cons.push(x.text);
  const lease = a.general && (item.leaseText || leaseText(item)); if (lease) cons.push(`파는 기관의 설명: "${lease}"`);
  if (take.hi > 0) cons.push(`낙찰가 말고도 보증금 ${take.lo === take.hi ? '' : `${eok(take.lo)}에서 `}${E(take.hi)}을 떠안을 수 있습니다. 이 돈을 돌려줘야 집을 넘겨받습니다.`);
  if (gap != null && gap < 0.03) cons.push(gap < -0.005 ? `${refKind}보다 ${P(gap)} 비쌉니다.` : `${refKind}와 차이가 거의 없습니다.`);
  if (onbid && a.tenants.length) cons.push('공매는 인도명령이 없어, 합의가 안 되면 명도소송을 해야 합니다.');
  if (fails >= 5 && explained) cons.push('여러 번 유찰된 데는 이유가 있습니다. 떠안을 보증금과 권리를 먼저 보세요.');

  // 공매는 '배분', 경매는 '배당'이라고 부른다. 화면에는 그 물건의 말로만 적는다.
  const W = t => typeof t !== 'string' ? t : onbid ? t.replaceAll('배분(배당)', '배분').replaceAll('배당', '배분') : t.replaceAll('배분(배당)', '배당').replaceAll('배분', '배당'), each = (l, ...ks) => l.map(x => ({ ...x, ...Object.fromEntries(ks.filter(k => x[k]).map(k => [k, Array.isArray(x[k]) ? x[k].map(W) : W(x[k])])) }));
  a.tenants = each(a.tenants, 'summary', 'notes'); a.rights = each(a.rights, 'why');
  const { same: s1, bldg, nearby, ...marketSummary } = m;
  return { grade, both, share, lived: !item.vacant && (a.tenants.length > 0 || !!living), guess: guess || null, lack: grade !== '정보 부족' ? '' : lack || { rent: '보증금', claim: '배분요구', tax: '세금' }[split] || '', broken, mixed: mixed && !item.bulk, dark: item.keptLease ? '' : noReg ? 'reg' : unknownRent ? 'rent' : '', reason: W(reason), hold: W(hold), split, score, capped: score == null ? null : capped, coverage, sources, pros: pros.map(W), cons: cons.map(W), todo: each(todo, 'title', 'how', 'text'), cap, noReg, taxes, rounds, wait, bear, ref, refKind, take, parts, issues: each(issues, 'text'), missing, gap, gapMin, total, totalMax, fees, analysis: a, market: marketSummary, trades: { same: s1, bldg, nearby } };
}
