// All sound is synthesised live with WebAudio — no files, no network.
// A puttering engine (two detuned saws through a low-pass), wind that
// rises with airspeed, and little musical cues for gates and landings.
// Everything is mute-safe: if the browser refuses a context, we fly silent.

let ctx = null;
let master = null;
let engineOsc = null;
let engineOsc2 = null;
let engineGain = null;
let windGain = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    // Wind: looping filtered noise.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(band);
    band.connect(windGain);
    windGain.connect(master);
    noise.start();
    return true;
  } catch {
    ctx = null;
    return false;
  }
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.5;
  return muted;
}

export function isMuted() { return muted; }

// Called every frame with the flight state.
export function updateEngine(throttle, speed, running) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const rpm = running ? 52 + throttle * 88 : 0;
  engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
  engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.11 : 0, t, 0.1);
  windGain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, speed - 30) * 0.0016), t, 0.15);
}

function tone(freq, at, dur, type = 'sine', vol = 0.18) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(vol, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

export function ringChime(centred) {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(880, t, 0.35, 'sine', 0.16);
  tone(1318, t + 0.09, 0.4, 'sine', 0.14);
  if (centred) tone(1760, t + 0.18, 0.55, 'sine', 0.13);
}

export function missBuzz() {
  if (!ctx) return;
  tone(196, ctx.currentTime, 0.28, 'triangle', 0.14);
}

export function touchdownThump(firm) {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(firm ? 68 : 92, t, 0.32, 'sine', 0.3);
  tone(523, t + 0.12, 0.3, 'triangle', 0.1);
}

export function crashNoise() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(55, t, 0.8, 'sawtooth', 0.22);
  tone(38, t + 0.05, 1.0, 'square', 0.16);
}

export function stallHorn(on) {
  if (!ctx || !on) return;
  tone(1244, ctx.currentTime, 0.16, 'square', 0.045);
}
