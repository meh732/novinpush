import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  QrCode,
  RefreshCw,
  SwitchCamera,
  Volume2,
  VolumeX,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  attachVideoStream,
  checkStreamTorchSupported,
  describeCameraError,
  getStreamZoomRange,
  hasMultipleCameras,
  isTouchDevice,
  playCameraScanBeep,
  requestCameraStream,
  setStreamTorch,
  setStreamZoom,
  triggerScanHaptic,
  type StreamZoomRange,
} from '../../utils/cameraUtils';
import {
  startVideoScanLoop,
  type VideoScanLoopController,
} from '../../utils/mobileBarcodeDecoder';

const toEnglishDigits = (str: string): string =>
  (str || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));

export interface QrScanFeedback {
  type: 'success' | 'warning' | 'error';
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface InlineQrScannerBoxProps {
  title?: string;
  subtitle?: string;
  placeholder?: string;
  onScanCode: (code: string) => QrScanFeedback;
  autoFocusInput?: boolean;
  disabled?: boolean;
  accent?: 'emerald' | 'blue' | 'amber' | 'violet';
  extraRight?: React.ReactNode;
}

export const InlineQrScannerBox: React.FC<InlineQrScannerBoxProps> = ({
  title = 'اسکن لیبل QR / بارکد با دوربین یا بارکدخوان',
  subtitle = 'لیبل طاقه یا کامپکت را با بارکدخوان لیزری بزنید یا دوربین گوشی را روشن کنید.',
  placeholder = 'کد QR / بارکد را اسکن یا تایپ کنید و Enter بزنید',
  onScanCode,
  autoFocusInput = false,
  disabled = false,
  accent = 'blue',
  extraRight,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [feedback, setFeedback] = useState<QrScanFeedback | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [zoomRange, setZoomRange] = useState<StreamZoomRange | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [flashActive, setFlashActive] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<VideoScanLoopController | null>(null);
  const onScanRef = useRef(onScanCode);
  const soundRef = useRef(soundEnabled);
  const mountedRef = useRef(true);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onScanRef.current = onScanCode;
  }, [onScanCode]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    // Only auto-focus on non-touch desktop/laser-gun setups so iPhone never jumps & opens keyboard
    if (autoFocusInput && !disabled && !isTouchDevice()) {
      inputRef.current?.focus();
    }
  }, [autoFocusInput, disabled]);

  const stopCamera = useCallback(() => {
    if (scanLoopRef.current) {
      scanLoopRef.current.stop();
      scanLoopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setZoomed(false);
    setZoomRange(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      stopCamera();
    };
  }, [stopCamera]);

  const handleDetectedCode = useCallback((rawCode: string, fromCamera: boolean) => {
    const cleaned = toEnglishDigits(rawCode || '').trim();
    if (!cleaned) return;

    const result = onScanRef.current(cleaned);
    setFeedback(result);
    if (fromCamera) {
      setFlashActive(true);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setFlashActive(false);
      }, 320);
      triggerScanHaptic(result.type);
    }
    if (soundRef.current) {
      playCameraScanBeep(result.type);
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError('');
      try {
        const stream = await requestCameraStream({ facingMode: mode });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setCameraActive(true);
        setTorchSupported(checkStreamTorchSupported(stream));
        setZoomRange(getStreamZoomRange(stream));
        void hasMultipleCameras().then((multi) => {
          if (mountedRef.current) setCanSwitchCamera(multi);
        });

        requestAnimationFrame(() => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !mountedRef.current || streamRef.current !== stream) {
            return;
          }
          attachVideoStream(video, stream);

          scanLoopRef.current = startVideoScanLoop({
            video,
            canvas,
            mode: 'both',
            intervalMs: 95,
            sameCodeCooldownMs: 1700,
            confirm1DReads: 2,
            isActive: () => mountedRef.current && streamRef.current === stream,
            onDetected: (code) => {
              handleDetectedCode(code, true);
            },
          });
        });
      } catch (err) {
        stopCamera();
        const info = describeCameraError(err);
        setCameraError(`${info.title} — ${info.detail}`);
      }
    },
    [facingMode, handleDetectedCode, stopCamera]
  );

  const handleToggleTorch = async () => {
    const next = !torchOn;
    const ok = await setStreamTorch(streamRef.current, next);
    if (ok) setTorchOn(next);
  };

  const handleToggleZoom = async () => {
    if (!zoomRange) return;
    const nextZoomed = !zoomed;
    const target = nextZoomed
      ? Math.min(zoomRange.max, Math.max(zoomRange.min, 2))
      : zoomRange.min;
    const ok = await setStreamZoom(streamRef.current, target);
    if (ok) setZoomed(nextZoomed);
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      void startCamera(next);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const cleaned = toEnglishDigits(manualCode).trim();
    if (!cleaned) return;
    handleDetectedCode(cleaned, false);
    setManualCode('');
    if (!isTouchDevice()) {
      inputRef.current?.focus();
    }
  };

  const accentStyles = {
    blue: {
      wrapper: 'bg-blue-50/60 border-blue-200',
      iconBg: 'bg-blue-600 text-white',
      btn: 'bg-blue-600 hover:bg-blue-700 text-white',
      ring: 'focus:ring-blue-500/20 focus:border-blue-500',
    },
    emerald: {
      wrapper: 'bg-emerald-50/60 border-emerald-200',
      iconBg: 'bg-emerald-600 text-white',
      btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      ring: 'focus:ring-emerald-500/20 focus:border-emerald-500',
    },
    amber: {
      wrapper: 'bg-amber-50/60 border-amber-200',
      iconBg: 'bg-amber-600 text-white',
      btn: 'bg-amber-600 hover:bg-amber-700 text-white',
      ring: 'focus:ring-amber-500/20 focus:border-amber-500',
    },
    violet: {
      wrapper: 'bg-violet-50/60 border-violet-200',
      iconBg: 'bg-violet-600 text-white',
      btn: 'bg-violet-600 hover:bg-violet-700 text-white',
      ring: 'focus:ring-violet-500/20 focus:border-violet-500',
    },
  }[accent];

  return (
    <div className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 ${accentStyles.wrapper}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${accentStyles.iconBg}`}>
            <QrCode className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-black text-slate-800 truncate">{title}</h4>
            <p className="text-[11px] text-slate-600 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {extraRight}
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'قطع صدای بوق اسکن' : 'فعال‌سازی صدای بوق اسکن'}
            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (cameraActive) {
                stopCamera();
              } else {
                void startCamera(facingMode);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors shadow-sm disabled:opacity-50 ${
              cameraActive
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            <span>{cameraActive ? 'خاموش کردن دوربین' : 'اسکن با دوربین'}</span>
          </button>
        </div>
      </div>

      {/* Hardware Barcode Scanner / Manual Entry Input */}
      <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <QrCode className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={disabled}
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={placeholder}
            className={`w-full pr-9 pl-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-left focus:outline-none focus:ring-2 disabled:opacity-50 ${accentStyles.ring}`}
          />
        </div>
        <button
          type="submit"
          disabled={disabled || !manualCode.trim()}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-sm disabled:opacity-50 shrink-0 ${accentStyles.btn}`}
        >
          ثبت کد
        </button>
      </form>

      {/* Live Camera Preview */}
      {cameraActive && (
        <div
          className={`relative rounded-2xl overflow-hidden bg-slate-950 border-2 max-w-md mx-auto transition-colors ${
            flashActive ? 'border-emerald-400' : 'border-slate-800'
          }`}
        >
          <video
            ref={videoRef}
            className="w-full h-56 sm:h-64 object-cover"
            muted
            playsInline
            autoPlay
          />
          <canvas ref={canvasRef} className="hidden" />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className={`w-[80%] h-[62%] rounded-2xl border-2 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] relative overflow-hidden transition-colors ${
                flashActive ? 'border-emerald-300' : 'border-emerald-400/90'
              }`}
            >
              <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-0.5 bg-emerald-400/90" />
            </div>
          </div>

          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
            {zoomRange && (
              <button
                type="button"
                onClick={() => void handleToggleZoom()}
                className={`px-2 py-1.5 rounded-lg backdrop-blur-sm text-[11px] font-bold flex items-center gap-1 transition ${
                  zoomed ? 'bg-emerald-400 text-slate-950' : 'bg-slate-900/75 text-white'
                }`}
                title="بزرگ‌نمایی ۲ برابر"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span dir="ltr">{zoomed ? '2×' : '1×'}</span>
              </button>
            )}
            {torchSupported && (
              <button
                type="button"
                onClick={() => void handleToggleTorch()}
                className={`p-2 rounded-lg backdrop-blur-sm transition ${
                  torchOn ? 'bg-amber-400 text-slate-950' : 'bg-slate-900/75 text-white'
                }`}
                title="چراغ قوه"
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            {canSwitchCamera && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="p-2 rounded-lg bg-slate-900/75 text-white backdrop-blur-sm transition"
                title="تغییر دوربین جلو / عقب"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="absolute bottom-2 inset-x-2 flex items-center justify-between bg-slate-900/80 backdrop-blur-sm text-white text-[11px] px-3 py-1.5 rounded-xl">
            <span className="font-bold">لیبل QR یا بارکد را داخل کادر سبز نگه دارید</span>
            <button
              type="button"
              onClick={stopCamera}
              className="text-rose-300 hover:text-rose-200 font-bold"
            >
              بستن
            </button>
          </div>
        </div>
      )}

      {cameraError && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{cameraError}</span>
          </div>
          <button
            type="button"
            onClick={() => void startCamera(facingMode)}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-[11px] font-bold shrink-0 transition"
          >
            <RefreshCw className="w-3 h-3" />
            <span>تلاش مجدد</span>
          </button>
        </div>
      )}

      {/* Instant Scan Feedback */}
      {feedback && (
        <div
          className={`p-2.5 sm:p-3 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : feedback.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
          {feedback.actionLabel && feedback.onAction && (
            <button
              type="button"
              onClick={() => {
                feedback.onAction?.();
                setFeedback(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-white border border-current text-[11px] font-black hover:opacity-80 transition-opacity shrink-0"
            >
              {feedback.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
