import type { BackingSoundStyle, HitsoundPack } from '../types/index.ts';

export const LOOKAHEAD_INTERVAL_MS = 25;
export const SCHEDULE_AHEAD_SEC = 0.1;

export type ClockState = 'stopped' | 'playing' | 'paused';

export interface BeatEvent {
  beatIndex: number;
  audioTimeSec: number;
  songTimeMs: number;
}

export interface AudioClockOptions {
  context?: AudioContextLike;
  onBeatScheduled?: (event: BeatEvent) => void;
  disableAudioNodes?: boolean;
}

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface GainNodeLike {
  gain: AudioParamLike;
  connect(destination: unknown): unknown;
  disconnect?(): unknown;
}

export interface OscillatorNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  connect(destination: unknown): unknown;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike {
  buffer: AudioBufferLike | null;
  playbackRate?: AudioParamLike;
  connect(destination: unknown): unknown;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
  connect(destination: unknown): unknown;
}

export interface AudioContextLike {
  currentTime: number;
  sampleRate: number;
  state: AudioContextState;
  destination: AudioDestinationNode | unknown;
  resume(): Promise<void>;
  close?(): Promise<void>;
  decodeAudioData?(data: ArrayBuffer): Promise<AudioBufferLike>;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class AudioClock {
  private ctx: AudioContextLike | null = null;
  private injectedContext: AudioContextLike | null = null;
  private backingGain: GainNodeLike | null = null;
  private hitsoundGain: GainNodeLike | null = null;
  private lnReleaseGain: GainNodeLike | null = null;
  private audioTrackGain: GainNodeLike | null = null;
  private audioTrackBuffer: (AudioBufferLike & { duration?: number }) | null = null;
  private audioTrackSource: AudioBufferSourceNodeLike | null = null;
  private audioTrackVolume = 0.7;
  private playbackRate = 1.0;
  private subdivisionAccent: 'none' | 'triplet' | 'swing' = 'none';
  private noiseBuffer: AudioBufferLike | null = null;
  private disableAudioNodes: boolean;

  private state: ClockState = 'stopped';
  private bpm = 120;
  private audioOffsetMs = 0;
  private backingEnabled = true;
  private hitsoundEnabled = true;
  private hitsoundPack: HitsoundPack = 'soft_click';
  private lnReleaseTickEnabled = false;
  private lnReleaseTickVolume = 0.45;
  private backingVolume = 0.6;
  private hitsoundVolume = 0.55;
  private backingStyle: BackingSoundStyle = 'drums';

  // Anchor mapping: songTimeMs = ((audioTimeSec - playStartAudioTimeSec) * 1000) + baseSongTimeMs - audioOffsetMs
  private playStartAudioTimeSec = 0;
  private baseSongTimeMs = 0;
  private pausedSongTimeMs = 0;

  // Lookahead scheduler state
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private nextBeatIndex = 0;
  private nextBeatAudioTimeSec = 0;
  private onBeatScheduled?: (event: BeatEvent) => void;

  constructor(options: AudioClockOptions = {}) {
    this.injectedContext = options.context ?? null;
    this.onBeatScheduled = options.onBeatScheduled;
    this.disableAudioNodes = options.disableAudioNodes ?? false;
    if (this.injectedContext) {
      this.ctx = this.injectedContext;
      if (!this.disableAudioNodes) {
        this.initNodes(this.ctx);
      }
    }
  }

  public setOnBeatScheduled(cb?: (event: BeatEvent) => void): void {
    this.onBeatScheduled = cb;
  }

  private ensureContext(): AudioContextLike {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') {
      throw new Error('Web Audio API is unavailable outside the browser.');
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx() as unknown as AudioContextLike;
    this.ctx = ctx;
    if (!this.disableAudioNodes) {
      this.initNodes(ctx);
    }
    return ctx;
  }

  private initNodes(ctx: AudioContextLike): void {
    this.backingGain = ctx.createGain();
    this.backingGain.gain.value = this.backingEnabled ? this.backingVolume : 0;
    this.backingGain.connect(ctx.destination);

    this.hitsoundGain = ctx.createGain();
    this.hitsoundGain.gain.value = this.hitsoundEnabled ? this.hitsoundVolume : 0;
    this.hitsoundGain.connect(ctx.destination);

    this.lnReleaseGain = ctx.createGain();
    this.lnReleaseGain.gain.value = this.lnReleaseTickEnabled ? this.lnReleaseTickVolume : 0;
    this.lnReleaseGain.connect(ctx.destination);

    this.audioTrackGain = ctx.createGain();
    this.audioTrackGain.gain.value = this.audioTrackVolume;
    this.audioTrackGain.connect(ctx.destination);

    // Build reusable 100ms mono white-noise buffer
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.1));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private updateGainNodes(): void {
    if (!this.ctx) return;
    if (this.backingGain) {
      this.backingGain.gain.setValueAtTime(
        this.backingEnabled ? this.backingVolume : 0,
        this.ctx.currentTime
      );
    }
    if (this.hitsoundGain) {
      this.hitsoundGain.gain.setValueAtTime(
        this.hitsoundEnabled ? this.hitsoundVolume : 0,
        this.ctx.currentTime
      );
    }
    if (this.lnReleaseGain) {
      this.lnReleaseGain.gain.setValueAtTime(
        this.lnReleaseTickEnabled ? this.lnReleaseTickVolume : 0,
        this.ctx.currentTime
      );
    }
  }

