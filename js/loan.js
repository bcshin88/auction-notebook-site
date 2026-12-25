import { SMALL_TENANT_SEOUL } from './rights.js';
// 서울(규제지역) 주택구입 대출의 어림 계산. 2026년 9~10월 공개 자료 기준이며 은행 심사와 다를 수 있다.
export const LOAN_ASOF = '2026년 10월';
export const LOAN_SRC = 'https://www.hankyung.com/article/202609119384O';
// 오피스텔은 주택이 아니라서 따로 본다. 금융위원회 문답: 비주택 담보대출은 70%, 비주택까지 묶인 토지거래허가구역은 40%
export const OFFI_SRC = 'https://fsc.go.kr/po020201/85466';
export const BUYER = [['none', '무주택', 0.4], ['first', '생애최초', 0.7], ['swap', '1주택(기존 집 처분)', 0.4], ['multi', '1주택 유지·다주택', 0]];
export const priceLimit = v => v <= 15e8 ? 6e8 : v <= 25e8 ? 4e8 : 2e8;
const monthly = (rate, years) => { const r = rate / 1200, n = years * 12; return r ? r / (1 - (1 + r) ** -n) : 1 / n; };
export const payment = (loan, rate, years) => loan * monthly(rate, years);

// prior: 낙찰자가 떠안을 보증금. 은행은 담보 비율로 나온 금액에서 먼저 들어온 임차인의 보증금을 뺀다.
export function loanEstimate(me, { price, appraisal, ref, issues = [], burdens = [], house, prior = 0 }) {
  const buyer = BUYER.find(b => b[0] === me.buyer) || BUYER[0], base = Math.min(...[price, appraisal].filter(Boolean)); if (!Number.isFinite(base)) return null;
  const rate = Number(me.rate) || 4.5, years = Number(me.years) || 30, income = Number(me.income) || 0, debt = Number(me.debt) || 0;
  const offi = house === 'offi', ltv = offi ? 0.7 : buyer[2], rows = [['담보 비율(LTV)', base * ltv, `낙찰가와 감정가 중 낮은 값의 ${Math.round(ltv * 100)}%${offi ? '(비주택 기준)' : ''}`]]; if (!offi) rows.push(['집값에 따른 상한', priceLimit(ref || base), '15억 이하 6억, 25억 이하 4억, 그 위는 2억']);
  if (prior > 0 && ltv) rows.push(['떠안을 보증금을 뺀 금액', Math.max(0, base * ltv - prior), '은행은 먼저 들어왔거나 넘겨받는 임차인의 보증금을 담보 비율 금액에서 뺍니다']);
  // 소득 대비 원리금: 은행 40%, 심사할 때는 금리에 3%포인트를 더한다.
  if (income) rows.push(['소득 대비 상환(DSR)', Math.max(0, (income * 0.4 - debt) / 12 / monthly(rate + 3, years)), '연소득의 40%, 심사 금리는 3%포인트 가산']);
  // 지분, 대지권 없는 집, 앞선 가등기·가처분은 받아 주는 은행을 찾기 어렵다. 그런 물건은 대출 없이 살 돈을 준비하는 것으로 본다.
  const has = c => issues.some(i => i.code === c), blocked = ['share', 'noLand', 'prior-가등기', 'prior-가처분', 'violation'].find(has) || '';
  const max = Math.max(0, Math.floor(Math.min(...rows.map(r => r[1])) / 1e6) * 1e6), cut = SMALL_TENANT_SEOUL[0].pay, bind = [...rows].sort((x, y) => x[1] - y[1])[0][0];
  const warn = [];
  if (offi) warn.push('오피스텔은 비주택 담보대출로 봅니다. 비주택까지 묶인 토지거래허가구역이면 40%로 줄고, 은행이 주거용으로 보면 주택 기준을 쓸 수도 있습니다.');
  if (!ltv) warn.push('집을 이미 가진 채 더 사는 경우 주택구입 대출이 원칙적으로 막혀 있습니다.');
  if (has('share')) warn.push('지분만 사는 물건은 담보로 받아 주는 은행이 드뭅니다.');
  if (has('noLand') || has('landRight')) warn.push('대지권이 없거나 미등기면 담보가치를 낮게 보거나 대출을 거절할 수 있습니다.');
  if (has('violation')) warn.push('위반건축물은 대출이 거절되거나 한도가 줄 수 있습니다.');
  if (!prior && (burdens.length || has('resident'))) warn.push('먼저 들어온 임차인이 있으면 그 보증금만큼 한도가 줄거나 대출이 거절될 수 있습니다.');
  if (has('prior-가등기') || has('prior-가처분')) warn.push('선순위 가등기나 가처분이 있으면 대출이 어렵습니다.');
  return { max, sure: max > 0 && !blocked, blocked, min: max ? Math.max(0, Math.min(max, base * ltv - prior - cut)) : 0, cut, bind, rows, warn, month: payment(max, rate, years), rate, years };
}
