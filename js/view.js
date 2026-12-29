// 저장된 원본과 내가 고친 값을 합치고 평가를 붙인다. 서버와 외부용 보기 사이트가 함께 쓴다.
import { evaluate } from './score.js';
import { houseOf } from './seoul.js';

const MINE = ['memo', 'favorite', 'stage', 'docs', 'cleared', 'bid', 'flags', 'manualPrice', 'lat', 'lng', 'geo', 'sido', 'gu', 'dong', 'jibun'];
export const fullItem = r => {
  const d = r.data, u = r.user || {}, auto = d.source === 'onbid' ? { share: d.share || d.found?.share ? 'yes' : 'no', ...(d.statutory ? { statutory: 'yes' } : {}), ...Object.fromEntries(Object.keys(d.found || {}).map(k => [k, 'yes'])), ...(d.found?.noLand ? { landRight: 'no' } : {}) } : {};
  return { ...d, ...u, flags: { ...auto, ...d.flags, ...u.flags }, id: r.id, source: r.source, edited: Object.keys(u).filter(k => !MINE.includes(k)) };
};
// 한 건물에서 여러 채가 나왔을 때 그 호실들의 가운데 면적. 물건 id로 찾는다.
export function siteAreas(rows) {
  const by = new Map(), out = new Map();
  for (const { id, source, data: d } of rows) if (source === 'onbid' && d.jibun && d.area > 0) { const k = [d.gu, d.dong, d.jibun, houseOf(d)].join(' '); by.set(k, [...(by.get(k) || []), [id, Number(d.area)]]); }
  for (const l of by.values()) if (l.length > 1) { const m = l.map(x => x[1]).sort((a, b) => a - b)[l.length >> 1]; for (const [id] of l) out.set(id, m); }
  return out;
}
// detail이 아니면 목록에 필요한 것만 남긴다. goal은 살 집('live')인지 투자('invest')인지다. 남길 차익의 기본값이 달라진다.
export const goalOf = g => g === 'invest' ? 'invest' : 'live';
export function viewItem(raw, tradeList, today, detail, goal) {
  const it = { ...raw, goal: goalOf(goal) };
  const { trades, ...ev } = evaluate(it, it.sampleTrades || tradeList, today), { sampleTrades, ...pub } = it;
  if (detail) return { ...pub, house: houseOf(it), eval: ev, trades };
  pub.image ||= pub.photos?.[0];
  for (const k of ['photos', 'caution', 'survey', 'extra', 'usage', 'surroundings', 'rights', 'tenants', 'found', 'docs', 'appraisalUrl', 'edited', 'leases', 'ledger', 'placed']) delete pub[k];
  const { sources, pros, cons, rounds, missing, parts, analysis, market, ...rest } = ev;
  return { ...pub, house: houseOf(it), eval: { ...rest, basis: market.basis || '', analysis: { burdens: analysis.burdens } } };
}
