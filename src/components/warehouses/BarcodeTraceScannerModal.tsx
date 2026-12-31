import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Flashlight,
  QrCode,
  ScanLine,
  SwitchCamera,
  Volume2,
  VolumeX,
  X,
  AlertTriangle,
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

const toEnglishDigits = (str: string): string =>
  (str || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));

interface BarcodeTraceScannerModalProps {
  onDetected: (code: string) => void;
  onClose: () => void;
}

/**
 * Fast, jitter-free camera scanner modal for tracing QR codes & 1D barcodes
 * (Code128 / EAN-13 / Code39) on both Android and iPhone Safari — 100% offline.
 */
export const BarcodeTraceScannerModal: React.FC<BarcodeTraceScannerModalProps> = ({
  onDetected,
  onClose,
}) => {
  useBodyScrollLock(true);

  const [manualCode, setManualCode] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cameraError, setCameraError] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [zoomRange, setZoomRange] = useState<StreamZoomRange | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<VideoScanLoopController | null>(null);
  const completedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const soundRef = useRef(soundEnabled);
  const mountedRef = useRef(true);

  // Keep latest callback ref so parent re-renders never restart the camera stream
  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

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
    setCameraActive(false);
    setTorchOn(false);
    setZoomed(false);
    setZoomRange(null);
  }, []);

  const emitCode = useCallback(
    (raw: string) => {
      if (completedRef.current) return;
      const clean = toEnglishDigits(raw || '').trim();
      if (!clean) return;
      completedRef.current = true;
      triggerScanHaptic('success');
      if (soundRef.current) playCameraScanBeep('success');
      stopCamera();
      onDetectedRef.current(clean);
    },
    [stopCamera]
  );

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      completedRef.current = false;
      setCameraError('');
      setLoading(true);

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
            isActive: () =>
              mountedRef.current && !completedRef.current && streamRef.current === stream,
            onDetected: (code) => {
              emitCode(code);
            },
          });
        });
      } catch (err) {
        stopCamera();
        if (!mountedRef.current) return;
        const info = describeCameraError(err);
        setCameraError(`${info.title} — ${info.detail}`);
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [emitCode, stopCamera]
  );

  useEffect(() => {
    mountedRef.current = true;
    void startCamera(facingMode);
    return () => {
      mountedRef.current = false;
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

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    emitCode(manualCode);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#171717]/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain touch-none"
      onClick={handleClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col border border-[#E5E5DF] overflow-hidden touch-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 bg-[#0F5C52] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">اسکن بارکد / QR برای رهگیری</h3>
              <p className="text-[11px] text-white/80 truncate">
                پشتیبانی کامل از بارکد خطی (Code128/EAN) و کد QR
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'قطع صدای بوق' : 'روشن کردن صدای بوق'}
              className="p-2 rounded-lg hover:bg-white/15 transition"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 opacity-70" />}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-2 rounded-lg hover:bg-white/15 transition"
              aria-label="بستن"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Camera Viewport */}
        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {cameraActive ? (
            <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-[#C6E2DC] aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-[80%] h-[62%] rounded-xl border-2 border-[#34D399] shadow-[0_0_0_9999px_rgba(11,20,18,0.45)] relative overflow-hidden">
                  <div className="inset-x-3 h-0.5 bg-[#34D399] shadow-[0_0_8px_#34D399] absolute top-1/2 -translate-y-1/2" />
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
                    className={`px-2 py-1.5 rounded-lg backdrop-blur-sm text-[11px] font-bold flex items-center gap-1 transition ${
                      zoomed ? 'bg-[#34D399] text-[#06241F]' : 'bg-slate-900/75 text-white'
                    }`}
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
                      torchOn ? 'bg-amber-400 text-[#171717]' : 'bg-slate-900/75 text-white'
                    }`}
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
                    className="p-2 rounded-lg bg-slate-900/75 text-white backdrop-blur-sm transition"
                  >
                    <SwitchCamera className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={stopCamera}
                className="absolute bottom-2.5 left-2.5 px-2.5 py-1.5 rounded-lg bg-slate-900/80 text-white text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-900 transition"
              >
                <CameraOff className="w-3.5 h-3.5" />
                <span>توقف دوربین</span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#D4D4CC] bg-[#FBFBF9] p-5 text-center space-y-2.5">
              {cameraError ? (
                <div className="flex items-start gap-2 text-right text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{cameraError}</span>
                </div>
              ) : (
                <div className="text-xs text-[#5C5C57]">دوربین متوقف است.</div>
              )}
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold transition"
              >
                <Camera className="w-4 h-4" />
                <span>روشن کردن مجدد دوربین</span>
              </button>
            </div>
          )}

          {/* Direct Code / Hardware Scanner Input */}
          <form onSubmit={handleManualSubmit} className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-[#5C5C57]">
              یا کد ارجاع زیر بارکد / شماره QR را تایپ یا با بارکدخوان بزنید:
            </label>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <ScanLine className="w-4 h-4 text-[#8A8A82] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="REF-... یا FAB-..."
                  className="w-full bg-[#FBFBF9] border border-[#D4D4CC] focus:border-[#0F5C52] rounded-lg pr-8 pl-2.5 py-2.5 text-xs font-mono font-bold text-[#171717] outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="px-4 py-2.5 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-50 text-white rounded-lg text-xs font-bold shrink-0 transition"
              >
                رهگیری
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