  public getState(): ClockState {
    return this.state;
  }

  public getBpm(): number {
    return this.bpm;
  }

  public setBpm(bpm: number): void {
    const clamped = clamp(bpm, 30, 360);
    if (Math.abs(clamped - this.bpm) < 1e-6) return;
    this.bpm = clamped;
  }

  public getAudioOffsetMs(): number {
    return this.audioOffsetMs;
  }

  public setAudioOffsetMs(ms: number): void {
    this.audioOffsetMs = clamp(Math.round(ms), -200, 200);
  }

  public setBackingEnabled(enabled: boolean): void {
    this.backingEnabled = enabled;
    this.updateGainNodes();
  }

  public setBackingVolume(volume: number): void {
    this.backingVolume = clamp(volume, 0, 1);
    this.updateGainNodes();
  }

  public setBackingStyle(style: BackingSoundStyle): void {
    this.backingStyle = style;
  }

  public setHitsoundEnabled(enabled: boolean): void {
    this.hitsoundEnabled = enabled;
    this.updateGainNodes();
  }

  public setHitsoundVolume(volume: number): void {
    this.hitsoundVolume = clamp(volume, 0, 1);
    this.updateGainNodes();
  }

  public setHitsoundPack(pack: HitsoundPack): void {
    this.hitsoundPack = pack;
  }

  public setLnReleaseTickEnabled(enabled: boolean): void {
    this.lnReleaseTickEnabled = enabled;
    this.updateGainNodes();
  }

  public setLnReleaseTickVolume(volume: number): void {
    this.lnReleaseTickVolume = clamp(volume, 0, 1);
    this.updateGainNodes();
  }

  public setSubdivisionAccent(mode: 'none' | 'triplet' | 'swing'): void {
    this.subdivisionAccent = mode;
  }

  public setAudioTrackVolume(volume: number): void {
    this.audioTrackVolume = clamp(volume, 0, 1);
    if (this.ctx && this.audioTrackGain) {
      this.audioTrackGain.gain.setValueAtTime(this.audioTrackVolume, this.ctx.currentTime);
    }
  }

  public setPlaybackRate(rate: number): void {
    this.playbackRate = clamp(rate, 0.5, 1.5);
    if (this.audioTrackSource?.playbackRate && this.ctx) {
      this.audioTrackSource.playbackRate.setValueAtTime(this.playbackRate, this.ctx.currentTime);
    }
  }

  public hasAudioTrack(): boolean {
    return this.audioTrackBuffer !== null;
  }

  public getAudioTrackDurationSec(): number {
    return this.audioTrackBuffer?.duration ?? 0;
  }

  public async loadAudioTrack(arrayBuffer: ArrayBuffer): Promise<number> {
    const ctx = this.ensureContext();
    if (!ctx.decodeAudioData) {
      throw new Error('decodeAudioData is unavailable in this environment.');
    }
    const decoded = (await ctx.decodeAudioData(arrayBuffer.slice(0))) as AudioBufferLike & {
      duration?: number;
    };
    this.stopAudioTrackSource();
    this.audioTrackBuffer = decoded;
    return decoded.duration ?? 0;
  }

  public clearAudioTrack(): void {
    this.stopAudioTrackSource();
    this.audioTrackBuffer = null;
  }

