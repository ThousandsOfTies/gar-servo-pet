import { bridgeClient } from '/components/panel-transport.js';
const panel = document.createElement('section');
panel.className = 'gamepad-section';
panel.innerHTML = `<p class="eyebrow">VIRTUALBOX · LINUX C PROGRAM</p><h2>VMで動かす</h2>
<p>実際のCプログラム → 仮想I2C → PCA9685。動作は有限回で自動終了します。</p>
<div class="preset-grid"><button data-vm="neutral">A · 中立</button><button data-vm="air-walk">X · 空中歩行（3周期）</button><button data-vm="stop" class="stop">B · 停止</button></div>
<p id="vm-status" role="status">VMへ接続中…</p>`;
document.querySelector('.intro').after(panel);
const pad = document.getElementById('gamepad');
const note = pad.nextElementSibling;
const originalNote = note.textContent;
let held = false;
let queued = Promise.resolve();
async function send(action) {
  // Keep release/stop behind an earlier start, even on a slow connection.
  queued = queued.catch(() => {}).then(async () => {
    const response = await fetch('/api/simulation', {method:'POST',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({action})});
    if (!response.ok) throw new Error(await response.text());
  });
  try { await queued; } catch (error) { document.getElementById('vm-status').textContent = `接続エラー: ${error.message}`; }
}
function syncMode() {
  const live = bridgeClient.mode === 'live';
  pad.toggleAttribute('disabled', !live || !bridgeClient.connected);
  if (!live) pad.removeAttribute('disabled');
  pad.setAttribute('button-x-label', live ? '空中歩行' : '対角ペア');
  pad.setAttribute('button-y-label', live ? '停止' : 'ウェーブ');
  note.textContent = live ? 'VM操作：A 中立 / X 空中歩行 / B・Y 停止。スティックは方向によらず空中歩行を開始し、離すと停止します。移動・旋回の歩容は未実装です。' : originalNote;
  document.querySelector('.page-footer').lastElementChild.textContent = '4サーボの可視化 · ブラウザデモ / VirtualBox';
  if (live) {
    document.getElementById('mode-description').textContent = 'VirtualBox内のCプログラムが出力したPWMを表示中。VMボタンとゲームパッドで操作できます。';
    document.getElementById('action-status').textContent = 'VMのPWMを表示中';
    document.getElementById('control-note').textContent = '個別スライダーはブラウザデモ用です。VMの動作は上のボタンで選択します。角度はPWMからの推定値です。';
  }
}
document.querySelectorAll('[data-vm]').forEach(button => button.addEventListener('click', () => {
  if (bridgeClient.mode !== 'live') document.getElementById('live-mode').click();
  send(button.dataset.vm);
}));
pad.addEventListener('gar-gamepad-input', ({detail}) => {
  if (bridgeClient.mode !== 'live') return;
  if (detail.type === 'stop') { held = false; send('stop'); }
  if (detail.type === 'button') send({a:'neutral', b:'stop', x:'air-walk', y:'stop'}[detail.button] || 'stop');
  if (detail.type === 'axes') {
    const active = detail.axes.some(value => value !== 0);
    if (active !== held) { held = active; send(active ? 'air-walk' : 'stop'); }
  }
});
for (const id of ['live-mode', 'demo-mode']) document.getElementById(id).addEventListener('click', () => { held = false; send('stop'); syncMode(); });
bridgeClient.addEventListener('connection', syncMode);
window.addEventListener('pagehide', () => fetch('/api/simulation', {method:'POST', keepalive:true, headers:{'Content-Type':'application/json'}, body:'{"action":"stop"}'}).catch(() => {}));
setInterval(async () => {
  try {
    const response = await fetch('/api/simulation');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const state = await response.json();
    document.getElementById('vm-status').textContent = state.error ? `エラー: ${state.error}` : `● ${state.backend} · ${state.running ? state.action + ' 実行中' : '待機 / PWM OFF'}`;
  } catch { document.getElementById('vm-status').textContent = 'VMに接続できません'; }
}, 1000);
document.getElementById('live-mode').click();
