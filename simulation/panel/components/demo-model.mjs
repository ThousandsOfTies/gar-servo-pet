import { emptyPca9685State } from './servo-model.mjs';
export function demoState(angles, enabled = true) {
  const state = emptyPca9685State();
  state.frequencyHz = 50;
  angles.slice(0, 4).forEach((value, channel) => {
    const angle = Number.isFinite(value) ? Math.max(0, Math.min(180, value)) : 90;
    state.channels[channel] = { channel, on: 0, off: Math.round((500 + angle / 180 * 2000) * 4096 * 50 / 1e6), fullOn: false, fullOff: !enabled };
  });
  return state;
}
export function sequenceAngles(name, seconds) {
  const a = 25 * Math.sin(seconds * Math.PI);
  if (name === 'diagonal') return [90 + a, 90 - a, 90 - a, 90 + a];
  if (name === 'wave') return [0, 1, 2, 3].map(i => 90 + 25 * Math.sin(seconds * Math.PI - i * Math.PI / 2));
  return [90, 90, 90, 90];
}

// Product-specific preview mapping; the reusable gamepad only emits axes.
export function gamepadAngles(x, y) {
  const bounded = v => Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  const forward = -bounded(y) * 25;
  const turn = bounded(x) * 15;
  return [90 + forward + turn, 90 - forward + turn,
    90 - forward - turn, 90 + forward - turn];
}

// This Product gives stop priority when the physical pad reports simultaneous input.
export function gamepadMotion(input) {
  if (input.type === 'stop' || input.pressedButtons?.includes('b')) return 'stop';
  return input.type === 'button' ? {a:'neutral', b:'stop', x:'diagonal', y:'wave'}[input.button] : undefined;
}
