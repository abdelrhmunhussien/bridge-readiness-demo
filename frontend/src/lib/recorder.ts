/**
 * Records one answer and measures its delivery on the device.
 *
 * The browser measures what it can observe directly: how long the answer ran,
 * how much of it was speech, and where the pauses were. The server derives the
 * rates from those numbers, so a rate is reproducible and testable.
 *
 * This is energy-based voice activity detection, not speech recognition. It
 * cannot tell a thoughtful pause from a dropped connection, and a noisy room
 * will read as speech. That is why the report labels the reliability of every
 * delivery reading instead of presenting it as a grade.
 *
 * Nothing here analyses the face, and no audio leaves the browser until the
 * caller explicitly uploads the returned blob for transcription.
 */

export type SpeechMeasurement = {
  totalDurationMs: number;
  speechDurationMs: number;
  pauseDurationsMs: number[];
  sttConfidence: number | null;
};

const FRAME_MS = 50; // 20 samples per second is enough to place a pause.
const SPEECH_RMS = 0.015; // Above typical microphone noise floor, below speech.
const MIN_PAUSE_MS = 250; // Shorter gaps are word spacing, not hesitation.
const MAX_REASONABLE_PAUSE_MS = 20_000;

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

export function emptyMeasurement(): SpeechMeasurement {
  return {
    totalDurationMs: 0,
    speechDurationMs: 0,
    pauseDurationsMs: [],
    sttConfidence: null,
  };
}

export function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export function extensionForMimeType(mimeType: string): string {
  return mimeType.includes("mp4") ? "mp4" : "webm";
}

export class AnswerRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private samples: Float32Array<ArrayBuffer> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private startedAt = 0;
  private voiced: boolean[] = [];
  private mimeType = "";

  async start(stream: MediaStream): Promise<void> {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      throw new Error("No microphone track is available.");
    }

    this.mimeType = pickMimeType();
    const audioOnly = new MediaStream(audioTracks);
    this.recorder = new MediaRecorder(
      audioOnly,
      this.mimeType ? { mimeType: this.mimeType } : undefined,
    );
    this.chunks = [];
    this.voiced = [];
    this.recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
    this.recorder.start(250);
    this.startedAt = performance.now();

    // AudioContext is created inside the click handler that starts recording,
    // which satisfies autoplay policies in Chrome and Safari.
    const AudioContextCtor = window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextCtor) {
      this.audioContext = new AudioContextCtor();
      this.source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 1024;
      this.source.connect(this.analyser);
      this.samples = new Float32Array(this.analyser.fftSize);
      this.timer = setInterval(() => this.sample(), FRAME_MS);
    }
  }

  private sample(): void {
    const analyser = this.analyser;
    const samples = this.samples;
    if (!analyser || !samples) return;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let index = 0; index < samples.length; index += 1) {
      sum += samples[index] * samples[index];
    }
    const rms = Math.sqrt(sum / samples.length);
    this.voiced.push(rms >= SPEECH_RMS);
  }

  private measurement(): SpeechMeasurement {
    const totalDurationMs = Math.max(
      0,
      Math.round(performance.now() - this.startedAt),
    );
    const first = this.voiced.indexOf(true);
    const last = this.voiced.lastIndexOf(true);
    if (first === -1 || last === -1) {
      return { totalDurationMs, speechDurationMs: 0, pauseDurationsMs: [], sttConfidence: null };
    }

    let voicedFrames = 0;
    for (let index = first; index <= last; index += 1) {
      if (this.voiced[index]) voicedFrames += 1;
    }

    const pauseDurationsMs: number[] = [];
    let silentRun = 0;
    for (let index = first; index <= last; index += 1) {
      if (this.voiced[index]) {
        const pause = silentRun * FRAME_MS;
        if (pause >= MIN_PAUSE_MS) {
          pauseDurationsMs.push(Math.min(pause, MAX_REASONABLE_PAUSE_MS));
        }
        silentRun = 0;
      } else {
        silentRun += 1;
      }
    }

    return {
      totalDurationMs,
      speechDurationMs: Math.min(totalDurationMs, voicedFrames * FRAME_MS),
      pauseDurationsMs,
      sttConfidence: null,
    };
  }

  private stopMeter(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.source?.disconnect();
    this.source = null;
    this.analyser = null;
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
  }

  /** Stop recording and resolve with the audio blob plus measured timings. */
  async stop(): Promise<{ blob: Blob; measurement: SpeechMeasurement }> {
    this.stopMeter();
    const measurement = this.measurement();
    const recorder = this.recorder;
    const type = this.mimeType || "audio/webm";

    if (!recorder || recorder.state === "inactive") {
      return { blob: new Blob(this.chunks, { type }), measurement };
    }

    return await new Promise((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        resolve({ blob: new Blob(this.chunks, { type }), measurement });
        this.recorder = null;
        this.chunks = [];
      };
      recorder.onstop = settle;
      // A recorder that never fires onstop must not freeze the demo.
      setTimeout(settle, 3_000);
      recorder.stop();
    });
  }

  /** Discard the current take without returning audio. */
  cancel(): void {
    this.stopMeter();
    if (this.recorder && this.recorder.state !== "inactive") {
      this.recorder.stop();
    }
    this.recorder = null;
    this.chunks = [];
    this.voiced = [];
  }

  dispose(): void {
    this.cancel();
  }
}
