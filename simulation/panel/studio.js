import './components/pca9685.js';
import './components/sg90.js';
import './components/gamepad.js';
import { bridgeClient } from './components/panel-transport.js';
import { channelPulse, emptyPca9685State, pca9685StateFromMessage, pulseToPreviewAngle } from './components/servo-model.mjs';
import { sequenceAngles, gamepadAngles, gamepadMotion } from './components/demo-model.mjs';

const $ = id => document.getElementById(id);
$('pca9685-1').transport = bridgeClient;
let angles = [90, 90, 90, 90];
let sequence = null;
let stickActive = false;
let elapsed = 0;
let phase = 0;
let last = performance.now();
let state = emptyPca9685State();
let lastRender = 0;
['左前', '右前', '左後', '右後'].forEach((label, i) => {
  const row = document.createElement('div');
  row.className = 'slider-row';
  row.innerHTML = `<label for="angle-${i}"><span>CH${i} · ${label}</span><output id="value-${i}">90°</output></label><input id="angle-${i}" type="range" min="0" max="180" step="1" value="90" aria-label="${label}サーボのデモ角度">`;
  row.querySelector('input').addEventListener('input', event => {
    $('gamepad').cancel();
    stickActive = false;
    sequence = null;
    angles[i] = Number(event.target.value);
    bridgeClient.publish(angles);
    $('action-status').textContent = 'マニュアル · 個別操作';
    markMotion(null);
  });
  $('sliders').append(row);
});
function markMotion(name) {
  document.querySelectorAll('[data-motion]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.motion === name)));
}
function stop() {
  $('gamepad').cancel();
  stickActive = false;
  sequence = null;
  bridgeClient.publish(angles, false);
  $('action-status').textContent = '停止 · デモのPWMをOFF';
  markMotion('stop');
}
function runMotion(name) {
  if (bridgeClient.mode !== 'demo') return;
  $('gamepad').cancel();
  stickActive = false;
  if (name === 'stop') { stop(); return; }
  elapsed = phase = 0;
  sequence = name === 'neutral' ? null : name;
  angles = [90, 90, 90, 90];
  bridgeClient.publish(angles);
  $('sequence-time').textContent = '00:00';
  $('action-status').textContent = { neutral: 'ニュートラル · 90°', diagonal: '対角ペア · FL＋RR / FR＋RL', wave: 'ウェーブ · 位相をずらして再生' }[name];
  markMotion(name);
}
document.querySelectorAll('[data-motion]').forEach(button => button.addEventListener('click', () => runMotion(button.dataset.motion)));
$('gamepad').addEventListener('gar-gamepad-input', ({ detail }) => {
  if (bridgeClient.mode !== 'demo') return;
  const motion = gamepadMotion(detail);
  if (motion) { runMotion(motion); return; }
  if (detail.type === 'axes') {
    const [x, y] = detail.axes;
    if (!x && !y) { stop(); return; }
    if (!stickActive) elapsed = 0;
    stickActive = true;
    sequence = null;
    angles = gamepadAngles(x, y);
    bridgeClient.publish(angles);
    $('action-status').textContent = 'ゲームパッド · スティック操作';
    markMotion(null);
  }
});
$('speed').addEventListener('input', () => $('speed-value').textContent = `${Number($('speed').value)}×`);
function select(mode) {
  $('gamepad').cancel();
  $('gamepad').toggleAttribute('disabled', mode !== 'demo');
  stickActive = false;
  sequence = null;
  elapsed = phase = 0;
  angles = [90, 90, 90, 90];
  $('demo-controls').disabled = mode !== 'demo';
  $('demo-mode').setAttribute('aria-pressed', String(mode === 'demo'));
  $('live-mode').setAttribute('aria-pressed', String(mode === 'live'));
  $('mode-description').textContent = mode === 'demo'
    ? 'スライダーで4つのサーボの動きを試せます。この画面の操作は実機へ送信されません。'
    : 'GARのPWM出力を受信して表示します。ライブ中は読み取り専用です。';
  $('control-note').textContent = mode === 'demo'
    ? 'デモの角度範囲は表示用です。実機の校正値ではありません。'
    : 'GAR web bridge上でこのpanelを開くと接続できます。角度はPWMからの推定で、実測値ではありません。';
  $('sequence-time').textContent = '00:00';
  markMotion(mode === 'demo' ? 'neutral' : null);
  bridgeClient.select(mode);
}
$('demo-mode').addEventListener('click', () => select('demo'));
$('live-mode').addEventListener('click', () => select('live'));
bridgeClient.addEventListener('connection', ({ detail }) => {
  $('connection').textContent = detail.mode === 'demo' ? '● LOCAL DEMO' : detail.connected ? '● GAR CONNECTED' : '○ BRIDGE 未接続';
  $('connection').classList.toggle('waiting', detail.mode === 'live' && !detail.connected);
  $('source').textContent = detail.mode === 'demo' ? 'LOCAL DEMO' : detail.connected ? 'GAR LIVE' : 'NO SIGNAL';
  $('action-status').textContent = detail.mode === 'demo' ? 'ニュートラル · 90°' : detail.connected ? '受信中 · 読み取り専用' : 'GAR bridgeの接続待ち';
});
bridgeClient.addEventListener('message', ({ detail }) => {
  state = pca9685StateFromMessage(detail, state);
  const pulses = state.channels.map(channel => channelPulse(channel, state.frequencyHz));
  $('active-count').textContent = `${pulses.filter(pulse => pulse.active).length} / 16`;
  $('frequency').textContent = state.frequencyHz ? `${state.frequencyHz.toFixed(1)} Hz` : '—';
  pulses.slice(0, 4).forEach((pulse, i) => {
    const angle = pulseToPreviewAngle(pulse.pulseUs);
    if (pulse.active) {
      $('angle-' + i).value = String(Math.round(angle));
      $('value-' + i).textContent = `${Math.round(angle)}°`;
    } else $('value-' + i).textContent = 'OFF';
  });
  const pulse = pulses[0];
  $('pulse-width').textContent = pulse.active ? `${Math.round(pulse.pulseUs)} µs` : 'SIGNAL OFF';
  const width = Math.max(1, Math.min(225, pulse.counts / 4096 * 240));
  $('waveform').setAttribute('d', !pulse.active ? 'M0 40H500' : pulse.counts === 4096 ? 'M0 8H500'
    : `M0 40H10V8H${10 + width}V40H250V8H${250 + width}V40H500`);
});
function tick(now) {
  const delta = Math.min((now - last) / 1000, .1);
  last = now;
  if ((sequence || stickActive) && bridgeClient.mode === 'demo') {
    elapsed += delta;
    phase += delta * Number($('speed').value);
    if (elapsed >= 20) { $('sequence-time').textContent = '00:20'; stop(); }
    else if (now - lastRender >= 40) {
      if (sequence) {
        angles = sequenceAngles(sequence, phase);
        bridgeClient.publish(angles);
      }
      $('sequence-time').textContent = `00:${String(Math.floor(elapsed)).padStart(2, '0')}`;
      lastRender = now;
    }
  }
  requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && (sequence || stickActive)) stop(); });
select(new URLSearchParams(location.search).get('mode') === 'live' ? 'live' : 'demo');
requestAnimationFrame(tick);