  private stopAudioTrackSource(): void {
    if (this.audioTrackSource) {
      try {
        this.audioTrackSource.stop();
      } catch {
        // Ignore already-stopped nodes
      }
      this.audioTrackSource = null;
    }
  }

  private startAudioTrackAt(songTimeMs: number): void {
    this.stopAudioTrackSource();
    if (!this.ctx || !this.audioTrackBuffer || !this.audioTrackGain || this.disableAudioNodes) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.audioTrackBuffer;
    if (src.playbackRate) {
      src.playbackRate.setValueAtTime(this.playbackRate, this.ctx.currentTime);
    }
    src.connect(this.audioTrackGain);
    const delaySec = songTimeMs < 0 ? -songTimeMs / 1000 : 0;
    const offsetSec = songTimeMs > 0 ? (songTimeMs / 1000) * this.playbackRate : 0;
    src.start(this.ctx.currentTime + delaySec, offsetSec);
    this.audioTrackSource = src;
  }

  public getRawAudioTimeSec(): number {
    if (!this.ctx) return 0;
    return this.ctx.currentTime;
  }

  public audioTimeToSongTimeMs(audioTimeSec: number): number {
    if (this.state === 'playing') {
      return (
        (audioTimeSec - this.playStartAudioTimeSec) * 1000 +
        this.baseSongTimeMs -
        this.audioOffsetMs
      );
    }
    if (this.state === 'paused') {
      return this.pausedSongTimeMs;
    }
    return 0;
  }

  public getSongTimeMs(): number {
    if (this.state === 'playing' && this.ctx) {
      return this.audioTimeToSongTimeMs(this.ctx.currentTime);
    }
    if (this.state === 'paused') {
      return this.pausedSongTimeMs;
    }
    return 0;
  }

  /**
   * Starts playback from initialSongTimeMs (can be negative for lead-in countdown).
   */
  public play(initialSongTimeMs = 0, bpm?: number): void {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (bpm !== undefined) {
      this.bpm = clamp(bpm, 30, 360);
    }

    this.stopScheduler();
    this.baseSongTimeMs = initialSongTimeMs;
    this.playStartAudioTimeSec = ctx.currentTime;
    this.pausedSongTimeMs = initialSongTimeMs;
    this.state = 'playing';

    const beatDurationSec = 60 / this.bpm;
    // Align beat 0 to songTimeMs = 0 (before applying audioOffsetMs compensation).
    // If initialSongTimeMs is negative (e.g. -1000ms), beat 0 plays in +1.0s.
    const songZeroAudioTimeSec = this.playStartAudioTimeSec - this.baseSongTimeMs / 1000;
    if (initialSongTimeMs <= 0) {
      this.nextBeatIndex = 0;
      this.nextBeatAudioTimeSec = songZeroAudioTimeSec;
    } else {
      const elapsedBeats = Math.ceil(initialSongTimeMs / 1000 / beatDurationSec);
      this.nextBeatIndex = elapsedBeats;
      this.nextBeatAudioTimeSec = songZeroAudioTimeSec + elapsedBeats * beatDurationSec;
    }

    // Schedule immediately once, then maintain 25ms lookahead interval
    this.startAudioTrackAt(initialSongTimeMs);
    this.schedulerTick();
    this.schedulerTimer = setInterval(() => this.schedulerTick(), LOOKAHEAD_INTERVAL_MS);
  }

  public pause(): void {
    if (this.state !== 'playing') return;
    this.pausedSongTimeMs = this.getSongTimeMs();
    this.stopScheduler();
    this.stopAudioTrackSource();
    this.state = 'paused';
  }

  public resume(): void {
    if (this.state !== 'paused') return;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.baseSongTimeMs = this.pausedSongTimeMs + this.audioOffsetMs;
    this.playStartAudioTimeSec = ctx.currentTime;
    this.state = 'playing';

    const beatDurationSec = 60 / this.bpm;
    const currentSongSec = this.pausedSongTimeMs / 1000;
    const nextIdx = Math.max(0, Math.ceil(currentSongSec / beatDurationSec));
    this.nextBeatIndex = nextIdx;
    this.nextBeatAudioTimeSec =
      this.playStartAudioTimeSec + (nextIdx * beatDurationSec - currentSongSec);

    this.startAudioTrackAt(this.pausedSongTimeMs);
    this.schedulerTick();
    this.schedulerTimer = setInterval(() => this.schedulerTick(), LOOKAHEAD_INTERVAL_MS);
  }

