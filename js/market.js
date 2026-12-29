import { houseOf, NEAR } from './seoul.js';
// 국토교통부 실거래가로 시세를 추정한다. 추정 근거와 건수를 항상 함께 돌려준다.
export const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/아파트|apt|에이피티|[\s·\-_,.]/g, '');
export const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function monthsBefore(iso, n) { const [y, m, d] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 - n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); }
const quart = (a, q) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); };
const round = n => Math.round(n / 1e6) * 1e6;

// 이름으로 보아 집 한 채와 견줄 수 없는 물건이면 이유를 돌려준다.
export function oddUse(item) {
  const s = `${item.title || ''} ${item.address || ''}`, house = houseOf(item);
  if (/\d+개\s*호실|일괄\s*매각/.test(s)) return '여러 호실을 한꺼번에 파는 물건입니다. 한 채 시세와 견줄 수 없습니다.';
  const w = ['apt', 'villa'].includes(house) && s.match(/상가(?!아파트)|오피스텔|지식산업|근린생활|빌딩/)?.[0];
  return w ? `이름에 '${w}'이 들어 있습니다. 주거용이 맞는지 건축물대장으로 확인하세요.`.replace("상가'이", "상가'가") : null;
}

// 2026년 서울 거래 9천여 건을 그 전의 거래만으로 맞혀 본 오차(%). 앞은 보통, 뒤는 열에 여덟이 들어온 폭이다.
export const ERR = { same: [7, 15], old: [15, 28], bldg: [12, 25], near: [19, 36] };

