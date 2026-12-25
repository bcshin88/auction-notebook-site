// 법정동 시군구 코드와 구청 위치(지도에서 대략 위치로만 사용)
export const GU = { 종로구:['11110',37.5730,126.9794],중구:['11140',37.5636,126.9976],용산구:['11170',37.5326,126.9905],성동구:['11200',37.5634,127.0369],광진구:['11215',37.5385,127.0823],동대문구:['11230',37.5744,127.0396],중랑구:['11260',37.6063,127.0927],성북구:['11290',37.5894,127.0167],강북구:['11305',37.6396,127.0257],도봉구:['11320',37.6688,127.0471],노원구:['11350',37.6542,127.0568],은평구:['11380',37.6027,126.9291],서대문구:['11410',37.5791,126.9368],마포구:['11440',37.5663,126.9019],양천구:['11470',37.5170,126.8664],강서구:['11500',37.5509,126.8495],구로구:['11530',37.4954,126.8874],금천구:['11545',37.4569,126.8955],영등포구:['11560',37.5264,126.8962],동작구:['11590',37.5124,126.9393],관악구:['11620',37.4784,126.9516],서초구:['11650',37.4837,127.0324],강남구:['11680',37.5172,127.0473],송파구:['11710',37.5145,127.1059],강동구:['11740',37.5301,127.1238] };
export function parseAddress(s = '') {
  const t = String(s).replace(/\s+/g, ' ');
  const sido = /서울/.test(t) ? '서울특별시' : (t.match(/^\s*(\S+(?:특별시|광역시|특별자치시|특별자치도|도))/)?.[1] || '');
  const gu = Object.keys(GU).find(g => new RegExp(`(^|\\s|시)${g}(\\s|$)`).test(t)) || '';
  const dong = t.match(/(?:구|시|군)\s+([가-힣0-9]+(?:동|가|로\d*가))(?=[\s,)]|$)/)?.[1] || t.match(/\(([가-힣0-9]+(?:동|가))[,)]/)?.[1] || '';
  const jibun = dong ? (t.split(dong)[1]?.match(/^\s*(?:산\s*)?(\d+(?:-\d+)?)(?!\s*동|\d)/)?.[1] || '') : '';
  return { sido: sido || (gu ? '서울특별시' : ''), gu, dong, jibun };
}

// 공매 물건 이름에서 단지, 동·호, 층을 나눈다. 예: '서울특별시 금천구 독산동 1147 금천롯데캐슬골드파크1차 제102동 제26층 제2604호'
export function splitTitle(title, dong) {
  const s = String(title || '').replace(/\(지분[^)]*\)/g, ' ').replace(/[\[\]]/g, ' ').replace(/(\d)\s+호(?=\s|$)/g, '$1호').replace(/층(?=\s?제?\d+(-\d+)?호)/g, '층 ').replace(/(제\s?[가-힣A-Za-z\d]{1,5}동)(?=\d)/g, '$1 ');
  const at = dong ? s.indexOf(dong) : -1, lot = /^\s*(산\s*)?\d+(-\d+)?(\s*,\s*\d+(-\d+)?(?![\d-]|\s*[호층동]))*\s*(번지)?\s*(외\s*\d+(\s*개?\s*필지|(?!\d|\s*[호층동])))?/;
  // 이름 앞에 붙은 번지, 도로명주소, 여는 괄호를 떼고 이름만 남긴다.
  const rest = (at < 0 ? s : s.slice(at + dong.length)).replace(lot, ' ').replace(/^\s*(?:서울(?:특별시)?\s+)?(?:\S+구\s+)?[가-힣\d]+(?:대로|로|길)\s?(?:\d+[가-힣]*길\s?)?\d+(-\d+)?(?=[\s,(]|$)/, ' ').replace(/^\s*\((?!유\)|주\))([^)]*)\)?/, ' $1 ').replace(/,/g, ' ').replace(/^\s*외(?=\s)/, ' ');
  const cut = rest.search(/(^|\s)(제\s?\S{1,6}동|([\dA-Za-z]{1,5}|[가나다라마바사아자차카타파하본신]|에이|비|씨)동|제?\s?(지하)?\d+층|제?\s?(지하|지|반지하)층|제?\s?(비|에이|지하|지|[A-Za-z가나다라마바사아자차카타파하])?\d+(-\d+)?호|\d+개\s*호실)(?=\s|$)/);
  const name = (cut < 0 ? rest : rest.slice(0, cut)).replace(/\s+/g, ' ').trim();
  const d = rest.match(/(?:^|\s)(?:제\s?)?(?!제)([\dA-Za-z가-힣]{1,6})동(?=\s|$)/)?.[1], h = rest.match(/(?:^|\s)제?\s?((?:비|에이|지하|지|[A-Za-z가나다라마바사아자차카타파하])?\d+(?:-\d+)?)호(?=\s|$)/)?.[1], f = rest.match(/제?\s?(\d+)층/)?.[1];
  const bare = name.replace(/(^|\s)(도시형\s?생활주택|다세대주택|연립주택|단독주택|다가구주택|상가주택|주상복합|오피스텔|아파트|공동주택|주택)$/, '').trim();
  return { complex: /^((토지|건물|대지)\s*(및|와|과)?\s*)+$|^\d*$|^\d+개\s?호/.test(bare) ? '' : bare, unit: [d && `${d}동`, h && `${h}호`].filter(Boolean).join(' '), floor: f ? Number(f) : null };
}

