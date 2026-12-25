import { $, esc, url } from './util.js';
import { layerOn, layerOff } from './layer.js';
// 온비드는 작은 사진 주소에 이 꼬리를 붙인다. 떼면 원본이 온다.
const big = u => u.replace(/&downloadImageKind=\w+/, '');
const NOPE = '<p class="pvnote">사진을 불러오지 못했습니다. 온비드가 잠시 응답하지 않거나 사진이 내려갔을 수 있습니다.</p>';
let list = [], at = 0, from = null, down = null;

const box = () => $('#pv');
// 도면과 위치도의 작은 글자를 볼 수 있게 키운다. 키운 동안에는 끌어서 옮긴다.
function zoom(on) { const s = $('.pvstage', box()), b = $('[data-pv=zoom]', box()); if (!s) return; s.classList.toggle('zoom', on); b.setAttribute('aria-pressed', on); b.textContent = on ? '원래 크기' : '확대'; if (on) { s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2; s.scrollTop = (s.scrollHeight - s.clientHeight) / 2; } }
function show(n) {
  zoom(false); at = (n + list.length) % list.length; const d = box(), s = $('.pvstage', d), img = new Image();
  $('.pvn', d).textContent = `${at + 1} / ${list.length}`; s.innerHTML = '<p class="pvnote">불러오는 중입니다.</p>';
  img.alt = `물건 사진 ${at + 1}`; img.referrerPolicy = 'no-referrer'; img.draggable = false; const mine = at;
  img.onload = () => { if (mine === at) s.replaceChildren(img); }; img.onerror = () => { if (mine === at) s.innerHTML = NOPE; }; img.src = big(list[at]);
  d.querySelectorAll('.pvt button').forEach((b, k) => { b.setAttribute('aria-current', k === at); if (k === at) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  if (list.length > 1) new Image().src = big(list[(at + 1) % list.length]);
}
export function openPhotos(photos, start, title, link) {
  list = photos; from = document.activeElement; const d = box(), many = list.length > 1;
  d.innerHTML = `<header><strong>${esc(title)}</strong><span class="pvn" aria-live="polite"></span>${link ? `<a class="btn s" href="${esc(link)}">자세히 보기</a>` : ''}<button class="btn s" data-pv="zoom" aria-pressed="false">확대</button><button class="btn s" data-pv="close">닫기</button></header>
  <div class="pvmain">${many ? '<button class="pvb" data-pv="-1" aria-label="이전 사진"><svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg></button>' : ''}<div class="pvstage"></div>${many ? '<button class="pvb" data-pv="1" aria-label="다음 사진"><svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg></button>' : ''}</div>
  <p class="pvtip">하얗게만 보이는 사진은 온비드에 올라온 파일이 비어 있는 것입니다.</p>${many ? `<div class="pvt">${list.map((p, k) => `<button data-pv="go" data-n="${k}" aria-label="사진 ${k + 1}"><img src="${url(p)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}`;
  if (!d.open) { d.showModal(); layerOn(() => d.close()); } show(start || 0); $('[data-pv=close]', d).focus();
}
export const closePhotos = () => { if (box().open) box().close(); };

const d = box();
d.addEventListener('click', e => { const b = e.target.closest('[data-pv]'); if (b) return b.dataset.pv === 'close' ? closePhotos() : b.dataset.pv === 'zoom' ? zoom(!$('.pvstage', d).classList.contains('zoom')) : show(b.dataset.pv === 'go' ? Number(b.dataset.n) : at + Number(b.dataset.pv)); const a = e.target.closest('a'); if (a) { e.preventDefault(); layerOff(a.hash); return closePhotos(); } if (e.target.matches('.pvstage img') && !down?.moved) return zoom(!$('.pvstage', d).classList.contains('zoom')); if (e.target.matches('#pv, .pvmain, .pvstage') && !down?.moved) closePhotos(); });
d.addEventListener('keydown', e => { if (list.length > 1 && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1)); } });
// 손가락으로 옆으로 밀면 넘긴다. 두 손가락으로 키우는 중에는 넘기지 않는다.
d.addEventListener('pointerdown', e => { down = e.isPrimary && e.target.closest('.pvmain') ? { x: e.clientX, y: e.clientY, sx: $('.pvstage', d).scrollLeft, sy: $('.pvstage', d).scrollTop, mouse: e.pointerType === 'mouse' } : null; });
d.addEventListener('pointermove', e => { if (!down?.mouse || !e.buttons) return; const s = $('.pvstage.zoom', d); if (s) { s.scrollLeft = down.sx - e.clientX + down.x; s.scrollTop = down.sy - e.clientY + down.y; } });
d.addEventListener('pointerup', e => { if (!down || !e.isPrimary) return; const x = e.clientX - down.x, y = e.clientY - down.y; down.moved = Math.hypot(x, y) > 8; if ($('.pvstage.zoom', d)) return; if (!down.mouse && y > 90 && y > Math.abs(x) * 1.5 && (window.visualViewport?.scale || 1) < 1.05) return closePhotos(); if (list.length > 1 && Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5 && (window.visualViewport?.scale || 1) < 1.05) show(at + (x < 0 ? 1 : -1)); });
d.addEventListener('close', () => { layerOff(); d.innerHTML = ''; list = []; from?.isConnected && from.focus({ preventScroll: true }); });
