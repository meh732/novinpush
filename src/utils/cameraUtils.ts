import { useEffect } from 'react';

/**
 * Shared utilities for seamless, direct in-app camera access (getUserMedia),
 * iOS Safari stability, body scroll locking, continuous autofocus, torch/zoom,
 * haptic feedback, and shared AudioContext scan beep.
 */

export type CameraPermissionHint = 'granted' | 'prompt' | 'denied' | 'unsupported';

/**
 * Detects phones/tablets with coarse touch pointer so we can skip autoFocus
 * that would pop up the mobile keyboard and jump/zoom the viewport on load.
 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
      return true;
    }
    return navigator.maxTouchPoints > 0 && window.innerWidth < 1024;
  } catch {
    return false;
  }
}

/**
 * Locks background document scrolling on iOS Safari & Android while a modal
 * or camera overlay is open, preserving the exact scroll offset on close.
 */
export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    const body = document.body;
    const html = document.documentElement;
    const scrollY = window.scrollY || window.pageYOffset || 0;

    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';

    return () => {
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, [locked]);
}

export async function queryCameraPermission(): Promise<CameraPermissionHint> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'camera' as PermissionName,
      });
      if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
        return status.state;
      }
    }
  } catch {
    // Safari/older WebViews may reject querying camera permission; ignore gracefully.
  }
  return 'prompt';
}

export interface RequestCameraOptions {
  facingMode?: 'environment' | 'user';
  deviceId?: string;
}

/**
 * Safely nudges the camera track toward continuous autofocus / exposure /
 * white balance where supported (Chrome/Android and modern Safari).
 */
export async function applyCameraAutofocusHints(stream: MediaStream | null): Promise<void> {
  if (!stream) return;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return;
  try {
    const caps = (
      typeof track.getCapabilities === 'function' ? track.getCapabilities() : {}
    ) as {
      focusMode?: string[];
      exposureMode?: string[];
      whiteBalanceMode?: string[];
    };
    const advanced: Record<string, unknown> = {};
    if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
      advanced.focusMode = 'continuous';
    }
    if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
      advanced.exposureMode = 'continuous';
    }
    if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) {
      advanced.whiteBalanceMode = 'continuous';
    }
    if (Object.keys(advanced).length > 0) {
      await track.applyConstraints({
        advanced: [advanced as MediaTrackConstraintSet],
      });
    }
  } catch {
    // Ignore unsupported advanced constraints safely
  }
}

export async function requestCameraStream(
  options: RequestCameraOptions = {}
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('UNSUPPORTED');
  }

  const facingMode = options.facingMode || 'environment';
  let stream: MediaStream | null = null;

  if (options.deviceId) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: options.deviceId },
          width: { ideal: 1280, min: 640 },
          height: { ideal: 720, min: 480 },
        },
        audio: false,
      });
    } catch {
      // Fallback below
    }
  }

  if (!stream) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280, min: 640 },
          height: { ideal: 720, min: 480 },
        },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        throw err;
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
        },
        audio: false,
      }).catch(() =>
        navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        })
      );
    }
  }

  void applyCameraAutofocusHints(stream);
  return stream;
}

/**
 * Configures a <video> element for reliable inline live playback on iOS Safari
 * (no fullscreen takeover, no black frozen frame) and attaches the stream.
 */
export function attachVideoStream(
  videoEl: HTMLVideoElement | null,
  stream: MediaStream
): void {
  if (!videoEl) return;
  videoEl.muted = true;
  videoEl.autoplay = true;
  videoEl.playsInline = true;
  videoEl.setAttribute('playsinline', 'true');
  videoEl.setAttribute('webkit-playsinline', 'true');
  videoEl.setAttribute('muted', 'true');
  videoEl.setAttribute('autoplay', 'true');
  videoEl.setAttribute('disablepictureinpicture', 'true');
  videoEl.setAttribute('x-webkit-airplay', 'deny');
  if (videoEl.srcObject !== stream) {
    videoEl.srcObject = stream;
  }
  const playPromise = videoEl.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      // Retry shortly once metadata finishes loading on slower iOS devices
      window.setTimeout(() => {
        if (videoEl.srcObject === stream) {
          void videoEl.play().catch(() => undefined);
        }
      }, 150);
    });
  }
}

