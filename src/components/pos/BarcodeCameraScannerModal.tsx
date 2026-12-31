import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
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
} from 'lucide-react';
import {
  checkStreamTorchSupported,
  describeCameraError,
  hasMultipleCameras,
  playCameraScanBeep,
  requestCameraStream,
  setStreamTorch,
} from '../../utils/cameraUtils';

interface BarcodeCameraScannerModalProps {
  title?: string;
  subtitle?: string;
  onScan: (code: string) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => {
      detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
    };
  }
}

export const BarcodeCameraScannerModal: React.FC<BarcodeCameraScannerModalProps> = ({
  title = 'اسکن بارکد با دوربین',
  subtitle = 'بارکد اتیکت لباس یا فیش را مقابل دوربین قرار دهید',
  onScan,
  onClose,
}) => {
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
  const [flashActive, setFlashActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const detectorRef = useRef<{ detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>> } | null>(null);
  const onScanRef = useRef(onScan);
  const soundRef = useRef(soundEnabled);
  const mountedRef = useRef(true);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      setLoading(true);

      if (typeof window !== 'undefined' && window.BarcodeDetector && !detectorRef.current) {
        try {
          detectorRef.current = new window.BarcodeDetector({
            formats: ['code_128', 'ean_13', 'ean_8', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
          });
        } catch {
          detectorRef.current = null;
        }
      }

      try {
        const stream = await requestCameraStream({ facingMode: mode });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        setTorchSupported(checkStreamTorchSupported(stream));
        void hasMultipleCameras().then((multi) => {
          if (mountedRef.current) setCanSwitchCamera(multi);
        });

        requestAnimationFrame(() => {
          const videoEl = videoRef.current;
          if (!videoEl) return;
          videoEl.srcObject = stream;
          videoEl.setAttribute('playsinline', 'true');
          void videoEl.play().catch(() => undefined);
        });

        const emitCode = (raw: string) => {
          const clean = raw.trim();
          if (!clean) return;
          const now = Date.now();
          if (lastScanRef.current.code === clean && now - lastScanRef.current.at < 1500) {
            return;
          }
          lastScanRef.current = { code: clean, at: now };
          setLastDetected(clean);
          setFlashActive(true);
          window.setTimeout(() => setFlashActive(false), 320);
          if (soundRef.current) {
            playCameraScanBeep('success');
          }
          onScanRef.current(clean);
        };

        let busy = false;
        const tick = async () => {
          if (!mountedRef.current || !streamRef.current) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0 && !busy) {
            busy = true;
            try {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                let found: string | null = null;
                if (detectorRef.current) {
                  try {
                    const barcodes = await detectorRef.current.detect(canvas);
                    if (barcodes.length > 0 && barcodes[0].rawValue) {
                      found = barcodes[0].rawValue;
                    }
                  } catch {
                    // Fallback to jsQR
                  }
                }
                if (!found) {
                  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                    inversionAttempts: 'dontInvert',
                  });
                  if (decoded?.data) {
                    found = decoded.data;
                  }
                }
                if (found) {
                  emitCode(found);
                }
              }
            } finally {
              busy = false;
            }
          }
          rafRef.current = requestAnimationFrame(() => {
            void tick();
          });
        };

        rafRef.current = requestAnimationFrame(() => {
          void tick();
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
      stopCamera();
    };
  }, [facingMode, startCamera, stopCamera]);

  const handleToggleTorch = async () => {
    const next = !torchOn;
    const ok = await setStreamTorch(streamRef.current, next);
    if (ok) setTorchOn(next);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScanRef.current(manualCode.trim());
    setManualCode('');
  };

  return (
    <div
      className="fixed inset-0 bg-[#171717]/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-3 z-50"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#EFEFEA] bg-[#FBFBF9] flex items-center justify-between gap-2">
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
              className="p-1.5 text-[#5C5C57] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-[#0F5C52]" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="p-1.5 text-[#8A8A82] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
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
                className="w-full py-2 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>اجازه دسترسی و باز کردن مستقیم دوربین</span>
              </button>
            </div>
          ) : (
            <div
              className={`relative rounded-xl overflow-hidden bg-[#171717] aspect-video flex items-center justify-center border-2 transition-colors ${
                flashActive ? 'border-[#22C55E]' : 'border-transparent'
              }`}
            >
              <video ref={videoRef} playsInline muted autoPlay className="w-full h-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
              <div className="absolute inset-x-10 inset-y-6 border-2 border-[#34D399] rounded-xl pointer-events-none shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              <div className="absolute inset-x-12 top-1/2 h-0.5 bg-[#34D399]/90 pointer-events-none animate-pulse" />

              {loading && (
                <div className="absolute inset-0 bg-[#171717]/80 flex flex-col items-center justify-center gap-2 text-white text-xs">
                  <Camera className="w-6 h-6 animate-pulse text-[#34D399]" />
                  <span>در حال باز کردن مستقیم دوربین...</span>
                </div>
              )}

              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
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
              <ScanLine className="w-4 h-4 text-[#8A8A82] absolute right-3 top-2.5" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="ورود دستی بارکد و Enter..."
                dir="ltr"
                className="ledger-input pr-9 pl-3 py-2 font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-semibold transition whitespace-nowrap"
            >
              ثبت کد
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
