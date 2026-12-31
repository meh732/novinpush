import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Flashlight,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  attachVideoStream,
  checkStreamTorchSupported,
  describeCameraError,
  hasMultipleCameras,
  requestCameraStream,
  setStreamTorch,
  useBodyScrollLock,
} from '../../utils/cameraUtils';

interface InAppCameraCaptureModalProps {
  title?: string;
  subtitle?: string;
  onCapture: (file: File) => void;
  onClose: () => void;
}

/**
 * Direct in-app live camera photo capture modal using getUserMedia.
 * Opens straight inside the app instead of launching the phone's standalone camera app.
 */
export const InAppCameraCaptureModal: React.FC<InAppCameraCaptureModalProps> = ({
  title = 'عکسبرداری مستقیم داخل برنامه',
  subtitle = 'تصویر را داخل کادر قرار دهید و دکمه ثبت عکس را بزنید',
  onCapture,
  onClose,
}) => {
  useBodyScrollLock(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState<{
    title: string;
    detail: string;
    isPermissionDenied: boolean;
  } | null>(null);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setErrorInfo(null);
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
        void hasMultipleCameras().then((multi) => {
          if (mountedRef.current) setCanSwitchCamera(multi);
        });
        requestAnimationFrame(() => {
          const video = videoRef.current;
          if (!video) return;
          attachVideoStream(video, stream);
        });
      } catch (err) {
        if (!mountedRef.current) return;
        setErrorInfo(describeCameraError(err));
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

  const handleTakePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setPreviewDataUrl(dataUrl);
    stopCamera();
  };

  const handleConfirmPhoto = async () => {
    if (!previewDataUrl) return;
    const res = await fetch(previewDataUrl);
    const blob = await res.blob();
    const file = new File([blob], `cheque-${Date.now()}.jpg`, { type: 'image/jpeg' });
    onCapture(file);
    onClose();
  };

  const handleRetake = () => {
    setPreviewDataUrl(null);
    void startCamera(facingMode);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#171717]/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain touch-none"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden touch-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#EFEFEA] bg-[#FBFBF9] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#171717] truncate">{title}</h3>
              <p className="text-[11px] text-[#5C5C57] truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 text-[#8A8A82] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {previewDataUrl ? (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-[#171717] border border-[#E5E5DF] aspect-[4/3]">
                <img
                  src={previewDataUrl}
                  alt="پیش‌نمایش عکس گرفته‌شده"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="py-2.5 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[#171717] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>گرفتن مجدد عکس</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmPhoto()}
                  className="py-2.5 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Check className="w-4 h-4" />
                  <span>تایید و پیوست تصویر</span>
                </button>
              </div>
            </div>
          ) : errorInfo ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-right">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-bold text-amber-900">{errorInfo.title}</div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">{errorInfo.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="w-full py-2 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>درخواست مجدد مجوز و باز کردن دوربین</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-[#171717] aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-4 border-2 border-white/60 rounded-xl" />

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

              <button
                type="button"
                disabled={!cameraActive || loading}
                onClick={handleTakePhoto}
                className="w-full py-3 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
              >
                <Camera className="w-4.5 h-4.5" />
                <span>ثبت عکس</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
