// 권리분석 엔진. 입력된 등기·임차인 정보만으로 판단하며, 정보가 없으면 "안전"이라고 하지 않는다.
import { eok } from './util.js';
export const KINDS = ['근저당권','저당권','압류','가압류','담보가등기','가등기','가처분','전세권','임차권등기','지상권','지역권','환매특약','예고등기','경매개시결정','공매공고','소유권이전','기타'];
const ALWAYS_BASE = new Set(['근저당권','저당권','압류','가압류','담보가등기','경매개시결정','공매공고']);
const SECURITY = new Set(['근저당권','저당권','담보가등기','전세권']);

export function normalizeKind(s = '') {
  const t = String(s).replace(/\s/g, '');
  const rules = [['담보가등기','담보가등기'],['가등기','가등기'],['근저당','근저당권'],['저당','저당권'],['가압류','가압류'],['가처분','가처분'],['압류','압류'],['위임기관','압류'],['전세권','전세권'],['임차권','임차권등기'],['지상권','지상권'],['지역권','지역권'],['환매','환매특약'],['예고등기','예고등기'],['경매개시','경매개시결정'],['강제경매','경매개시결정'],['임의경매','경매개시결정'],['공매공고','공매공고'],['소유권이전','소유권이전']];
  return rules.find(([k]) => t.includes(k))?.[1] ?? '기타';
}

// 주택임대차보호법 시행령 제10조·제11조, 서울. 금액은 국가법령정보센터의 각 시행 당시 조문에서 확인(2026-12-23).
// 기준일은 임대차계약일이 아니라 담보물권 설정일이다(각 개정 부칙).
export const SMALL_TENANT_SEOUL = [
  { from: '2023-02-21', limit: 165000000, pay: 55000000 },
  { from: '2021-05-11', limit: 150000000, pay: 50000000 },
  { from: '2018-09-18', limit: 110000000, pay: 37000000 },
  { from: '2016-03-31', limit: 100000000, pay: 34000000 },
  { from: '2014-01-01', limit: 95000000, pay: 32000000 },
  { from: '2010-07-26', limit: 75000000, pay: 25000000 },
  { from: '2008-08-21', limit: 60000000, pay: 20000000 },
];

export function smallTenant(deposit, securityDate, sido, today) {
  if (!/^서울/.test(sido || '')) return { known: false, why: '서울 외 지역은 금액표를 넣지 않았습니다.' };
  const d = securityDate || today;
  const row = SMALL_TENANT_SEOUL.find(r => d >= r.from);
  if (!row) return { known: false, why: '2008-08-21 이전 담보물권입니다. 당시 시행령을 직접 확인하세요.' };
  if (deposit == null) return { known: false, why: '보증금을 알 수 없습니다.' };
  return { known: true, eligible: deposit <= row.limit, pay: deposit <= row.limit ? Math.min(deposit, row.pay) : 0, row };
}

