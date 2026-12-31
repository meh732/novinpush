/**
 * Shared utilities for seamless, direct in-app camera access (getUserMedia),
 * permission state detection, clear Persian error explanations, torch toggle,
 * and scan audio feedback.
 */

export type CameraPermissionHint = 'granted' | 'prompt' | 'denied' | 'unsupported';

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

export async function requestCameraStream(
  options: RequestCameraOptions = {}
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('UNSUPPORTED');
  }

  const facingMode = options.facingMode || 'environment';

  if (options.deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: options.deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch {
      // Fallback below
    }
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (err) {
    // If permission was explicitly denied, do NOT prompt again uselessly
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      throw err;
    }
    // Otherwise retry with the most permissive constraints (handles desktop webcams / iOS quirks)
    return await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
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

export async function hasMultipleCameras(): Promise<boolean> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return false;
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput').length > 1;
  } catch {
    return false;
  }
}

export function playCameraScanBeep(type: 'success' | 'warning' | 'error' = 'success'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type === 'error' ? 'sawtooth' : 'sine';
    osc.frequency.value = type === 'success' ? 1046 : type === 'warning' ? 660 : 280;
    gain.gain.setValueAtTime(0.09, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (type === 'error' ? 0.24 : 0.13));
    osc.start();
    osc.stop(ctx.currentTime + (type === 'error' ? 0.25 : 0.14));
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Ignore blocked audio contexts
  }
}
