// 법원경매정보 등에서 사용자가 직접 복사한 글을 물건으로 나눈다. 저장 전에 화면에서 확인·수정한다.
import { parseAddress } from './seoul.js';
const money = s => Number(String(s).replace(/[^\d]/g, ''));
export function parsePasted(text = '') {
  const t = String(text).replace(/\u00a0/g, ' ').replace(/\r/g, '');
  const marks = [...t.matchAll(/(\d{4})\s*타경\s*(\d{1,7})/g)];
  const out = [];
  marks.forEach((m, i) => {
    const prevEnd = i ? marks[i - 1].index + marks[i - 1][0].length : 0;
    const head = t.slice(Math.max(prevEnd, m.index - 40), m.index);
    const body = t.slice(m.index + m[0].length, marks[i + 1]?.index ?? t.length);
    const caseNo = `${m[1]}타경${m[2]}`;
    if (!/[구군시]\s/.test(body) && !/\d{1,3}(,\d{3}){2,}/.test(body)) return;      // 병합·중복 사건번호만 있는 줄
    const it = { source: 'court', caseNo, type: body.match(/다세대|연립|빌라/)?.[0].replace(/^(다세대|연립)$/, '$1주택') || '아파트' };
    it.court = (head.match(/([가-힣]+(?:지방법원|지원))(?![\s\S]*(?:지방법원|지원))/) || body.match(/([가-힣]+(?:지방법원|지원))/))?.[1] || '';
    const addr = body.match(/((?:서울(?:특별시|시)?|[가-힣]+(?:광역시|특별자치시|특별자치도|특별시)|[가-힣]{2,3}도)\s+[가-힣]+(?:시|군|구)[^\n\[]*)/)?.[1]?.trim() || '';
    it.address = addr; Object.assign(it, parseAddress(addr));
    it.complex = body.match(/([가-힣A-Za-z0-9·\-]+(?:아파트|타운|빌리지|자이|래미안|푸르지오|힐스테이트|아이파크|캐슬|더샵|e편한세상)[가-힣A-Za-z0-9]*)/)?.[1] || '';
    const fl = addr.match(/(\d{1,3})\s*층/); if (fl) it.floor = Number(fl[1]);
    const areas = [...body.matchAll(/(\d{1,4}(?:\.\d+)?)\s*(?:㎡|m²|m2|제곱미터)/g)].map(x => Number(x[1]));
    if (areas.length) it.area = areas[0];
    const pr = [...body.matchAll(/\d{1,3}(?:,\d{3}){2,}/g)].map(x => money(x[0]));
    const ap = body.match(/감정(?:평가)?(?:가|액)\D{0,12}(\d{1,3}(?:,\d{3}){2,})/), mn = body.match(/최저(?:매각)?(?:가격|가)\D{0,12}(\d{1,3}(?:,\d{3}){2,})/);
    it.appraisal = ap ? money(ap[1]) : pr[0] || null;
    it.minPrice = mn ? money(mn[1]) : pr[1] || null;
    if (it.appraisal && it.minPrice && it.minPrice > it.appraisal && !ap && !mn) [it.appraisal, it.minPrice] = [it.minPrice, it.appraisal];
    const d = body.match(/(20\d{2})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/);
    if (d) it.saleDate = `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}`;
    const f = body.match(/유찰\s*(\d+)\s*회?/); it.failCount = f ? Number(f[1]) : /신건/.test(body) ? 0 : null;
    const no = body.match(/^\s*(?:\n\s*)?(\d{1,3})\s*(?:\n|\t)/); if (no) it.itemNo = no[1];
    it.flags = {};
    for (const [re, k] of [[/유치권/, 'lien'], [/대지권\s*(?:없음|미포함|제외)/, 'noLand'], [/대지권\s*미등기/, 'landRight'], [/별도등기/, 'landReg'], [/지분\s*매각|공유지분/, 'share'], [/재매각/, 'resale'], [/특별매각조건/, 'special'], [/위반건축물/, 'violation']]) if (re.test(body)) it.flags[k] = 'yes';
    out.push(it);
  });
  return out;
}