// 이름이 가려져 있어 길이로 짐작한다. 다섯 글자가 넘거나 회사 표시가 있으면 보증기관이나 법인으로 본다.
export const isOrg = name => /\(|주식|공사|공단|은행|법인|조합/.test(name || '') || String(name || '').trim().length >= 5;
// 임차인보다 먼저 배분될 수 있는 세금 청구액. 공매 배분 명단이 나오기 전이라 모르면 -1. 담보권과 가압류는 순서를 알 수 있어 따로 센다.
export function taxesOf(i) {
  if (i.source === 'onbid' && !i.listReady && !i.askedTotal && (!i.propertyKind || i.propertyKind === '압류재산')) return -1;
  return Math.max(0, (i.askedTotal || 0) - (i.rights || []).filter(r => normalizeKind(r.kind) !== '압류').reduce((s, r) => s + (r.asked || 0), 0));
}

export function nextDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

const byOrder = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (Number(a.receipt) || 0) - (Number(b.receipt) || 0);

export function analyze(item, today = '9999-12-31') {
  const issues = [], missing = [];
  const add = (level, code, text) => issues.push({ level, code, text });
  const won = n => n == null ? '금액 미상' : `${eok(n)} 원`;
  const rights = (item.rights || []).map(r => ({ ...r, kind: KINDS.includes(r.kind) ? r.kind : normalizeKind(r.kind) })).sort(byOrder);
  const isPublicSale = item.source === 'onbid', general = isPublicSale && !!item.propertyKind && item.propertyKind !== '압류재산';

  const canBase = r => ALWAYS_BASE.has(r.kind) || (r.kind === '전세권' && !r.partial && (r.claimed || r.applicant));
  const base = rights.find(r => r.date && canBase(r)) || null;

  if (general) add('check', 'general', `${item.propertyKind}은 소유자나 신탁사가 직접 파는 물건입니다. 압류재산과 달리 등기 권리가 저절로 지워지지 않을 수 있습니다.`);
  else if (!rights.length) missing.push('등기부 권리');
  else if (!base) missing.push('말소기준권리');
  if (rights.some(r => !r.date)) missing.push('권리 설정일');

  if (base) {
    const tie = rights.filter(r => r !== base && r.date === base.date && r.kind !== '소유권이전' && (!r.receipt || !base.receipt) && !canBase(r));
    if (tie.length) add('check', 'tie', `말소기준권리와 같은 날 설정된 ${tie.map(r => r.kind).join(', ')}가 있습니다. 접수번호로 순서를 확인하세요.`);
    if (base.kind === '가압류' && rights.some(r => r.kind === '소유권이전' && r.date > base.date))
      add('check', 'oldOwner', '전 소유자에 대한 가압류가 말소기준일 수 있습니다. 매각물건명세서에 인수 조건이 있는지 확인하세요.');
    if (base.kind === '전세권') add('check', 'jeonseBase', '선순위 전세권이 말소기준입니다. 전세권자가 전입신고도 했다면 배당받지 못한 보증금을 인수할 수 있습니다.');
  }

  const outRights = rights.map(r => {
    let fate = '확인', why = '';
    if (r.kind === '소유권이전') return { ...r, fate: '해당 없음', why: '소유권 변동 기록' };
    if (r.kind === '예고등기') { add('danger', 'notice', '예고등기는 매각으로 지워지지 않으며 소유권을 잃을 수 있습니다.'); return { ...r, fate: '인수', why: '순위와 관계없이 남습니다.' }; }
    if (!r.date) return { ...r, fate, why: '설정일이 없어 순위를 알 수 없습니다.' };
    if (r.kind === '기타') { add('check', 'etc', `'${r.label || r.note || '기타'}' 권리의 성격을 등기부에서 확인하세요.`); return { ...r, fate, why: '권리 종류를 확인하세요.' }; }
    if (!base) return { ...r, fate, why: '말소기준권리가 없어 판단할 수 없습니다.' };
    if (r === base) return { ...r, fate: '소멸', base: true, why: '말소기준권리' };
    const before = r.date < base.date || (r.date === base.date && rights.indexOf(r) < rights.indexOf(base));
    if (before) {
      if (r.kind === '전세권') {
        if (r.claimed || r.applicant) return { ...r, fate: '소멸', why: '배당요구한 선순위 전세권은 매각으로 소멸합니다.' };
        add('danger', 'jeonse', `배당요구하지 않은 선순위 전세권(${won(r.amount)})을 인수합니다.`);
        return { ...r, fate: '인수', why: '배당요구가 없는 선순위 전세권' };
      }
      if (r.kind === '임차권등기') { add('check', 'leaseReg', '선순위 임차권등기가 있습니다. 보증금이 전액 배당되지 않으면 등기가 남습니다. 임차인 항목에도 입력하세요.'); return { ...r, fate: '확인', why: '보증금 전액 변제 여부에 따라 달라집니다.' }; }
      if (r.kind === '지상권') { add('check', 'surface', '먼저 설정된 지상권이 남습니다. 지하철 같은 지하 시설을 위한 구분지상권인지 등기부에서 확인하세요.'); return { ...r, fate: '인수', why: '말소기준권리보다 앞섭니다.' }; }
      const text = { 가등기: '선순위 가등기가 있습니다. 나중에 본등기가 되면 소유권을 잃을 수 있습니다.', 가처분: '선순위 가처분이 있습니다. 가처분권자가 이기면 소유권을 잃을 수 있습니다.', 환매특약: '선순위 환매특약이 남아 소유권을 잃을 수 있습니다.', 지역권: '선순위 지역권을 인수합니다.' }[r.kind];
      add('danger', 'prior-' + r.kind, text || `선순위 권리(${r.kind})를 인수합니다.`);
      return { ...r, fate: '인수', why: '말소기준권리보다 앞섭니다.' };
    }
    if (r.kind === '가처분') {
      if (/철거|토지\s*인도|말소/.test(r.note || '')) { add('danger', 'laterInj', '건물 철거·토지 인도·말소를 다투는 가처분은 후순위여도 지워지지 않을 수 있습니다.'); return { ...r, fate: '인수', why: '후순위여도 남을 수 있는 가처분' }; }
      add('check', 'laterInj', '후순위 가처분의 피보전권리를 등기부에서 확인하세요. 건물 철거 목적이면 지워지지 않습니다.');
      return { ...r, fate: '확인', why: '피보전권리에 따라 다릅니다.' };
    }
    if (r.kind === '가등기' && /가등기/.test(item.found?.special || '')) return { ...r, fate: '확인', why: '공고에 이 가등기의 조건이 따로 적혀 있습니다.' };
    return { ...r, fate: '소멸', why: '말소기준권리보다 늦습니다.' };
  });

  const security = rights.find(r => r.date && SECURITY.has(r.kind));
  const start = item.saleStart || rights.find(r => ['경매개시결정','공매공고'].includes(r.kind))?.date;
  const deadline = item.claimDeadline || null;
  let assumedMax = 0, amountUnknown = false; const burdens = [];
  // 임차인보다 앞선 채권. senior는 담보권 최고액, owed는 배분 명단에 실제로 청구한 금액, peers는 같은 순위로 비율대로 나누는 가압류다(대법원 92다30597).
  const ahead = day => { const L = rights.filter(r => r.date && r.date < (day || '9999')), held = L.filter(r => ['근저당권', '저당권', '담보가등기', '전세권'].includes(r.kind)), sum = (l, f) => l.reduce((s, r) => s + (f(r) || 0), 0); return { senior: sum(held, r => r.asked || r.amount), owed: sum(held, r => r.asked), peers: sum(L.filter(r => r.kind === '가압류'), r => r.asked || r.amount) }; };

  const tenants = (item.tenants || []).map(t => {
    const notes = [], out = { ...t, notes };
    const who = t.name || '임차인', only = t.kind === '전입자';
    if (!t.moveIn && !only) { missing.push(`${who} 전입일`); add('check', 'noDate', `${who}: 임차인${t.deposit ? `(보증금 ${won(t.deposit)})` : ''}의 전입일이 공개되지 않아 보증금을 떠안는지 모릅니다.`); return { ...out, power: null, assumed: null, summary: '전입일을 몰라 보증금을 떠안는지 판단할 수 없습니다.' }; }
    if (t.struck) { add('check', 'struck', `${who}: 전입세대 기록에 '말소'로 적힌 사람입니다. 지금도 전입해 있는지 확인하세요.`); return { ...out, power: null, assumed: null, summary: '전입세대 기록에 말소로 적혀 있습니다. 말소됐으면 떠안을 보증금이 없는 것이 보통입니다.' }; }
    if (!t.moveIn) { add('check', 'resident', `${who}: 전입자가 있다고 나오지만 전입일이 공개되지 않았습니다.`); return { ...out, power: null, assumed: null, summary: '전입일이 공개되지 않아 대항력을 판단할 수 없습니다.' }; }
    if (!base) return { ...out, power: null, assumed: null, summary: '말소기준권리가 없어 판단할 수 없습니다.' };
    if (!t.possession) notes.push('인도(점유)일이 없어 전입일에 입주한 것으로 봤습니다.');
    const met = t.possession && t.possession > t.moveIn ? t.possession : t.moveIn;
    out.effective = nextDay(met);                       // 다음 날 0시부터 대항력
    out.power = out.effective <= base.date;             // 기준권리는 그날 낮에 접수되므로 같은 날이면 임차인이 앞선다
    if (only) {
      if (!out.power) { out.assumed = 0; out.summary = '기준일보다 늦게 전입해 보증금을 떠안지 않습니다. 집을 비우는 절차는 필요합니다.'; return out; }
      if (item.ownerUse) { out.assumed = null; out.summary = `현황조사에 '${item.ownerUse}'라고 적혀 있습니다. 소유자 쪽 전입이면 떠안을 보증금이 없습니다.`; add('check', 'resident', `${who}: 기준일보다 먼저 전입했지만 소유자 쪽 사람으로 보입니다. 임차인이 아닌지만 확인하세요.`); return out; }
      amountUnknown = true; out.assumed = null; out.summary = '기준일보다 먼저 전입했습니다. 임차인이면 보증금을 떠안고, 소유자나 가족이면 떠안을 돈이 없습니다.';
      add('check', 'resident', `${who}: 기준일보다 먼저 전입한 사람입니다. 임차인인지 소유자 가족인지에 따라 결과가 달라집니다.`); return out;
    }
    const regBefore = !!(t.leaseRegistered && start && t.leaseRegistered < start);
    let claim = regBefore ? 'yes' : t.claimDate ? (deadline ? (t.claimDate <= deadline ? 'yes' : 'late') : 'unknown') : t.claimNone && (!isPublicSale || (deadline && deadline < today)) ? 'no' : 'unknown';
    out.claim = claim;
    if (regBefore) notes.push(isPublicSale ? '공매공고 전에 임차권등기를 마쳐 배분 대상입니다.' : '개시결정 전에 임차권등기를 마쳐 배당요구가 없어도 배당 대상입니다.');
    if (claim === 'late') notes.push('배당요구 종기 뒤에 신청해 배당받을 수 없습니다.');
    if (isOrg(t.name) && t.resident) notes.push(`보증기관이나 법인이 임차인 자리에 있고, 실제로 전입한 사람은 ${t.resident}입니다.`);
    if (claim === 'unknown') notes.push(t.claimDate ? '배당요구 종기를 확인하세요.' : '배당요구 여부를 확인하세요.');
    // 임차권등기를 마치면 확정일자를 몰라도 늦어도 등기한 날부터는 순위가 생긴다.
    const sealed = t.fixedDate || t.leaseRegistered || null; if (sealed) out.priority = sealed >= out.effective ? sealed : out.effective;
    if (!t.fixedDate && sealed) notes.push('확정일자가 공개되지 않아 임차권등기를 한 날을 순위로 잡았습니다.');
    out.small = smallTenant(t.deposit, security?.date, item.sido, today);
    if (out.small.known && out.small.eligible && claim === 'yes') {
      if (start && out.effective > start) notes.push('경매개시결정 뒤에 요건을 갖춰 소액임차인 최우선변제 대상이 아닙니다.');
      else if (isOrg(t.name)) notes.push('이름 길이로 보아 보증기관이나 법인이 임차인입니다. 소액임차인 우선변제는 계산에 넣지 않았습니다.');
      else { out.first = out.small.pay; notes.push(`소액임차인이면 세금보다 먼저 최대 ${won(out.small.pay)}까지 받습니다(낙찰가의 절반 한도).`); }
    }
    if (!out.power) {
      out.assumed = 0;
      out.summary = '대항력이 없어 보증금을 인수하지 않습니다. 집을 비우는 절차가 필요합니다.';
      if (met === base.date) notes.push('전입일이 말소기준일과 같습니다. 대항력은 다음 날 0시에 생깁니다.');
      return out;
    }
    out.assumed = t.deposit ?? null;
    if (t.deposit == null) amountUnknown = true; else assumedMax += t.deposit;
    if (t.waiver) {
      if (t.deposit != null) assumedMax -= t.deposit;
      out.assumed = 0;
      out.summary = t.waiverText ? '공고에 보증기관이 못 받은 보증금을 낙찰자에게 청구하지 않는다는 확약이 있습니다. 떠안을 보증금이 없는 것으로 계산했습니다.' : '보증기관 등의 대항력 포기 조건이 있다고 표시했습니다.';
      add('check', 'waiver', t.waiverText ? `${t.deposit ? `보증금 ${won(t.deposit)}을 떠안지 않는다는 계산은 ` : ''}공고에 적힌 보증기관의 확약 하나에 달려 있습니다.${/양수[^.]{0,60}한하여/.test(item.caution || '') ? ' 확약은 기관이 넘겨받은 보증금에만 적용된다고 적혀 있어, 나머지가 있으면 산 사람이 떠안습니다.' : ''}` : `${who}: 대항력 포기 조건이 매각물건명세서에 적혀 있는지 확인하세요.`);
    } else if (claim === 'yes' && sealed) {
      out.summary = '대항력이 있습니다. 배당에서 못 받은 보증금은 낙찰자가 인수합니다.';
      if (t.deposit != null) burdens.push({ who, deposit: t.deposit, mode: 'claim', first: out.first || 0, priority: out.priority, ...ahead(out.priority) });
      else add('check', 'tenantShort', `${who}: 배당이 모자라면 못 받은 보증금을 떠안습니다. 보증금이 공개되지 않았습니다.`);
    } else if (claim === 'unknown') {
      out.summary = '대항력이 있습니다. 배당요구를 했으면 배당에서 받고, 안 했으면 낙찰자가 전액 떠안습니다.';
      if (t.deposit != null) burdens.push({ who, deposit: t.deposit, mode: 'maybe', priority: out.priority || '9999', ...ahead(out.priority) });
      add('check', 'claim', `${who}: 대항력이 있고 배당요구가 아직 공개되지 않았습니다. ${t.deposit == null ? '금액을 모르는 보증금' : `보증금 ${won(t.deposit)}`}을 떠안을 수 있습니다.`);
    } else {
      const early = t.deposit != null && out.first >= t.deposit;
      out.summary = early ? '확정일자는 없지만 소액임차인이라 매각대금에서 먼저 받습니다. 떠안을 돈이 없을 것으로 계산했습니다.' : claim === 'yes' ? '확정일자가 없어 배당 순위가 없습니다. 보증금 대부분을 인수할 수 있습니다.' : '배당을 받지 못하므로 보증금 전액을 인수합니다.';
      if (t.deposit != null) burdens.push({ who, deposit: t.deposit, mode: 'sure', first: out.first || 0, priority: '9999' });
      if (early) { add('check', 'small', `${who}: 보증금 ${won(t.deposit)}이 소액임차인 우선변제로 모두 나간다고 계산했습니다. 배분요구 종기까지 살고 있어야 합니다.`); return out; }
      add(t.deposit != null ? 'cost' : 'danger', 'tenant', `${who}: 대항력 있는 임차인의 ${t.deposit == null ? '보증금을 인수합니다. 금액은 아직 모릅니다.' : `보증금 ${won(t.deposit)}을 인수합니다.`}`);
    }
    return out;
  });
  // 배당요구를 하지 않은 선순위 전세권의 돈도 낙찰자가 떠안는다. 전세권자가 임차권등기까지 한 경우가 많아, 금액이 같으면 한 계약으로 보고 한 번만 센다.
  for (const r of outRights) if (r.kind === '전세권' && r.fate === '인수' && r.amount && !burdens.some(b => b.deposit === r.amount)) { burdens.push({ who: r.holder || '전세권자', deposit: r.amount, mode: 'sure', first: 0, priority: '9999', right: true }); assumedMax += r.amount; }
  if (item.residentNote && !item.ownerUse && !tenants.some(t => t.power != null || t.kind === '전입자')) add('check', 'resident', '공고에 전입한 세대가 있다고 적혀 있지만 전입일이 아직 공개되지 않았습니다. 임차인이면 보증금을 떠안을 수 있습니다.');
  if (!tenants.length && !item.noTenants && !general && !item.residentNote) missing.push('임차인·점유자');
  if (tenants.some(t => t.power && t.assumed === null)) missing.push('임차보증금');
  if (isPublicSale && item.keepRights) add(/구분\s*지상권/.test(item.keepRights) ? 'check' : 'danger', 'keepRights', `공매재산명세서에 매각 뒤에도 남는 권리가 적혀 있습니다: ${item.keepRights}`);

  return { base: outRights.find(r => r.base) || null, rights: outRights, tenants, burdens, general, assumedMax, amountUnknown, issues, missing: [...new Set(missing)], securityDate: security?.date || null };
}

// 낙찰가가 price일 때 떠안을 보증금의 최소·최대. 배분요구한 임차인은 낙찰가에서 먼저 받는다.
// 최대는 임차인보다 앞선 담보권과 청구된 세금이 모두 먼저 배분된다고 보았을 때의 금액이다.
// 소액임차인 몫(first)은 세금보다도 먼저 나간다. 여럿이면 합쳐서 낙찰가의 절반까지다.
export function takeoverAt(burdens, price, taxes = 0) {
  const L = [...(burdens || [])].sort((x, y) => x.priority.localeCompare(y.priority)); let pool = price / 2;
  const F = L.map(b => { const f = Math.min(b.first || 0, pool); pool -= f; return f; }), early = F.reduce((s, f) => s + f, 0);
  let lo = 0, hi = 0, best = price - early, worst = taxes < 0 ? 0 : Math.max(0, price - early - taxes);
  L.forEach((b, n) => {
    const rest = b.deposit - F[n]; if (b.mode === 'sure') { lo += rest; hi += rest; return; }
    const got = (pot, first) => Math.min(rest, Math.round(Math.max(0, pot - (first || 0)) * (b.peers ? rest / (rest + b.peers) : 1)));
    const a = got(best, b.owed); best -= a; lo += rest - a;
    if (b.mode === 'maybe') { hi += b.deposit; return; }
    const w = got(worst, b.senior); worst -= w; hi += rest - w;
  });
  return { lo, hi };
}
