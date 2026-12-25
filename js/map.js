// 네이버 지도(Client ID가 있을 때)와 기본 지도(OpenStreetMap)를 같은 방법으로 쓰게 감싼다.
// 핀: { id, lat, lng, cls, house, label, title, popup, line }. popup과 line은 이미 이스케이프된 HTML이다. 앞에 있는 핀일수록 먼저 볼 물건이다.
import { HOUSE } from './seoul.js';
const CENTER = [37.545, 126.99], W = 46, H = 42;

// 화면에서 겹치는 핀은 한 묶음으로 모은다. 확대하면 갈라진다. 묶음의 자리는 먼저 볼 물건의 자리다.
export function cluster(pins, z) {
  const s = 256 * 2 ** z, out = [];
  for (const p of pins) {
    const r = p.lat * Math.PI / 180, x = (p.lng + 180) / 360 * s, y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s, g = out.find(g => Math.abs(g.x - x) < W + 4 && Math.abs(g.y - y) < H + 4);
    if (g) g.list.push(p); else out.push({ x, y, lat: p.lat, lng: p.lng, list: [p] });
  }
  return out;
}
// 핀 위쪽은 종류, 아래쪽은 등급 색과 점수. 묶음은 위에 종류 색 띠, 가운데 건수, 아래에 먼저 볼 물건의 점수를 쓴다.
const kinds = l => [...new Set(l.map(p => p.house))];
const face = ({ list: l }) => l.length === 1 ? `<i class="k ${l[0].house}">${HOUSE[l[0].house]}</i><span>${l[0].label}</span>` : `<i class="ks">${kinds(l).map(k => `<b class="k ${k}"></b>`).join('')}</i><em>${l.length}건</em><span>${l[0].label === '–' ? '–' : `<small>대표</small>${l[0].label}`}</span>`;
const cls = ({ list: l }) => `pin ${l[0].cls}${l.length > 1 ? ' crowd' : ''}${l.length > 1 && l.some(p => /rough/.test(p.cls)) && !/rough/.test(l[0].cls) ? ' rough' : ''}`;
const title = ({ list: l }) => l.length === 1 ? l[0].title : `물건 ${l.length}건(${kinds(l).map(k => HOUSE[k]).join(', ')}). 가장 볼 만한 물건: ${l[0].title}. 눌러서 목록 보기`;
const apart = l => l.some(p => p.lat !== l[0].lat || p.lng !== l[0].lng);
const popup = ({ list: l }) => l.length === 1 ? l[0].popup : `<div class="plist"><p><strong>${l.length}건</strong>${apart(l) ? ' <button type="button" class="link" data-zoom>확대해서 나눠 보기</button>' : ' 같은 자리'}</p><ul>${l.map(p => `<li>${p.line}</li>`).join('')}</ul></div>`;
const box = l => { const a = l.map(p => p.lat), o = l.map(p => p.lng); return [Math.min(...a), Math.min(...o), Math.max(...a), Math.max(...o)]; };
// 휴대폰에서는 말풍선이 확대 단추에 가리므로 화면 아래 판에 띄운다.
const phone = () => matchMedia('(max-width:680px)').matches;
function sheet(el, html) {
  const w = el.closest('.mapwrap'), shut = () => w.querySelector('.msheet')?.remove(); shut(); if (!html) return;
  const d = document.createElement('div'); d.className = 'msheet'; d.innerHTML = `<button type="button" class="btn s" aria-label="목록 닫기">닫기</button><div>${html}</div>`; d.firstChild.onclick = shut; w.append(d);
}
// 동·층·호를 떼어 낸 주소
export const plainAddress = a => String(a || '').replace(/\(.*?\)/g, ' ').replace(/(제?[\dA-Za-z가-힣]*\d동)?\s*(제?지?하?\d+층)?\s*제?[\dA-Za-z\-]+호.*$/, '').replace(/\s+/g, ' ').trim();

