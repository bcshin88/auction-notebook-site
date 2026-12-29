import { takeoverAt } from './rights.js';
import { houseOf } from './seoul.js';
// 취득 비용 계산. 세율은 화면에서 직접 바꿀 수 있다.
export function baseTaxRate(price) { if (price <= 6e8) return 1; if (price >= 9e8) return 3; return Math.round((price / 1e8 * 2 / 3 - 3) * 1e4) / 1e4; }
export function cost(b, area) {
  const n = k => Number(b[k]) || 0, price = n('price'), takeover = n('takeover'), base = price + takeover, heavy = b.taxType === '8' || b.taxType === '12', offi = b.taxType === 'offi';
  const rate = b.taxType === 'custom' ? n('taxRate') : offi ? 4 : heavy ? Number(b.taxType) : baseTaxRate(base);
  const edu = b.taxType === 'custom' ? 0 : heavy || offi ? 0.4 : rate / 10;   // 오피스텔은 주거용으로 써도 4% + 교육세 0.4% + 농특세 0.2%
  const rural = offi ? 0.2 : b.taxType === 'custom' || !(area > 85) ? 0 : b.taxType === '8' ? 0.6 : b.taxType === '12' ? 1 : 0.2;
  const tax = Math.round(base * (rate + edu + rural) / 100);   // 배당으로 못 받아 낙찰자가 떠안는 보증금도 취득가격에 들어간다(조심2009지0888)
  const extra = ['legal', 'evict', 'repair', 'fees', 'etc'].reduce((s, k) => s + n(k), 0);
  const interest = Math.round(n('loan') * n('loanRate') / 100 * n('months') / 12);
  const total = price + tax + takeover + extra + interest;
  return { rate, edu, rural, base, tax, extra, takeover, interest, total, kept: n('kept'), cash: total - n('loan') - n('kept') };   // 넘겨받는 전세 보증금(kept)은 잔금에서 빠진다
}

// 남길 차익의 기본값. 살 집으로 보면 모든 비용을 더해도 시세를 넘지 않으면 되고, 투자로 보면 시세의 10%를 남긴다.
export const goalTarget = item => item.goal === 'live' ? 0 : 10;

// 물건 화면과 목록이 같은 기본값을 쓴다. item.bid에는 사용자가 바꾼 칸만 들어 있다. takeover가 비어 있으면 낙찰가에 맞춰 자동으로 계산한다.
export const bidInput = item => ({ price: item.minPrice || '', target: goalTarget(item), taxType: houseOf(item) === 'offi' ? 'offi' : 'base', legal: 1500000, evict: 3000000, repair: 0, fees: item.unpaidFees || 0, etc: 0, takeover: '', kept: item.keptLease || 0, loan: 0, loanRate: 4.5, months: 12, ...item.bid });
export const isAuto = b => b.takeover === '' || b.takeover == null;

// 총 비용이 limit을 넘지 않는 가장 높은 입찰가(10만 원 미만 버림). 세율과 떠안을 보증금이 가격에 따라 달라져 이분 탐색으로 찾는다.
const UNIT = 1e5;
export function maxPrice(b, area, limit, take = () => Number(b.takeover) || 0) {
  const fits = p => cost({ ...b, price: p, takeover: take(p) }, area).total <= limit;
  if (!(limit > 0) || !fits(UNIT)) return null;
  let lo = 1, hi = Math.ceil(limit / UNIT) + 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid * UNIT)) lo = mid; else hi = mid; }
  return lo * UNIT;
}

// 기준 시세에서 목표 차익과 모든 비용을 뺀 입찰 상한가. 떠안을 보증금이 범위로 나오면 상한가도 범위(price~best)로 돌려준다.
export function bidCap(b, area, { ref, refKind, burdens = [], taxes = 0, issues = [], minPrice, hold }) {
  const hard = issues.find(i => i.level === 'danger' && !['tenant', 'under'].includes(i.code));
  if (hard) return { state: 'risk', price: null, why: `금액으로 바꿀 수 없는 위험이 있어 상한가를 내지 않습니다. ${hard.text}` };
  if (hold) return { state: 'ask', price: null, why: hold };
  if (!ref) return { state: 'ask', price: null, why: '비교할 시세나 감정가가 없습니다. 시세를 직접 입력하면 계산합니다.' };
  const target = Math.max(0, Number(b.target) || 0), margin = Math.round(ref * target / 100), auto = isAuto(b);
  const at = k => auto ? p => takeoverAt(burdens, p, taxes)[k] : undefined;
  const price = maxPrice(b, area, ref - margin, at('hi')), best = maxPrice(b, area, ref - margin, at('lo')), even = maxPrice(b, area, ref, at('hi'));
  const unsure = issues.some(i => ['resident', 'tenantShort'].includes(i.code)) || issues.some(i => i.code === 'claim');
  if (!price && !best) return { state: 'none', price: null, best: null, even, target, margin, refKind, why: `비용과 ${target ? '목표 차익, ' : ''}떠안을 보증금을 빼면 남는 금액이 없습니다.` };
  return { state: 'ok', price: price || best, low: price, best, even, target, margin, refKind, unsure, room: minPrice ? (price || best) - minPrice : null };
}
