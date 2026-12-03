/* 程序合成音效 + 循环 BGM（无外部资源，避免版权风险） */
(function (global) {
  "use strict";

  const AudioKit = {
    ctx: null,
    master: null,
    sfxBus: null,
    bgmBus: null,
    muted: false,
    started: false,
    volumes: {
      master: 0.85,
      bgm: 0.16,
      fire: 0.55,
      hit: 0.6,
      splash: 0.45,
      barrel: 0.16,
      limit: 0.2,
      turn: 0.22,
      over: 0.4
    },
    _bgmTimer: null,
    _bgmStep: 0,

    /* 采样音效：web 用 docs/音效 原文件；APK 内使用打包后的 ASCII 路径 */
    _samples: {},
    _sampleSrc: {
      fire: { web: "docs/音效/发射音效.mp3", asset: "fire.mp3" },
      hit: { web: "docs/音效/击中目标音效.mp3", asset: "hit.mp3" }
    },

    /* 首次用户交互后初始化，兼容浏览器自动播放限制 */
    init() {
      if (this.ctx) return;
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volumes.master;

      this.sfxBus = this.ctx.createGain();
      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = this.volumes.bgm;

      this.sfxBus.connect(this.master);
      this.bgmBus.connect(this.master);
      this.master.connect(this.ctx.destination);

      this._preload();
      this._preloadSamples();
      this.started = true;
    },

    resume() {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },

    _preload() {
      // 预热：创建一个静音短缓冲，促使音频上下文就绪，减少首次触发延迟
      const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
    },

    _preloadSamples() {
      if (typeof Audio === "undefined") return;
      const inAsset = global.location && global.location.protocol === "file:";
      Object.keys(this._sampleSrc).forEach((key) => {
        const src = this._sampleSrc[key];
        const el = new Audio(inAsset ? src.asset : src.web);
        el.preload = "auto";
        this._samples[key] = el;
      });
    },

    /* 播放采样音效；复制节点以支持同时叠加播放 */
    _playSample(key, vol) {
      const base = this._samples[key];
      if (!base) return;
      const node = base.cloneNode();
      node.volume = Math.max(0, Math.min(1, vol * this.volumes.master));
      const p = node.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    },

    setMuted(m) {
      this.muted = !!m;
      if (this.master) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volumes.master, this.ctx.currentTime, 0.02);
      }
      if (this.muted) this.stopBgm();
      else if (this.ctx) this.startBgm();
    },

    /* ---------- 基础发声工具 ---------- */
    _noiseBuffer(dur) {
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    },

    _noise(dur, gain, type, freqStart, freqEnd, q) {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer(dur);
      const flt = this.ctx.createBiquadFilter();
      flt.type = type || "lowpass";
      flt.frequency.setValueAtTime(freqStart, t);
      if (freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
      flt.Q.value = q || 0.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.sfxBus);
      src.start(t);
      src.stop(t + dur + 0.02);
      return g;
    },

    _tone(freq, dur, gain, type, slideTo, delay) {
      const t = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    },

    /* ---------- 游戏音效 ---------- */
    fire() {
      if (!this.started || this.muted) return;
      this._playSample("fire", this.volumes.fire);
    },

    hit() {
      if (!this.started || this.muted) return;
      this._playSample("hit", this.volumes.hit);
    },

    splash() {
      if (!this.started || this.muted) return;
      const v = this.volumes.splash;
      this._noise(0.35, v * 0.7, "bandpass", 900, 3200, 1.4);
      this._tone(420, 0.22, v * 0.25, "sine", 140);
      this._noise(0.5, v * 0.35, "lowpass", 1200, 200, 0.8);
    },

    barrel() {
      if (!this.started || this.muted) return;
      const v = this.volumes.barrel;
      // 短促齿轮/伺服声
      this._noise(0.035, v, "bandpass", 2400, 4200, 2.2);
      this._tone(680, 0.04, v * 0.35, "square", 520);
    },

    limit() {
      if (!this.started || this.muted) return;
      const v = this.volumes.limit;
      this._tone(180, 0.09, v, "square", 120);
      this._noise(0.06, v * 0.6, "lowpass", 900, 300, 0.7);
    },

    /* 落地/无效撞击：闷响，与落水区分 */
    land() {
      if (!this.started || this.muted) return;
      const v = this.volumes.limit;
      this._tone(150, 0.14, v * 0.8, "triangle", 70);
      this._noise(0.18, v * 0.8, "lowpass", 800, 200, 0.8);
    },

    turn() {
      if (!this.started || this.muted) return;
      const v = this.volumes.turn;
      this._tone(660, 0.1, v, "sine", 660);
      this._tone(990, 0.12, v * 0.8, "sine", 990, 0.08);
    },

    gameOver(win) {
      if (!this.started || this.muted) return;
      const v = this.volumes.over;
      const notes = win ? [523, 659, 784, 1046] : [392, 330, 262, 196];
      notes.forEach((f, i) => this._tone(f, 0.28, v * 0.6, "triangle", f, i * 0.13));
    },

    /* ---------- BGM：Am - F - C - G 循环，温和而有推进感 ---------- */
    startBgm() {
      if (!this.ctx || this._bgmTimer) return;
      if (this.bgmBus) this.bgmBus.gain.setTargetAtTime(this.volumes.bgm, this.ctx.currentTime, 0.15);
      this._bgmStep = 0;
      // 约 112 BPM 的十六分音符
      this._bgmTimer = setInterval(() => this._bgmTick(), 134);
    },

    stopBgm() {
      if (this._bgmTimer) {
        clearInterval(this._bgmTimer);
        this._bgmTimer = null;
      }
    },

    _chords: [
      { root: 110.00, notes: [220.00, 261.63, 329.63] }, // Am
      { root: 87.31, notes: [174.61, 220.00, 261.63] },  // F
      { root: 130.81, notes: [261.63, 329.63, 392.00] }, // C
      { root: 98.00, notes: [196.00, 246.94, 293.66] }   // G
    ],

    _bgmTick() {
      if (!this.ctx || this.muted) return;
      const step = this._bgmStep;
      const bar = Math.floor(step / 16) % 4;
      const s = step % 16;
      const chord = this._chords[bar];

      // 低音：每拍一下
      if (s % 4 === 0) this._bgmBass(chord.root, 0.3, 0.15);
      if (s === 6 || s === 14) this._bgmBass(chord.root * 2, 0.12, 0.05);

      // 和弦铺底：每小节一次
      if (s === 0) this._bgmPad(chord.notes, 2.1);

      // 柔和琶音
      const pattern = [0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2, 2, 1, 2, 1];
      this._bgmPluck(chord.notes[pattern[s]] * 2, 0.16, s % 4 === 0 ? 0.045 : 0.03);

      // 轻鼓：底鼓 / 军鼓 / 踩镲
      if (s === 0 || s === 8) this._bgmKick();
      if (s === 4 || s === 12) this._bgmSnare();
      if (s % 2 === 0) this._bgmHat(s % 4 === 0 ? 0.05 : 0.026);

      this._bgmStep = (step + 1) % 64;
    },

    _bgmBass(freq, dur, gain) {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      const flt = this.ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.value = 420;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.bgmBus);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    },

    _bgmPad(freqs, dur) {
      const t = this.ctx.currentTime;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.45);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      const flt = this.ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.value = 1100;
      flt.Q.value = 0.4;
      flt.connect(g);
      g.connect(this.bgmBus);
      freqs.forEach((f) => {
        const o = this.ctx.createOscillator();
        o.type = "triangle";
        o.frequency.value = f / 2;
        o.detune.value = (Math.random() - 0.5) * 8;
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      });
    },

    _bgmPluck(freq, dur, gain) {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      const flt = this.ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(2400, t);
      flt.frequency.exponentialRampToValueAtTime(900, t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.bgmBus);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    },

    _bgmKick() {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(46, t + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      osc.connect(g);
      g.connect(this.bgmBus);
      osc.start(t);
      osc.stop(t + 0.19);
    },

    _bgmSnare() {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer(0.12);
      const flt = this.ctx.createBiquadFilter();
      flt.type = "bandpass";
      flt.frequency.value = 1900;
      flt.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.bgmBus);
      src.start(t);
      src.stop(t + 0.14);
    },

    _bgmHat(gain) {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer(0.04);
      const flt = this.ctx.createBiquadFilter();
      flt.type = "highpass";
      flt.frequency.value = 7200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.bgmBus);
      src.start(t);
      src.stop(t + 0.05);
    }
  };

  global.AudioKit = AudioKit;
})(window);