let loading, denied = false;
const DENY = '네이버가 지도 키를 거절했습니다. 설정에서 Client ID와 Web 서비스 URL을 확인하세요.';
function loadNaver(id) {
  if (loading) return loading;
  loading = new Promise((ok, no) => {
    // 콜백은 naver 객체가 만들어지기 전에 불릴 수 있어, 객체가 생길 때까지 직접 확인한다.
    const until = Date.now() + 10000, s = document.createElement('script');
    const check = () => { const N = window.naver?.maps; if (N?.Map && N.Marker && N.InfoWindow && (N.Service?.geocode || Date.now() > until - 6000)) ok(N); else if (Date.now() > until) no(new Error('네이버 지도가 응답하지 않습니다.')); else setTimeout(check, 50); };
    s.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(id)}&submodules=geocoder`;
    s.onload = check;
    s.onerror = () => no(new Error('네이버 지도를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
    document.head.append(s);
  });
  return loading;
}

function naverMap(el, N, start) {
  const map = new N.Map(el, { center: new N.LatLng(...(start?.at || CENTER)), zoom: start?.zoom || 11, zoomControl: true, zoomControlOptions: { position: N.Position.TOP_LEFT } });
  const info = new N.InfoWindow({ content: '', borderWidth: 1, borderColor: '#b9c0ca', maxWidth: 260 });
  let marks = new Map(), size = '', pins = [], open = null, zoom = 0, moved = !!start, fitAt = 0;
  const bounds = l => { const [a, b, c, d] = box(l); return new N.LatLngBounds(new N.LatLng(a, b), new N.LatLng(c, d)); };
  // 모든 핀이 보이게 맞춘다. 사람이 지도를 움직인 뒤에는 크기가 바뀌어도 보던 곳을 지킨다.
  const fit = () => { if (!pins.length || !el.clientWidth) return; fitAt = Date.now(); moved = false; map.fitBounds(bounds(pins), { top: 50, right: 50, bottom: 60, left: 50, maxZoom: 14 }); };
  const draw = () => {
    zoom = map.getZoom(); info.close(); new Set(marks.values()).forEach(m => m.setMap(null)); marks = new Map();
    for (const g of cluster(pins, zoom)) {
      const m = new N.Marker({ map, position: new N.LatLng(g.lat, g.lng), title: title(g), icon: { content: `<div class="${cls(g)}" data-pin style="width:${W}px;height:${H}px">${face(g)}</div>`, size: new N.Size(W, H), anchor: new N.Point(W / 2, H / 2) } });
      N.Event.addListener(m, 'click', () => { open = g.list; if (phone()) return sheet(el, popup(g)); info.setContent(`<div class="npop">${popup(g)}</div>`); info.open(map, m); });
      for (const p of g.list) marks.set(p.id, m);
    }
  };
  N.Event.addListener(map, 'zoom_changed', () => { if (Date.now() - fitAt > 1000) moved = true; if (map.getZoom() !== zoom) draw(); });
  N.Event.addListener(map, 'dragend', () => { moved = true; });
  el.closest('.mapwrap').addEventListener('click', e => { if (e.target.closest?.('[data-zoom]')) { e.preventDefault(); sheet(el); map.fitBounds(bounds(open), { top: 60, right: 60, bottom: 60, left: 60, maxZoom: 18 }); } }, true);
  const resize = () => { const s = `${el.clientWidth}x${el.clientHeight}`; if (!el.clientWidth || s === size) return; size = s; map.setSize(new N.Size(el.clientWidth, el.clientHeight)); if (!moved) fit(); };
  const ro = new ResizeObserver(resize); ro.observe(el);
  N.Event.addListener(map, 'click', () => { info.close(); sheet(el); });
  return {
    kind: 'naver', resize, view: () => ({ at: [map.getCenter().lat(), map.getCenter().lng()], zoom: map.getZoom() }),
    setPins(list, keep) {
      pins = list; if (!keep) fit(); draw();
    },
    highlight(id, on) { const m = marks.get(id); if (!m) return; m.getElement()?.querySelector('[data-pin]')?.classList.toggle('on', on); m.setZIndex(on ? 900 : 0); },
    // 주소의 좌표. 못 찾거나 구가 다르면 null, 요청이 실패하면 undefined
    find: N.Service?.geocode && ((address, gu) => new Promise(ok => {
      const timer = setTimeout(() => ok(undefined), 8000);
      N.Service.geocode({ query: plainAddress(address) }, (st, res) => {
        clearTimeout(timer); if (st !== N.Service.Status.OK) return ok(undefined);
        const d = (res?.v2?.addresses || []).find(x => Number(x.x) && Number(x.y) && (!gu || `${x.jibunAddress} ${x.roadAddress}`.includes(gu)));
        ok(d ? { lat: Number(d.y), lng: Number(d.x) } : null);
      });
    })),
    destroy() { ro.disconnect(); map.destroy(); }
  };
}

function basicMap(el, start) {
  const L = window.L, map = L.map(el, { zoomControl: true, zoomSnap: .5 }).setView(start?.at || CENTER, start?.zoom || 11), layer = L.layerGroup().addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  let marks = new Map(), pins = [], open = null, moved = !!start, fitting = false, keys = false, last = null;
  const bounds = l => { const [a, b, c, d] = box(l); return L.latLngBounds([a, b], [c, d]); };
  const fit = () => { if (!pins.length || !el.clientWidth) return; fitting = true; map.fitBounds(bounds(pins), { padding: [30, 36], maxZoom: 14, animate: false }); fitting = moved = false; };
  const draw = () => {
    map.closePopup(); layer.clearLayers(); marks = new Map();
    for (const g of cluster(pins, map.getZoom())) {
      const m = L.marker([g.lat, g.lng], { icon: L.divIcon({ className: cls(g), html: face(g), iconSize: [W, H] }), title: title(g), alt: title(g) }).addTo(layer);
      if (phone()) m.on('click keypress', () => { open = g.list; sheet(el, popup(g)); });
      else m.bindPopup(popup(g), { maxWidth: 280, autoPanPaddingTopLeft: [50, 60] }).on('popupopen', () => { open = g.list; last = m; if (keys) m.getPopup().getElement().querySelector('.leaflet-popup-content a, .leaflet-popup-content button')?.focus(); });
      for (const p of g.list) marks.set(p.id, m);
    }
  };
  map.on('zoomend', () => { if (!fitting) moved = true; draw(); }); map.on('dragend', () => { moved = true; }); map.on('click', () => sheet(el));
  // 키보드로 연 말풍선은 초점을 옮겨 주고, Esc로 닫으면 핀으로 돌려보낸다.
  el.addEventListener('pointerdown', () => { keys = false; }, true); el.addEventListener('keydown', e => { keys = true; if (e.key === 'Escape' && el.querySelector('.leaflet-popup')) { e.stopPropagation(); map.closePopup(); last?._icon?.focus(); } }, true);
  el.closest('.mapwrap').addEventListener('click', e => { if (e.target.closest?.('[data-zoom]')) { e.preventDefault(); sheet(el); map.fitBounds(bounds(open).pad(.2), { maxZoom: 18 }); } }, true);
  return {
    kind: 'basic', view: () => ({ at: [map.getCenter().lat, map.getCenter().lng], zoom: map.getZoom() }), resize() { map.invalidateSize(); if (!moved) fit(); },
    setPins(list, keep) {
      pins = list; if (!keep) fit(); draw();
    },
    highlight(id, on) { marks.get(id)?._icon?.classList.toggle('on', on); },
    destroy() { map.remove(); }
  };
}

// onChange(지도, 안내문)는 처음 한 번, 그리고 네이버가 키를 거절해 기본 지도로 바뀔 때 다시 불린다.
// start: 지난번에 보던 곳. 있으면 핀에 맞추지 않고 그 자리에서 시작한다.
export function openMap(host, id, onChange, start) {
  let cur = null, dead = false;
  const box = () => { const d = document.createElement('div'); d.style.cssText = 'width:100%;height:100%'; host.replaceChildren(d); return d; };
  // 네이버는 키를 거절하면 자기 객체를 비우므로, 그 지도를 치우다가 오류가 날 수 있다.
  const drop = () => { try { cur?.destroy(); } catch { /* 이미 망가진 지도 */ } cur = null; };
  const use = (make, note) => { if (dead) return; drop(); cur = make(box(), start); onChange(cur, note); };
  const fallback = why => { if (cur?.kind !== 'basic') use(basicMap, denied ? DENY : why instanceof TypeError ? '네이버 지도를 그리지 못해 기본 지도를 보여줍니다.' : why.message); };
  if (!id) use(basicMap, '네이버 Client ID가 없어 임시 지도를 보여줍니다.');
  else {
    window.navermap_authFailure = () => { denied = true; loading = Promise.reject(new Error(DENY)); loading.catch(fallback); };
    loadNaver(id).then(N => denied || use((el, at) => naverMap(el, N, at), '')).catch(fallback);
  }
  return { destroy() { dead = true; drop(); } };
}
