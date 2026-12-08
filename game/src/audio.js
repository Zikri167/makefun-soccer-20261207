// Neon Rooftop Five — synthesized stadium sound. No audio files:
// kicks are low thumps, the whistle is a trilling tone, and the
// goal cheer is filtered noise swelling like a crowd. The context
// starts on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let crowdGain = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startCrowdAmbience();
    return true;
  }

  // A looping bed of filtered noise sits under the match like a
  // distant rooftop crowd; big moments swell it briefly.
  function startCrowdAmbience() {
    if (!ctx || crowdGain) return;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.05;
    src.connect(filter);
    filter.connect(crowdGain);
    crowdGain.connect(master);
    src.start();
  }

  function swellCrowd(amount, dur) {
    if (!ctx || !crowdGain) return;
    const t = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
    crowdGain.gain.linearRampToValueAtTime(amount, t + dur * 0.3);
    crowdGain.gain.linearRampToValueAtTime(0.05, t + dur);
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, gain, filterFreq, swell) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.7;
    const g = ctx.createGain();
    if (swell) {
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    } else {
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    }
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t);
  }

  function whistle(long) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 2200;
    lfo.frequency.value = 28;
    lfoGain.gain.value = 500;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    const dur = long ? 0.7 : 0.28;
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.02);
    lfo.stop(t + dur + 0.02);
  }

  function play(name) {
    if (muted) return;
    switch (name) {
      case 'kick':
        tone(120, 0.16, 'sine', 0.5, 45);
        noiseBurst(0.06, 0.12, 900, false);
        break;
      case 'pass':
        tone(190, 0.1, 'sine', 0.28, 90);
        break;
      case 'tackle':
        noiseBurst(0.12, 0.22, 500, false);
        tone(90, 0.12, 'triangle', 0.3, 55);
        break;
      case 'whiff':
        noiseBurst(0.08, 0.08, 1600, false);
        break;
      case 'foul':
        noiseBurst(0.14, 0.2, 420, false);
        tone(110, 0.14, 'triangle', 0.26, 70);
        break;
      case 'post':
        tone(740, 0.3, 'triangle', 0.25, 690);
        break;
      case 'save':
      case 'catch':
        tone(160, 0.12, 'sine', 0.3, 80);
        break;
      case 'whistle':
        whistle(false);
        break;
      case 'goal':
        whistle(false);
        break;
      case 'cheer':
        noiseBurst(1.8, 0.5, 1100, true);
        noiseBurst(1.2, 0.3, 1900, true);
        swellCrowd(0.22, 2.4);
        break;
      case 'momentum':
        tone(392, 0.14, 'triangle', 0.22, 523);
        setTimeout(() => tone(523, 0.14, 'triangle', 0.22, 659), 90);
        setTimeout(() => tone(659, 0.22, 'triangle', 0.26, 784), 180);
        swellCrowd(0.14, 1.4);
        break;
      case 'chip':
        tone(520, 0.3, 'sine', 0.2, 880);
        break;
      case 'through':
        noiseBurst(0.16, 0.14, 2400, false);
        break;
      case 'fulltime':
        whistle(true);
        noiseBurst(1.4, 0.35, 1000, true);
        break;
      case 'click':
        tone(660, 0.06, 'sine', 0.18, 880);
        break;
      default:
        break;
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  return { play, toggleMute, ensure, isMuted: () => muted };
}