  public stop(): void {
    this.stopScheduler();
    this.stopAudioTrackSource();
    this.state = 'stopped';
    this.pausedSongTimeMs = 0;
    this.baseSongTimeMs = 0;
    this.nextBeatIndex = 0;
  }

  /**
   * Manually executes one lookahead scheduler pass. Useful for deterministic unit tests.
   */
  public schedulerTick(): void {
    if (this.state !== 'playing' || !this.ctx) return;
    const horizon = this.ctx.currentTime + SCHEDULE_AHEAD_SEC;
    while (this.nextBeatAudioTimeSec < horizon) {
      const beatIndex = this.nextBeatIndex;
      const audioTimeSec = this.nextBeatAudioTimeSec;
      const songTimeMs = (audioTimeSec - this.playStartAudioTimeSec) * 1000 + this.baseSongTimeMs;

      if (audioTimeSec >= this.ctx.currentTime - 0.05) {
        this.scheduleBackingBeat(beatIndex, Math.max(this.ctx.currentTime, audioTimeSec));
      }

      if (this.onBeatScheduled) {
        this.onBeatScheduled({
          beatIndex,
          audioTimeSec,
          songTimeMs,
        });
      }

      this.nextBeatIndex += 1;
      this.nextBeatAudioTimeSec += 60 / this.bpm;
    }
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private scheduleBackingBeat(beatIndex: number, when: number): void {
    if (!this.ctx || !this.backingGain || !this.backingEnabled || this.disableAudioNodes) {
      return;
    }
    const beatInMeasure = ((beatIndex % 4) + 4) % 4;
    if (this.backingStyle === 'woodblock') {
      this.playWoodblock(when, beatInMeasure === 0);
    } else {
      this.playDrums(when, beatInMeasure);
    }

    // Subtle accented subdivision ticks for polyrhythm / triplet drills
    if (this.subdivisionAccent !== 'none') {
      const beatSec = 60 / this.bpm;
      if (this.subdivisionAccent === 'triplet') {
        this.playHiHat(when + beatSec / 3, 0.11);
        this.playHiHat(when + (2 * beatSec) / 3, 0.11);
      } else if (this.subdivisionAccent === 'swing') {
        this.playHiHat(when + (2 * beatSec) / 3, 0.13);
      }
    }
  }

  private playWoodblock(when: number, isDownbeat: boolean): void {
    if (!this.ctx || !this.backingGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = isDownbeat ? 1240 : 820;
    osc.frequency.setValueAtTime(startFreq, when);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.55, when + 0.035);

    gain.gain.setValueAtTime(isDownbeat ? 0.55 : 0.38, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.045);

    osc.connect(gain);
    gain.connect(this.backingGain);
    osc.start(when);
    osc.stop(when + 0.05);
  }

  private playDrums(when: number, beatInMeasure: number): void {
    if (!this.ctx || !this.backingGain) return;
    if (beatInMeasure === 0) {
      // Kick + soft hat
      this.playKick(when);
      this.playHiHat(when, 0.14);
    } else if (beatInMeasure === 2) {
      // Snare + hat
      this.playSnare(when);
      this.playHiHat(when, 0.14);
    } else {
      // Beats 1 & 3: crisp hi-hat
      this.playHiHat(when, 0.2);
    }
  }

  private playKick(when: number): void {
    if (!this.ctx || !this.backingGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.11);

    gain.gain.setValueAtTime(0.85, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.14);

    osc.connect(gain);
    gain.connect(this.backingGain);
    osc.start(when);
    osc.stop(when + 0.15);
  }

  private playSnare(when: number): void {
    if (!this.ctx || !this.backingGain) return;
    // Body tone
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, when);
    osc.frequency.exponentialRampToValueAtTime(110, when + 0.06);
    oscGain.gain.setValueAtTime(0.32, when);
    oscGain.gain.exponentialRampToValueAtTime(0.001, when + 0.075);
    osc.connect(oscGain);
    oscGain.connect(this.backingGain);
    osc.start(when);
    osc.stop(when + 0.08);

    // Noise snap
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, when);
      filter.Q.setValueAtTime(0.9, when);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.45, when);
      nGain.gain.exponentialRampToValueAtTime(0.001, when + 0.09);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.backingGain);
      noise.start(when);
      noise.stop(when + 0.1);
    }
  }

  private playHiHat(when: number, level: number): void {
    if (!this.ctx || !this.backingGain || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7500, when);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.035);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.backingGain);
    noise.start(when);
    noise.stop(when + 0.04);
  }

  /**
   * Zero-latency synthesized hitsound triggered on valid gameplay key press or preview.
   */
  public triggerHitsound(overridePack?: HitsoundPack): void {
    if (!overridePack && !this.hitsoundEnabled) return;
    if (this.disableAudioNodes) return;
    let ctx: AudioContextLike;
    try {
      ctx = this.ensureContext();
    } catch {
      return;
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const target = this.hitsoundGain;
    if (!target) return;
    // Allow preview even if hitsoundEnabled is toggled off
    const prevGain = this.hitsoundEnabled ? this.hitsoundVolume : Math.max(0.35, this.hitsoundVolume);
    if (overridePack && !this.hitsoundEnabled) {
      target.gain.setValueAtTime(prevGain, ctx.currentTime);
    }

    const pack = overridePack ?? this.hitsoundPack;
    const when = ctx.currentTime;

    if (pack === 'mechanical') {
      // Crisp Cherry-like tactile switch click
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(3400, when);
      osc.frequency.exponentialRampToValueAtTime(1100, when + 0.01);
      g.gain.setValueAtTime(0.45, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.012);
      osc.connect(g);
      g.connect(target);
      osc.start(when);
      osc.stop(when + 0.015);

      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(5200, when);
        filter.Q.setValueAtTime(2.2, when);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.55, when);
        ng.gain.exponentialRampToValueAtTime(0.001, when + 0.016);
        noise.connect(filter);
        filter.connect(ng);
        ng.connect(target);
        noise.start(when);
        noise.stop(when + 0.018);
      }
      return;
    }

    if (pack === 'clap') {
      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1650, when);
        filter.Q.setValueAtTime(1.2, when);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.75, when);
        ng.gain.exponentialRampToValueAtTime(0.001, when + 0.065);
        noise.connect(filter);
        filter.connect(ng);
        ng.connect(target);
        noise.start(when);
        noise.stop(when + 0.07);
      }
      return;
    }

    if (pack === 'woodblock') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1320, when);
      osc.frequency.exponentialRampToValueAtTime(680, when + 0.028);
      g.gain.setValueAtTime(0.6, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.036);
      osc.connect(g);
      g.connect(target);
      osc.start(when);
      osc.stop(when + 0.04);
      return;
    }

    if (pack === 'synth_tick') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1760, when);
      osc.frequency.exponentialRampToValueAtTime(440, when + 0.02);
      g.gain.setValueAtTime(0.28, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.024);
      osc.connect(g);
      g.connect(target);
      osc.start(when);
      osc.stop(when + 0.026);
      return;
    }

    // Default: soft_click
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2200, when);
    osc.frequency.exponentialRampToValueAtTime(900, when + 0.014);
    oscGain.gain.setValueAtTime(0.42, when);
    oscGain.gain.exponentialRampToValueAtTime(0.001, when + 0.018);
    osc.connect(oscGain);
    oscGain.connect(target);
    osc.start(when);
    osc.stop(when + 0.02);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(4200, when);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, when);
      nGain.gain.exponentialRampToValueAtTime(0.001, when + 0.022);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(target);
      noise.start(when);
      noise.stop(when + 0.025);
    }
  }

  /**
   * Optional distinct high-pitched tick when releasing an active LN cleanly.
   */
  public triggerLnReleaseTick(): void {
    if (!this.lnReleaseTickEnabled || this.disableAudioNodes) return;
    let ctx: AudioContextLike;
    try {
      ctx = this.ensureContext();
    } catch {
      return;
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!this.lnReleaseGain) return;
    const when = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3200, when);
    osc.frequency.exponentialRampToValueAtTime(1900, when + 0.018);
    g.gain.setValueAtTime(0.38, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.022);
    osc.connect(g);
    g.connect(this.lnReleaseGain);
    osc.start(when);
    osc.stop(when + 0.025);
  }

  /**
   * Single calibration click used by the interactive offset calibration modal.
   */
  public triggerCalibrationClick(isDownbeat = false): void {
    if (this.disableAudioNodes) return;
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      this.playWoodblock(ctx.currentTime, isDownbeat);
    } catch {
      // Ignore in headless environments without Web Audio
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx && !this.injectedContext && this.ctx.close) {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.backingGain = null;
    this.hitsoundGain = null;
    this.noiseBuffer = null;
  }
}