// 여러 채를 한꺼번에 파는 물건. 한 채 값으로 견줄 수 없다.
export const isBulk = title => /\d+\s*개?\s*호(실|수)|\d+\s*개\s*(호|세대|실)|호\s*외(?!\s*\d+\s*필지)|일괄\s*매각/.test(String(title || ''));
// 지하층. 침수와 채광 때문에 값이 다르게 매겨진다.
export const isUnder = title => /(지하|반지하|지)\s*\d*\s*층|(^|\s)제?\s?(비|지하|지|[Bb])\s?\d+(-\d+)?호/.test(String(title || ''));

// 종류. 목록과 지도 이름표, 실거래가 자료를 이 구분으로 나눈다. 온비드의 '기타주거용건물'은 호수로 나뉜 다세대형이라 빌라로 본다.
export const HOUSE = { apt: '아파트', villa: '빌라', urban: '도시형', offi: '옵텔', house: '단독' };
export const HOUSE_LONG = { apt: '아파트', villa: '빌라(연립·다세대)', urban: '도시형생활주택', offi: '옵텔(오피스텔)', house: '단독·다가구' };
// 화면, 달력, PC 알림, 결과 기록이 함께 쓰는 물건 이름
export const nameOf = i => (i.bulk && i.title) || (i.complex && [i.complex, i.unit].filter(Boolean).join(' ')) || (i.source === 'onbid' && i.dong && i.jibun ? [i.dong, i.jibun, i.unit || HOUSE[i.house]].filter(Boolean).join(' ') : '') || i.title || i.address || i.caseNo || '이름 없는 물건';
// kindHint는 같은 건물의 다른 호실로 알아낸 종류다(예: 아파트로 올라왔지만 건물은 도시형생활주택).
export const houseOf = i => { const t = i.type || ''; return i.kindHint || (/오피스텔/.test(t) ? 'offi' : /도시형/.test(t) ? 'urban' : /연립|다세대|빌라/.test(t) || (/기타주거/.test(t) && /호/.test(`${i.unit || ''}${i.title || ''}`)) ? 'villa' : /단독|다가구|상가주택|기타주거/.test(t) ? 'house' : 'apt'); };
// 실거래가 자료는 세 갈래다. 같은 지번은 어느 자료에 있어도 같은 건물이므로 아파트·빌라 자료를 함께 본다.
// 도시형생활주택은 층수에 따라 아파트로도 다세대로도 신고되어 주변 시세도 두 자료에서 찾는다.
export const SETS = { apt: ['apt', 'villa'], villa: ['villa', 'apt'], urban: ['villa', 'apt'], offi: ['offi'], house: [] };
export const NEAR = { apt: ['apt'], villa: ['villa'], urban: ['villa', 'apt'], offi: ['offi'], house: [] };
export const tradeKey = (gu, set) => GU[gu] ? GU[gu][0] + { apt: '', villa: 'V', offi: 'O' }[set] : '';
