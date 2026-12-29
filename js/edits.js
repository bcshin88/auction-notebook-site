// 메모·관심 표시를 다른 기기로 옮기는 글자 묶음. 눌러 담아 짧게 만든다.
const HEAD = '경매수첩기록1.';
const pipe = async (bytes, s) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(s)).arrayBuffer());
export async function pack(edits) {
  const z = await pipe(new TextEncoder().encode(JSON.stringify(edits)), new CompressionStream('deflate-raw')); let s = ''; for (const b of z) s += String.fromCharCode(b);
  return HEAD + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function unpack(code) {
  const t = String(code || '').replace(/\s+/g, ''), i = t.indexOf(HEAD); if (i < 0) throw new Error('경매수첩에서 복사한 기록이 아닙니다. 처음부터 끝까지 복사했는지 확인하세요.');
  try { const o = JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(t.slice(i + HEAD.length).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* 아래에서 알린다 */ }
  throw new Error('기록이 중간에 잘렸습니다. 다시 복사해 붙여넣으세요.');
}
// 고친 칸을 지워 처음 받은 자료로 되돌린다. 주소를 되돌리면 주소에서 나온 값도 함께 지운다.
export function unset(u, keys) { const r = { ...u }; if (Array.isArray(keys)) for (const k of keys.includes('address') ? [...keys, 'sido', 'gu', 'dong', 'jibun', 'lat', 'lng', 'geo'] : keys) delete r[k]; return r; }
// 메모는 두 기기 것을 모두 남기고, 관심 표시는 한쪽에라도 있으면 남긴다. 나머지는 새로 들어온 쪽을 쓴다.
export function mergeUser(a = {}, b = {}) {
  const r = { ...a, ...b }; for (const k of ['docs', 'flags', 'cleared', 'bid']) if (a[k] || b[k]) r[k] = { ...a[k], ...b[k] };
  if (a.memo && b.memo) r.memo = a.memo.includes(b.memo) ? a.memo : b.memo.includes(a.memo) ? b.memo : `${a.memo}\n\n${b.memo}`; else if (a.memo || b.memo) r.memo = a.memo || b.memo;
  if (a.favorite || b.favorite) r.favorite = true; return r;
}