export function describeCameraError(err: unknown): {
  title: string;
  detail: string;
  isPermissionDenied: boolean;
} {
  const errObj = err as { name?: string; message?: string } | null;
  const name = errObj?.name || '';
  const msg = errObj?.message || '';

  if (msg === 'UNSUPPORTED' || !navigator.mediaDevices?.getUserMedia) {
    return {
      title: 'دوربین مستقیم در این محیط فعال نیست',
      detail:
        'مطمئن شوید صفحه با آدرس امن (HTTPS) باز شده یا از بارکدخوان USB / ورود دستی استفاده کنید.',
      isPermissionDenied: false,
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      title: 'مجوز دوربین داده نشده است',
      detail:
        'یک‌بار روی آیکون قفل / تنظیمات کنار نوار آدرس مرورگر بزنید، مجوز دوربین (Camera) را روی «Allow / مجاز» بگذارید و دکمه تلاش مجدد را بزنید تا همیشه داخل برنامه باز شود.',
      isPermissionDenied: true,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      title: 'دوربینی روی این دستگاه پیدا نشد',
      detail: 'لطفاً از بارکدخوان لیزری یا ورود دستی کد استفاده کنید.',
      isPermissionDenied: false,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      title: 'دوربین هم‌اکنون در برنامه دیگری باز است',
      detail: 'اپ دوربین یا تب دیگر را ببندید و دوباره تلاش کنید.',
      isPermissionDenied: false,
    };
  }

  return {
    title: 'امکان روشن کردن دوربین فراهم نشد',
    detail: 'دکمه تلاش مجدد را بزنید یا دسترسی دوربین مرورگر را بررسی کنید.',
    isPermissionDenied: false,
  };
}

export function checkStreamTorchSupported(stream: MediaStream | null): boolean {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as { torch?: boolean };
    return Boolean(caps?.torch);
  } catch {
    return false;
  }
}

export async function setStreamTorch(stream: MediaStream | null, enabled: boolean): Promise<boolean> {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [{ torch: enabled } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export interface StreamZoomRange {
  min: number;
  max: number;
  step: number;
}

export function getStreamZoomRange(stream: MediaStream | null): StreamZoomRange | null {
  if (!stream) return null;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== 'function') return null;
  try {
    const caps = track.getCapabilities() as {
      zoom?: { min?: number; max?: number; step?: number };
    };
    if (
      caps?.zoom &&
      typeof caps.zoom.min === 'number' &&
      typeof caps.zoom.max === 'number' &&
      caps.zoom.max > caps.zoom.min + 0.1
    ) {
      return {
        min: caps.zoom.min,
        max: caps.zoom.max,
        step: typeof caps.zoom.step === 'number' && caps.zoom.step > 0 ? caps.zoom.step : 0.1,
      };
    }
  } catch {
    // Ignore
  }
  return null;
}

export async function setStreamZoom(stream: MediaStream | null, zoom: number): Promise<boolean> {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [{ zoom } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export async function hasMultipleCameras(): Promise<boolean> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return false;
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput').length > 1;
  } catch {
    return false;
  }
}

export function triggerScanHaptic(type: 'success' | 'warning' | 'error' = 'success'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (type === 'success') {
      navigator.vibrate(35);
    } else if (type === 'warning') {
      navigator.vibrate([25, 40, 25]);
    } else {
      navigator.vibrate([50, 30, 50]);
    }
  } catch {
    // iOS Safari ignores vibrate cleanly
  }
}

// Single shared AudioContext so iOS Safari never hits the per-tab context limit after ~6 scans
let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => undefined);
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playCameraScanBeep(type: 'success' | 'warning' | 'error' = 'success'): void {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type === 'error' ? 'sawtooth' : 'sine';
    osc.frequency.value = type === 'success' ? 1046 : type === 'warning' ? 660 : 280;
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (type === 'error' ? 0.22 : 0.12));
    osc.start(now);
    osc.stop(now + (type === 'error' ? 0.23 : 0.13));
  } catch {
    // Ignore blocked audio contexts
  }
}
