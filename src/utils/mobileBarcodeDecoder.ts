import jsQR from 'jsqr';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';

export type ScanRoiMode = 'both' | 'barcode' | 'qr';

interface NativeBarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string; format?: string }>>;
}

type NativeBarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => NativeBarcodeDetectorLike;

const toEnglishDigits = (str: string): string =>
  (str || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));

/**
 * Pure-JS 1D barcode reader fallback for iPhone/iOS Safari (which lacks
 * native window.BarcodeDetector). 100% offline — zero WASM or CDN calls.
 */
function createZxing1DReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.CODE_128,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODABAR,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, false);
  reader.setHints(hints);
  return reader;
}

function createNativeDetector(): NativeBarcodeDetectorLike | null {
  try {
    const Ctor = (
      typeof window !== 'undefined'
        ? (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector
        : undefined
    );
    if (!Ctor) return null;
    return new Ctor({
      formats: ['qr_code', 'code_128', 'ean_13', 'ean_8', 'code_39', 'itf', 'upc_a', 'upc_e'],
    });
  } catch {
    return null;
  }
}

interface SourceRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes the EXACT visible source rectangle inside the video frame
 * corresponding to the centered green reticle, accounting for `object-cover`
 * cropping on portrait phones so neighboring garment barcodes never leak in.
 */
function computeVisibleRoiRect(
  video: HTMLVideoElement,
  mode: ScanRoiMode
): SourceRect {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const dispW = video.clientWidth || vw;
  const dispH = video.clientHeight || vh;

  const videoAspect = vw / vh;
  const dispAspect = dispW / dispH;

  // Portion of the raw video frame actually visible under CSS `object-cover`
  let visX = 0;
  let visY = 0;
  let visW = vw;
  let visH = vh;

  if (videoAspect > dispAspect) {
    visW = vh * dispAspect;
    visX = (vw - visW) / 2;
  } else if (videoAspect < dispAspect) {
    visH = vw / dispAspect;
    visY = (vh - visH) / 2;
  }

  // Match the on-screen reticle guide proportions
  let fracW = 0.8;
  let fracH = 0.62;
  if (mode === 'qr') {
    const side = Math.min(visW, visH) * 0.72;
    return {
      sx: Math.round(visX + (visW - side) / 2),
      sy: Math.round(visY + (visH - side) / 2),
      sw: Math.max(120, Math.round(side)),
      sh: Math.max(120, Math.round(side)),
    };
  } else if (mode === 'barcode') {
    fracW = 0.84;
    fracH = 0.44;
  }

  const sw = Math.max(140, Math.round(visW * fracW));
  const sh = Math.max(100, Math.round(visH * fracH));
  return {
    sx: Math.round(visX + (visW - sw) / 2),
    sy: Math.round(visY + (visH - sh) / 2),
    sw,
    sh,
  };
}

export interface VideoScanLoopOptions {
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  mode?: ScanRoiMode;
  intervalMs?: number;
  sameCodeCooldownMs?: number;
  confirm1DReads?: number;
  isActive: () => boolean;
  onDetected: (code: string, engine: 'native' | 'qr' | '1d') => void;
}

export interface VideoScanLoopController {
  stop: () => void;
  resetCooldown: () => void;
  hasNative1D: boolean;
}

/**
 * High-speed, battery-friendly, jitter-free barcode & QR scan loop.
 *
 * Key optimizations for mobile / iPhone Safari:
 * - Throttled (~95ms interval ≈ 10fps) instead of spinning at 60fps on main thread
 * - Crops strictly to the visible `object-cover` center reticle (ROI) so adjacent
 *   garment tags on a 3-column sheet do not flicker/conflict
 * - Downscales the canvas for ultra-fast jsQR (~6–12ms) + pure-JS ZXing 1D strip (~10–25ms)
 * - Uses native BarcodeDetector first on Chrome/Android for instant hardware decoding
 * - Requires 2 agreeing reads on 1D barcodes to eliminate blurry-frame false positives
 * - Instant 1-read accept on QR codes (Reed-Solomon checksum verified)
 */
export function startVideoScanLoop(options: VideoScanLoopOptions): VideoScanLoopController {
  const {
    video,
    canvas,
    mode = 'both',
    intervalMs = 95,
    sameCodeCooldownMs = 1700,
    confirm1DReads = 2,
    isActive,
    onDetected,
  } = options;

  const nativeDetector = createNativeDetector();
  const zxingReader = nativeDetector ? null : createZxing1DReader();
  const stripCanvas = document.createElement('canvas');

  let stopped = false;
  let timerId: number | null = null;
  let rafId: number | null = null;
  let busy = false;
  let frameCount = 0;

  let lastEmittedCode = '';
  let lastEmittedAt = 0;
  let pending1DCode = '';
  let pending1DCount = 0;
  let pending1DAt = 0;

  const shouldAccept = (raw: string, engine: 'native' | 'qr' | '1d'): string | null => {
    const clean = toEnglishDigits(raw || '').trim();
    if (!clean) return null;

    const now = Date.now();
    // Same-code cooldown prevents duplicate rapid fires while holding phone over tag
    if (
      clean.toLowerCase() === lastEmittedCode.toLowerCase() &&
      now - lastEmittedAt < sameCodeCooldownMs
    ) {
      return null;
    }

    // 1D barcodes need brief confirmation across 2 frames to prevent hand-shake misreads
    if (engine === '1d' && confirm1DReads > 1) {
      if (clean === pending1DCode && now - pending1DAt < 750) {
        pending1DCount += 1;
        pending1DAt = now;
      } else {
        pending1DCode = clean;
        pending1DCount = 1;
        pending1DAt = now;
      }
      if (pending1DCount < confirm1DReads) {
        return null;
      }
      pending1DCode = '';
      pending1DCount = 0;
    }

    lastEmittedCode = clean;
    lastEmittedAt = now;
    return clean;
  };

  const scheduleNext = () => {
    if (stopped || !isActive()) return;
    timerId = window.setTimeout(() => {
      timerId = null;
      if (stopped || !isActive()) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        void step();
      });
    }, intervalMs);
  };

  const step = async () => {
    if (stopped || !isActive()) return;

    if (
      video.readyState >= video.HAVE_CURRENT_DATA &&
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      !busy
    ) {
      busy = true;
      frameCount += 1;
      try {
        const roi = computeVisibleRoiRect(video, mode);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        if (ctx) {
          // 1. Native hardware BarcodeDetector (Chrome/Android/Edge) — fast & accurate on ROI
          if (nativeDetector) {
            const targetW = Math.min(720, roi.sw);
            const scale = targetW / roi.sw;
            const targetH = Math.max(80, Math.round(roi.sh * scale));
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }
            ctx.drawImage(video, roi.sx, roi.sy, roi.sw, roi.sh, 0, 0, targetW, targetH);

            try {
              const detected = await nativeDetector.detect(canvas);
              if (detected.length > 0 && detected[0].rawValue) {
                const format = detected[0].format || '';
                const engine: 'native' | 'qr' = format === 'qr_code' ? 'qr' : 'native';
                const accepted = shouldAccept(detected[0].rawValue, engine);
                if (accepted) {
                  onDetected(accepted, engine);
                }
                return;
              }
            } catch {
              // Fall through to pure-JS jsQR
            }
          }

          // 2. Fast downscaled jsQR (works everywhere including iOS Safari)
          const qrMaxW = 440;
          const qrScale = Math.min(1, qrMaxW / roi.sw);
          const qrW = Math.max(120, Math.round(roi.sw * qrScale));
          const qrH = Math.max(120, Math.round(roi.sh * qrScale));
          if (canvas.width !== qrW || canvas.height !== qrH) {
            canvas.width = qrW;
            canvas.height = qrH;
          }
          ctx.drawImage(video, roi.sx, roi.sy, roi.sw, roi.sh, 0, 0, qrW, qrH);

          const imgData = ctx.getImageData(0, 0, qrW, qrH);
          const qr = jsQR(imgData.data, qrW, qrH, {
            // Try normal dark-on-light most frames; check inverted every 4th frame
            inversionAttempts: frameCount % 4 === 0 ? 'attemptBoth' : 'dontInvert',
          });
          if (qr?.data) {
            const accepted = shouldAccept(qr.data, 'qr');
            if (accepted) {
              onDetected(accepted, 'qr');
            }
            return;
          }

          // 3. Pure-JS ZXing 1D Barcode reader fallback for iPhone/iOS Safari
          // Runs on a horizontal center strip matching the green laser line every other tick
          if (zxingReader && mode !== 'qr' && frameCount % 2 === 0) {
            const stripMaxW = 640;
            const stripH = Math.max(96, Math.round(roi.sh * 0.62));
            const stripSy = Math.round(roi.sy + (roi.sh - stripH) / 2);
            const stripScale = Math.min(1, stripMaxW / roi.sw);
            const outW = Math.max(200, Math.round(roi.sw * stripScale));
            const outH = Math.max(64, Math.round(stripH * stripScale));

            if (stripCanvas.width !== outW || stripCanvas.height !== outH) {
              stripCanvas.width = outW;
              stripCanvas.height = outH;
            }
            const sCtx = stripCanvas.getContext('2d', { willReadFrequently: true });
            if (sCtx) {
              sCtx.filter = 'contrast(1.35) grayscale(1)';
              sCtx.drawImage(video, roi.sx, stripSy, roi.sw, stripH, 0, 0, outW, outH);
              sCtx.filter = 'none';

              try {
                const lumSource = new HTMLCanvasElementLuminanceSource(stripCanvas);
                const bitmap = new BinaryBitmap(new HybridBinarizer(lumSource));
                const result = zxingReader.decode(bitmap);
                const text = result?.getText?.();
                if (text) {
                  const accepted = shouldAccept(text, '1d');
                  if (accepted) {
                    onDetected(accepted, '1d');
                  }
                }
              } catch {
                // NotFoundException on empty frames is expected
              } finally {
                zxingReader.reset();
              }
            }
          }
        }
      } finally {
        busy = false;
        scheduleNext();
      }
    } else {
      scheduleNext();
    }
  };

  scheduleNext();

  return {
    hasNative1D: Boolean(nativeDetector),
    resetCooldown: () => {
      lastEmittedCode = '';
      lastEmittedAt = 0;
      pending1DCode = '';
      pending1DCount = 0;
    },
    stop: () => {
      stopped = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
