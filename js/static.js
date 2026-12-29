// 외부용 보기 사이트: 서버 대신 미리 만든 파일을 읽는다. 관심 표시, 메모, 고친 값은 이 브라우저에만 저장한다.
import { fullItem, viewItem, goalOf } from './view.js';
import { houseOf, parseAddress, SETS, tradeKey } from './seoul.js';
import { mergeUser, unset } from './edits.js';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const get = f => fetch(`data/${f}`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status === 404 ? '물건을 찾을 수 없습니다. 자료가 새로 바뀌면서 빠졌을 수 있습니다.' : '자료를 불러오지 못했습니다.'); return r.json(); });
const cache = new Map(), once = f => { if (!cache.has(f)) cache.set(f, get(f).catch(e => { cache.delete(f); throw e; })); return cache.get(f); };
const edits = () => { try { return JSON.parse(localStorage.getItem('edits') || '{}'); } catch { return {}; } };
async function one(id, detail, goal) {
  const it = fullItem({ ...await once(`item/${encodeURIComponent(id)}.json`), user: edits()[id] }), { trades } = await once('status.json');
  const lists = await Promise.all(SETS[houseOf(it)].map(set => trades[tradeKey(it.gu, set)]).filter(Boolean).map(once));
  return viewItem(it, lists.flat(), today(), detail, goal);
}
export async function api(full, method = 'GET', body) {
  const [path, query] = full.split('?'), goal = goalOf(new URLSearchParams(query).get('goal'));
  const id = decodeURIComponent(path.match(/^\/items\/([^/]+)/)?.[1] || '');
  if (path === '/status') { const { trades, ...s } = await once('status.json'); return { ...s, static: true, today: today() }; }
  if (path === '/items' && method === 'GET') { const e = edits(); return Promise.all((await once(goal === 'invest' ? 'items-invest.json' : 'items.json')).map(i => e[i.id] ? one(i.id, false, goal).catch(() => i) : i)); }
  if (path === '/results') return once('results.json');
  if (path === '/edits') { const e = edits(); if (method === 'GET') return e; for (const [k, u] of Object.entries(body)) e[k] = mergeUser(e[k], u); localStorage.setItem('edits', JSON.stringify(e)); return { merged: Object.keys(body).length }; }
  if (id && method === 'GET') return one(id, true, goal);
  if (id && method === 'PATCH') {
    const e = edits(), { unset: gone, ...set } = body, a = 'address' in set && parseAddress(set.address); e[id] = { ...unset(e[id], gone), ...set, ...(a || {}) };
    localStorage.setItem('edits', JSON.stringify(e)); return one(id, true, goal);
  }
  throw new Error('외부용 사이트에서는 할 수 없습니다. PC의 경매수첩에서 하세요.');
}
