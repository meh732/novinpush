import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ScanLine,
  X,
  AlertTriangle,
  Flashlight,
  SwitchCamera,
  RefreshCw,
  Volume2,
  VolumeX,
  CheckCircle2,
  ZoomIn,
} from 'lucide-react';
import {
  attachVideoStream,
  checkStreamTorchSupported,
  describeCameraError,
  getStreamZoomRange,
  hasMultipleCameras,
  playCameraScanBeep,
  requestCameraStream,
  setStreamTorch,
  setStreamZoom,
  triggerScanHaptic,
  useBodyScrollLock,
  type StreamZoomRange,
} from '../../utils/cameraUtils';
import {
  startVideoScanLoop,
  type VideoScanLoopController,
} from '../../utils/mobileBarcodeDecoder';

interface BarcodeCameraScannerModalProps {
  title?: string;
  subtitle?: string;
  onScan: (code: string) => void;
  onClose: () => void;
}

export const BarcodeCameraScannerModal: React.FC<BarcodeCameraScannerModalProps> = ({
  title = 'اسکن بارکد با دوربین',
  subtitle = 'بارکد اتیکت لباس یا فیش را داخل کادر سبز قرار دهید',
  onScan,
  onClose,
}) => {
  useBodyScrollLock(true);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [loading, setLoading] = useState(true);
  const [cameraError, setCameraError] = useState<{
    title: string;
    detail: string;
    isPermissionDenied: boolean;
  } | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [lastDetected, setLastDetected] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<StreamZoomRange | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [flashActive, setFlashActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<VideoScanLoopController | null>(null);
  const onScanRef = useRef(onScan);
  const soundRef = useRef(soundEnabled);
  const mountedRef = useRef(true);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  const stopCamera = useCallback(() => {
    if (scanLoopRef.current) {
      scanLoopRef.current.stop();
      scanLoopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setZoomed(false);
    setZoomRange(null);
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    onClose();
  }, [onClose, stopCamera]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      setLoading(true);

      try {
        const stream = await requestCameraStream({ facingMode: mode });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        setTorchSupported(checkStreamTorchSupported(stream));
        setZoomRange(getStreamZoomRange(stream));
        void hasMultipleCameras().then((multi) => {
          if (mountedRef.current) setCanSwitchCamera(multi);
        });

        requestAnimationFrame(() => {
          const videoEl = videoRef.current;
          const canvasEl = canvasRef.current;
          if (!videoEl || !canvasEl || !mountedRef.current || streamRef.current !== stream) {
            return;
          }
          attachVideoStream(videoEl, stream);

          scanLoopRef.current = startVideoScanLoop({
            video: videoEl,
            canvas: canvasEl,
            mode: 'both',
            intervalMs: 95,
            sameCodeCooldownMs: 1700,
            confirm1DReads: 2,
            isActive: () => mountedRef.current && streamRef.current === stream,
            onDetected: (clean) => {
              setLastDetected(clean);
              setFlashActive(true);
              if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
              flashTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current) setFlashActive(false);
              }, 340);
              triggerScanHaptic('success');
              if (soundRef.current) {
                playCameraScanBeep('success');
              }
              onScanRef.current(clean);
            },
          });
        });
      } catch (err) {
        if (!mountedRef.current) return;
        setCameraError(describeCameraError(err));
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    mountedRef.current = true;
    void startCamera(facingMode);
    return () => {
      mountedRef.current = false;
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      stopCamera();
    };
  }, [facingMode, startCamera, stopCamera]);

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

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setLastDetected(cleaned);
    triggerScanHaptic('success');
    onScanRef.current(cleaned);
    setManualCode('');
  };

  return (
    <div
      className="fixed inset-0 bg-[#171717]/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-3 z-50 overscroll-contain touch-none"
      onClick={handleClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden touch-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3 border-b border-[#EFEFEA] bg-[#FBFBF9] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-[#171717] truncate">{title}</h3>
              <p className="text-[11px] text-[#5C5C57] truncate">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'قطع صدای بوق اسکن' : 'روشن کردن صدای بوق اسکن'}
              className="p-2 text-[#5C5C57] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-[#0F5C52]" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-2 text-[#8A8A82] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
              aria-label="بستن"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {cameraError ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-bold text-amber-900">{cameraError.title}</div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">{cameraError.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="w-full py-2.5 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>اجازه دسترسی و باز کردن مستقیم دوربین</span>
              </button>
            </div>
          ) : (
            <div
              className={`relative rounded-xl overflow-hidden bg-[#171717] aspect-[4/3] sm:aspect-video flex items-center justify-center border-2 transition-colors ${
                flashActive ? 'border-[#22C55E]' : 'border-transparent'
              }`}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {/* Center ROI reticle matching the exact decoder crop */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`w-[80%] h-[62%] rounded-xl border-2 transition-colors shadow-[0_0_0_9999px_rgba(15,23,42,0.42)] relative overflow-hidden ${
                    flashActive ? 'border-[#22C55E]' : 'border-[#34D399]'
                  }`}
                >
                  <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-0.5 bg-[#34D399]/90 shadow-[0_0_8px_#34D399]" />
                </div>
              </div>

              {loading && (
                <div className="absolute inset-0 bg-[#171717]/80 flex flex-col items-center justify-center gap-2 text-white text-xs">
                  <Camera className="w-6 h-6 animate-pulse text-[#34D399]" />
                  <span>در حال باز کردن مستقیم دوربین...</span>
                </div>
              )}

              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                {zoomRange && (
                  <button
                    type="button"
                    onClick={() => void handleToggleZoom()}
                    className={`px-2 py-1.5 rounded-lg backdrop-blur-sm transition text-[11px] font-bold flex items-center gap-1 ${
                      zoomed
                        ? 'bg-[#34D399] text-[#06241F]'
                        : 'bg-[#171717]/70 text-white hover:bg-[#171717]'
                    }`}
                    title="بزرگ‌نمایی ۲ برابر برای اتیکت ریز"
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
                      torchOn
                        ? 'bg-amber-400 text-[#171717]'
                        : 'bg-[#171717]/70 text-white hover:bg-[#171717]'
                    }`}
                    title="چراغ قوه"
                  >
                    <Flashlight className="w-4 h-4" />
                  </button>
                )}
                {canSwitchCamera && (
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                    }
                    className="p-2 rounded-lg bg-[#171717]/70 hover:bg-[#171717] text-white backdrop-blur-sm transition"
                    title="تغییر دوربین جلو / عقب"
                  >
                    <SwitchCamera className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="pointer-events-none absolute bottom-2 inset-x-3 text-center">
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#171717]/70 text-white/95 text-[10px] font-medium backdrop-blur-sm">
                  بارکد یا QR را کاملاً داخل کادر سبز نگه دارید
                </span>
              </div>
            </div>
          )}

          {lastDetected && (
            <div className="text-xs text-[#0F5C52] bg-[#ECF5F3] border border-[#C6E2DC] rounded-lg px-3 py-2 flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-mono font-bold" dir="ltr">
                {lastDetected}
              </span>
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <ScanLine className="w-4 h-4 text-[#8A8A82] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="ورود دستی بارکد و Enter..."
                dir="ltr"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="ledger-input pr-9 pl-3 py-2.5 font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-semibold transition whitespace-nowrap"
            >
              ثبت کد
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
