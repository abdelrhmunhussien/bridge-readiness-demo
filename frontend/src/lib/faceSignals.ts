/**
 * On-device face presence, used only as a delivery observation.
 *
 * The model and WASM runtime are served from this app, so a venue without
 * network still gets the same behaviour. Detection runs at 5 frames per second
 * and never leaves the page: only a presence ratio is returned.
 *
 * There is deliberately no emotion, engagement or "confidence" output. "Face
 * not detected" means the landmarker found no face in a sampled frame; it does
 * not mean the candidate was disengaged.
 */

import type { FaceLandmarker } from "@mediapipe/tasks-vision";

export type FaceState = "off" | "starting" | "present" | "absent" | "unavailable";

export type FaceAggregate = {
  facePresentRatio: number | null;
  offCameraRatio: number | null;
  blinkRatePerMin: number | null;
  smileRatio: number | null;
};

const SAMPLE_MS = 200; // 5 fps: enough for a presence ratio, cheap on a laptop.
const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/models/face_landmarker.task";

export class FaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private onState: ((state: FaceState) => void) | null = null;
  private lastVideoTime = -1;
  private present = 0;
  private total = 0;
  private active = false;
  private disposed = false;

  /** Load the model and begin sampling. Returns false instead of throwing. */
  async start(
    video: HTMLVideoElement,
    onState: (state: FaceState) => void,
  ): Promise<boolean> {
    this.dispose();
    this.disposed = false;
    this.video = video;
    this.onState = onState;
    onState("starting");

    try {
      const vision = await import("@mediapipe/tasks-vision");
      if (this.disposed) return false;
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
      if (this.disposed) return false;
      const options = {
        baseOptions: { modelAssetPath: MODEL_PATH },
        runningMode: "VIDEO" as const,
        numFaces: 1,
      };

      let landmarker: FaceLandmarker;
      try {
        landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          ...options,
          baseOptions: { ...options.baseOptions, delegate: "GPU" },
        });
      } catch {
        // Older integrated GPUs and some Safari builds reject the GPU delegate.
        landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          ...options,
          baseOptions: { ...options.baseOptions, delegate: "CPU" },
        });
      }
      if (this.disposed) {
        landmarker.close();
        return false;
      }
      this.landmarker = landmarker;
    } catch {
      if (!this.disposed) this.onState?.("unavailable");
      this.landmarker = null;
      return false;
    }

    this.timer = setInterval(() => this.sample(), SAMPLE_MS);
    return true;
  }

  private sample(): void {
    const video = this.video;
    const landmarker = this.landmarker;
    if (!video || !landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return;
    }
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;

    try {
      const result = landmarker.detectForVideo(video, performance.now());
      const found = result.faceLandmarks.length > 0;
      if (this.active) {
        this.total += 1;
        if (found) this.present += 1;
        this.onState?.(found ? "present" : "absent");
      }
    } catch {
      this.onState?.("unavailable");
    }
  }

  /** Start counting frames for the take that is about to begin. */
  begin(): void {
    this.present = 0;
    this.total = 0;
    this.active = true;
  }

  /** Stop counting and return the aggregate, or null when nothing was sampled. */
  end(): FaceAggregate | null {
    this.active = false;
    if (this.total === 0) return null;
    const facePresentRatio = this.present / this.total;
    return {
      facePresentRatio,
      offCameraRatio: 1 - facePresentRatio,
      blinkRatePerMin: null,
      smileRatio: null,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.active = false;
    try {
      this.landmarker?.close();
    } catch {
      // Closing an already-closed runtime is harmless.
    }
    this.landmarker = null;
    this.video = null;
    this.onState = null;
  }
}