export function estimate(item, trades, today, manual) {
  const area = Number(item.area) || null, name = norm(item.complex), odd = oddUse(item), house = houseOf(item), place = house === 'apt' ? '단지' : '건물', from = monthsBefore(today, 12), half = monthsBefore(today, 6), past = monthsBefore(today, 36);
  // 지하층은 같은 동네 지상층의 절반 값에 거래된다. 지하는 지하끼리, 지상은 지상끼리만 견준다.
  const fit = (trades || []).filter(t => t.date >= past && t.date <= today && !t.cancelled && !t.direct && t.price > 0 && (t.floor < 0) === !!item.under), ok = fit.filter(t => t.date >= from);
  let same = [], was = [], bldg = [], nearby = [], scope = '동';
  if (area) {
    // 빌라는 한 동네에 이름이 같은 건물이 흔해 지번이 같을 때만 같은 건물로 본다. 아파트는 단지가 여러 지번에 걸쳐 이름도 본다.
    const own = t => !t.k || NEAR[house].includes(t.k), all = fit.filter(t => t.dong === item.dong && ((!!item.jibun && t.jibun === item.jibun) || ((house === 'apt' || !item.jibun) && !!name && norm(t.apt) === name))), here = all.some(own) ? all.filter(own) : all;   // 자기 종류로 신고된 거래가 있으면 그것만 쓴다
    const tol = Math.min(3, Math.max(1, area * .06)), alike = here.filter(t => Math.abs(t.area - area) <= tol); same = alike.filter(t => t.date >= from); was = alike.filter(t => t.date < from); bldg = here.filter(t => Math.abs(t.area - area) > tol && Math.abs(t.area - area) <= area * .35);
    // 주변 거래는 같은 종류 자료에서만 찾는다. 지은 해를 알면 5년 안쪽끼리, 도시형생활주택은 제도가 생긴 2009년 뒤에 지은 집끼리 견준다.
    const mine = new Set(all), age = here.find(t => t.built)?.built || item.ledger?.built, rest = ok.filter(t => own(t) && !mine.has(t) && (house !== 'urban' || !t.built || t.built >= 2009)), peer = l => { const p = age ? l.filter(t => t.built && Math.abs(t.built - age) <= 5) : []; return p.length >= 5 ? p : l; };
    // 같은 건물의 호실끼리 견주는 집이 달라지면 시세가 크게 갈린다. 면적이 비슷한 호실은 건물의 가운데 면적을 함께 쓴다.
    const mid = item.siteArea && Math.abs(item.siteArea - area) <= area * .25 ? item.siteArea : area;
    nearby = peer(rest.filter(t => t.dong === item.dong && Math.abs(t.area - mid) <= Math.max(4, Math.min(10, mid * .2))));
    if (nearby.length < 5) { nearby = peer(rest.filter(t => Math.abs(t.area - mid) <= Math.max(2, Math.min(5, mid * .12)))); scope = '구'; }
  }
  const unit = l => round(median(l.map(t => t.price / t.area)) * area), nearbyEst = !odd && nearby.length >= 3 ? unit(nearby) : null;
  const ref = Number(item.appraisal) || null, low = Number(item.minPrice) || 0;
  // 주변 시세가 최저가의 절반도 안 되면 감정가와 주변 시세 가운데 하나는 크게 틀린 것이다. 어느 쪽인지 몰라 둘 다 쓰지 않는다.
  const far = !!nearbyEst && nearbyEst < low / 2;
  const recent = same.filter(t => t.date >= half);
  let est = null, basis = '', confidence = '없음', n = 0, level = null, how = null, used = [], over = null;
  const take = (l, k, text, sure) => { used = l; n = l.length; est = unit(l); how = k; level = k === 'near' ? 'near' : 'same'; basis = text; confidence = sure; };
  // 같은 건물의 1년 안 거래가 아니면 근거가 약하다. 감정가보다 높게 나오면 더 낮은 감정가를 기준으로 쓰게 비워 두고 값만 알려 준다.
  const weak = (l, k, text) => { const v = unit(l); if (ref && v > ref) over = { est: v, basis: text, how: k }; else take(l, k, text, '낮음'); };
  if (manual > 0) { est = manual; basis = '직접 입력한 시세'; confidence = '직접 입력'; level = 'manual'; }
  else if (recent.length >= 2) take(recent, 'same', `같은 ${place} 최근 6개월 ${recent.length}건의 중간값`, recent.length >= 4 ? '높음' : '보통');
  else if (same.length) take(same, 'same', same.length === 1 ? `같은 ${place} 최근 12개월 거래 1건` : `같은 ${place} 최근 12개월 ${same.length}건의 중간값`, same.length === 1 ? '낮음' : '보통');
  else if (was.length) weak(was, 'old', `같은 ${place}의 1~3년 전 거래 ${was.length}건${was.length > 1 ? '의 중간값' : ''}`);
  else if (bldg.length && !odd) weak(bldg, 'bldg', `같은 ${place} 다른 면적 ${bldg.length}건의 ㎡당 ${bldg.length > 1 ? '중간값' : '값'}`);
  else if (nearbyEst && !far) weak(nearby, 'near', `같은 ${scope} 비슷한 ${house === 'apt' ? '평형' : '면적'} ${nearby.length}건의 ㎡당 중간값`);
  // 같은 건물 거래로 낸 값이 감정가와 비슷하면 서로 다른 두 자료가 맞은 것이다. 신뢰도를 한 단계 올린다.
  const agree = level === 'same' && !!ref && Math.abs(est / ref - 1) <= .15; if (agree && confidence === '낮음') confidence = '보통';
  // 시세 범위: 거래가 넷 이상이면 가운데 절반, 적으면 최저와 최고
  const range = used.map(t => t.price / t.area * area);
  const low1 = range.length ? round(range.length >= 4 ? quart(range, .25) : Math.min(...range)) : null, high1 = range.length ? round(range.length >= 4 ? quart(range, .75) : Math.max(...range)) : null;
  const own = [...same, ...was, ...bldg], built = own.find(t => t.built)?.built || item.ledger?.built || null, last = [...same, ...was].sort((x, y) => y.date.localeCompare(x.date))[0] || null;
  return { low: low1, high: high1, built, last: last && { date: last.date, price: last.price, floor: last.floor }, est, basis, confidence, agree, level, how, err: ERR[how] || null, n, nearbyEst: far ? null : nearbyEst, farEst: far && !est ? nearbyEst : null, far: far && !est, over, homes: new Set(nearby.map(t => t.jibun)).size, scope, same: [...same, ...was], bldg, nearby };
}
