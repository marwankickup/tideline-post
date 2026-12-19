// audio.js — WebAudio engine hum, ring chime and landing thud for Tideline Post.
// One job: make the aircraft sound flown. Starts only after the first input.

export function createAudioEngine() {
  return { ctx: null, engineOsc: null, engineGain: null, engineFilter: null, started: false };
}

export function startAudioOnFirstInput(audio) {
  if (audio.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio.ctx = new Ctx();
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = "sawtooth";
    audio.engineFilter = audio.ctx.createBiquadFilter();
    audio.engineFilter.type = "lowpass";
    audio.engineFilter.frequency.value = 420;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(audio.engineFilter);
    audio.engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.ctx.destination);
    audio.engineOsc.start();
    audio.started = true;
  } catch (err) {
    audio.started = false;
  }
}

export function updateEngineHum(audio, plane) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const freq = plane.engineOn ? 42 + plane.throttle * 88 : 0;
  audio.engineOsc.frequency.setTargetAtTime(Math.max(freq, 1), t, 0.08);
  audio.engineFilter.frequency.setTargetAtTime(300 + plane.throttle * 900, t, 0.1);
  audio.engineGain.gain.setTargetAtTime(plane.engineOn ? 0.028 + plane.throttle * 0.05 : 0, t, 0.1);
}

export function playRingChime(audio) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  for (const [freq, delay] of [[880, 0], [1318, 0.09]]) {
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, t + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.35);
    osc.connect(gain); gain.connect(audio.ctx.destination);
    osc.start(t + delay); osc.stop(t + delay + 0.4);
  }
}

export function playLandingThud(audio, hard) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(hard ? 62 : 88, t);
  osc.frequency.exponentialRampToValueAtTime(34, t + 0.22);
  gain.gain.setValueAtTime(hard ? 0.3 : 0.16, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  osc.connect(gain); gain.connect(audio.ctx.destination);
  osc.start(t); osc.stop(t + 0.32);
}

export function playWarningBeep(audio) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = "square";
  osc.frequency.value = 1180;
  gain.gain.setValueAtTime(0.045, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  osc.connect(gain); gain.connect(audio.ctx.destination);
  osc.start(t); osc.stop(t + 0.13);
}
