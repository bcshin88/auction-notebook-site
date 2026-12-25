// 사진이나 큰 지도가 떠 있을 때 뒤로 가기를 누르면 화면을 떠나지 않고 그것만 닫는다.
let close = null;
export const layerOn = fn => { close = fn; history.pushState({ layer: 1 }, ''); };
// 단추나 Esc로 닫았을 때. 쌓아 둔 기록 하나를 되돌리거나, 다른 화면으로 갈 때는 그 자리에 새 주소를 넣는다.
export const layerOff = to => { if (!close) return; close = null; if (to) location.replace(to); else if (history.state?.layer) history.back(); };
export const layerDrop = () => { close = null; };
addEventListener('popstate', () => { const f = close; close = null; f?.(); });
