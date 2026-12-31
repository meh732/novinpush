import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DispatchOrder, FabricLabel } from '../../types/accounting';
import { useAccounting } from '../../context/AccountingContext';
import { getWarehouseFullPath } from '../../utils/warehouseUtils';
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
  useBodyScrollLock,
  type StreamZoomRange,
} from '../../utils/cameraUtils';
import {
  startVideoScanLoop,
  type VideoScanLoopController,
} from '../../utils/mobileBarcodeDecoder';
import {
  Camera,
  QrCode,
  X,
  CheckCircle2,
  AlertCircle,
  ScanLine,
  PackageCheck,
  Trash2,
  Flashlight,
  SwitchCamera,
  Volume2,
  VolumeX,
  ZoomIn,
} from 'lucide-react';

interface QrScannerModalProps {
  dispatchOrder: DispatchOrder;
  onClose: () => void;
  onFinalized?: () => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  dispatchOrder,
  onClose,
  onFinalized,
}) => {
  useBodyScrollLock(true);

  const {
    dispatchOrders,
    fabricLabels,
    warehouses,
    scanLabelForDispatch,
    unscanLabelFromDispatch,
    finalizeWarehouseDispatch,
  } = useAccounting();

  const liveOrder = useMemo(
    () => dispatchOrders.find((d) => d.id === dispatchOrder.id) || dispatchOrder,
    [dispatchOrders, dispatchOrder]
  );

  const [manualCode, setManualCode] = useState('');
  const [clerkName, setClerkName] = useState('انباردار شیفت');
  const [warehouseNotes, setWarehouseNotes] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [zoomRange, setZoomRange] = useState<StreamZoomRange | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [finalizing, setFinalizing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<VideoScanLoopController | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const soundRef = useRef(soundEnabled);
  const flashTimerRef = useRef<number | null>(null);
  const scanLabelRef = useRef(scanLabelForDispatch);
  const liveOrderIdRef = useRef(liveOrder.id);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    scanLabelRef.current = scanLabelForDispatch;
    liveOrderIdRef.current = liveOrder.id;
  }, [scanLabelForDispatch, liveOrder.id]);

  useEffect(() => {
    if (!isTouchDevice()) {
      manualInputRef.current?.focus();
    }
  }, []);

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

  const handleCodeDetected = useCallback((code: string, fromCamera = false) => {
    const clean = code.trim();
    if (!clean) return;
    const res = scanLabelRef.current(liveOrderIdRef.current, clean);
    setScanFeedback({
      type: res.success ? 'success' : 'error',
      text: res.message,
    });
    if (fromCamera) {
      setFlashActive(true);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setFlashActive(false);
      }, 320);
      triggerScanHaptic(res.success ? 'success' : 'error');
    }
    if (soundRef.current) {
      playCameraScanBeep(res.success ? 'success' : 'error');
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError(null);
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
            sameCodeCooldownMs: 1800,
            confirm1DReads: 2,
            isActive: () => mountedRef.current && streamRef.current === stream,
            onDetected: (code) => {
              handleCodeDetected(code, true);
            },
          });
        });
      } catch (err) {
        stopCamera();
        const info = describeCameraError(err);
        setCameraError(`${info.title} — ${info.detail}`);
      }
    },
    [facingMode, handleCodeDetected, stopCamera]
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
    if (!manualCode.trim()) return;
    const res = scanLabelForDispatch(liveOrder.id, manualCode.trim());
    setScanFeedback({
      type: res.success ? 'success' : 'error',
      text: res.message,
    });
    if (soundRef.current) {
      playCameraScanBeep(res.success ? 'success' : 'error');
    }
    if (res.success) setManualCode('');
    if (!isTouchDevice()) {
      manualInputRef.current?.focus();
    }
  };

  // Matching in-stock labels for quick tap selection
  const matchingAvailableLabels = useMemo(() => {
    const requestedProductIds = new Set(liveOrder.lines.map((l) => l.productId));
    return fabricLabels.filter(
      (l) => l.status === 'in_stock' && requestedProductIds.has(l.productId)
    );
  }, [fabricLabels, liveOrder.lines]);

  const totalRequestedCount = liveOrder.lines.reduce((s, l) => s + l.requestedCount, 0);
  const totalScannedCount = liveOrder.scannedRolls.length;
  const totalScannedWeight = liveOrder.scannedRolls.reduce(
    (s, r) => s + (Number(r.weightKg) || 0),
    0
  );

  const handleFinalizeExit = async () => {
    if (liveOrder.scannedRolls.length === 0) {
      setScanFeedback({
        type: 'error',
        text: 'حداقل یک طاقه یا کامپکت باید اسکن شده باشد.',
      });
      return;
    }
    setFinalizing(true);
    try {
      stopCamera();
      const res = await finalizeWarehouseDispatch(
        liveOrder.id,
        clerkName.trim() || 'انباردار',
        warehouseNotes.trim() || undefined
      );
      setScanFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
      if (res.success && onFinalized) {
        setTimeout(() => {
          onFinalized();
        }, 900);
      }
    } finally {
      setFinalizing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#171717]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-3 z-50 overflow-hidden overscroll-contain touch-none">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94dvh] flex flex-col border border-[#E5E5DF] overflow-hidden touch-auto">
        {/* Header — STRICTLY NO PRICES (بیجک بدون فی) */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#EFEFEA] bg-[#FBFBF9] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-[#171717] flex items-center gap-2 flex-wrap">
                <span>اسکن بارکدهای بیجک #{liveOrder.dispatchNumber}</span>
                <span className="text-[10px] px-2 py-0.5 bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] rounded-md font-semibold">
                  بدون فی
                </span>
              </h3>
              <p className="text-[11px] text-[#5C5C57] mt-0.5 tabular-nums truncate">
                مشتری: {liveOrder.contactName} · تاریخ: {liveOrder.date}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'قطع صدای بوق' : 'روشن کردن صدای بوق'}
              className="p-2 text-[#5C5C57] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-[#0F5C52]" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="p-2 text-[#8A8A82] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
              aria-label="بستن"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 space-y-4 text-xs pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Progress Overview */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {liveOrder.lines.map((ln) => (
              <div
                key={ln.id}
                className={`p-3 rounded-xl border ${
                  ln.actualCount >= ln.requestedCount
                    ? 'bg-[#ECF5F3] border-[#C6E2DC]'
                    : 'bg-[#FBFBF9] border-[#EFEFEA]'
                }`}
              >
                <div className="font-bold text-[#171717] truncate">{ln.productTitle}</div>
                <div className="text-[11px] text-[#5C5C57] mt-0.5 flex items-center justify-between">
                  <span>
                    رنگ: <strong>{ln.colorName || 'آزاد'}</strong> |{' '}
                    {ln.packageType === 'roll'
                      ? 'طاقه'
                      : ln.packageType === 'compact'
                      ? 'کامپکت'
                      : 'هر دو'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between font-mono font-bold tabular-nums">
                  <span className="text-[#171717]">
                    اسکن: {ln.actualCount} / {ln.requestedCount} عدد
                  </span>
                  <span className="text-[#0F5C52]">
                    {Number(ln.actualWeightKg).toFixed(2)} kg
                  </span>
                </div>
              </div>
            ))}
          </div>

          {scanFeedback && (
            <div
              className={`p-3 rounded-xl border font-semibold flex items-center gap-2 ${
                scanFeedback.type === 'success'
                  ? 'bg-[#ECF5F3] border-[#C6E2DC] text-[#0F5C52]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              {scanFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{scanFeedback.text}</span>
            </div>
          )}

          {/* Camera + Barcode Gun Input */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#171717] flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-[#0F5C52]" />
                  <span>اسکن با دوربین یا بارکدخوان</span>
                </span>
                {cameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-1.5 bg-[#B91C1C] text-white rounded-lg font-semibold text-[11px]"
                  >
                    توقف دوربین
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    className="px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg font-semibold text-[11px] flex items-center gap-1 transition"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>روشن کردن دوربین</span>
                  </button>
                )}
              </div>

              {cameraError && (
                <div className="p-2.5 bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] rounded-xl text-[11px]">
                  {cameraError}
                </div>
              )}

              {cameraActive && (
                <div
                  className={`relative rounded-xl overflow-hidden bg-[#171717] border-2 aspect-[4/3] sm:aspect-video flex items-center justify-center transition-colors ${
                    flashActive ? 'border-[#22C55E]' : 'border-[#2C2C2A]'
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
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div
                      className={`w-[80%] h-[62%] rounded-xl border-2 shadow-[0_0_0_9999px_rgba(15,23,42,0.42)] relative overflow-hidden ${
                        flashActive ? 'border-[#22C55E]' : 'border-[#34D399]'
                      }`}
                    >
                      <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-0.5 bg-[#34D399]/90" />
                    </div>
                  </div>
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    {zoomRange && (
                      <button
                        type="button"
                        onClick={() => void handleToggleZoom()}
                        className={`px-2 py-1.5 rounded-lg backdrop-blur-sm text-[11px] font-bold flex items-center gap-1 transition ${
                          zoomed ? 'bg-[#34D399] text-[#06241F]' : 'bg-[#171717]/75 text-white'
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
                          torchOn ? 'bg-amber-400 text-[#171717]' : 'bg-[#171717]/75 text-white'
                        }`}
                      >
                        <Flashlight className="w-4 h-4" />
                      </button>
                    )}
                    {canSwitchCamera && (
                      <button
                        type="button"
                        onClick={handleSwitchCamera}
                        className="p-2 rounded-lg bg-[#171717]/75 text-white backdrop-blur-sm transition"
                      >
                        <SwitchCamera className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleManualSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <ScanLine className="w-4 h-4 text-[#8A8A82] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={manualInputRef}
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="کد QR طاقه را اسکن یا تایپ و Enter بزنید..."
                    dir="ltr"
                    className="ledger-input pr-9 pl-3 py-2.5 font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 bg-[#171717] hover:bg-[#2C2C2A] text-white rounded-xl font-semibold shrink-0 transition"
                >
                  ثبت اسکن
                </button>
              </form>

              {/* Quick Tap Available Matching Rolls */}
              <div className="space-y-1.5">
                <div className="font-semibold text-[#5C5C57] text-[11px]">
                  طاقه‌ها / کامپکت‌های موجود متناسب با اقلام این بیجک ({matchingAvailableLabels.length}):
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5 overscroll-contain">
                  {matchingAvailableLabels.length === 0 ? (
                    <div className="p-3 text-center text-[#8A8A82] bg-white rounded-xl border border-dashed border-[#D4D4CC]">
                      لیبل آزادی برای پارچه‌های این حواله یافت نشد. ابتدا در بخش «لیبل طاقه و کامپکت» ورود بزنید.
                    </div>
                  ) : (
                    matchingAvailableLabels.map((lbl: FabricLabel) => (
                      <button
                        key={lbl.id}
                        type="button"
                        onClick={() => handleCodeDetected(lbl.qrCode, false)}
                        className="w-full p-2 bg-white hover:bg-[#ECF5F3] border border-[#E5E5DF] hover:border-[#C6E2DC] rounded-xl flex items-center justify-between gap-2 text-right transition"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#171717] truncate">
                            {lbl.productTitle} —{' '}
                            <span className="text-[#0F5C52]">{lbl.colorName}</span>
                          </div>
                          <div className="text-[10px] text-[#8A8A82] flex items-center gap-2">
                            <span className="font-mono" dir="ltr">
                              {lbl.qrCode}
                            </span>
                            <span>•</span>
                            <span>{lbl.packageType === 'roll' ? 'طاقه' : 'کامپکت'}</span>
                            <span>•</span>
                            <span className="truncate">
                              {lbl.warehousePath || getWarehouseFullPath(lbl.warehouseId, warehouses)}
                            </span>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 bg-[#ECF5F3] text-[#0F5C52] rounded-lg font-mono font-bold shrink-0 tabular-nums">
                          {Number(lbl.weightKg).toFixed(2)} kg
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Scanned Rolls List */}
            <div className="p-4 bg-white border border-[#E5E5DF] rounded-xl flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#171717]">
                    اقلام اسکن‌شده ({totalScannedCount} از {totalRequestedCount})
                  </span>
                  <span className="px-2.5 py-1 bg-[#ECF5F3] text-[#0F5C52] rounded-lg font-mono font-bold tabular-nums">
                    جمع وزن: {totalScannedWeight.toFixed(2)} kg
                  </span>
                </div>

                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5 overscroll-contain">
                  {liveOrder.scannedRolls.length === 0 ? (
                    <div className="p-8 text-center text-[#8A8A82] border border-dashed border-[#E5E5DF] rounded-xl">
                      هنوز طاقه‌ای برای این بیجک اسکن نشده است.
                    </div>
                  ) : (
                    liveOrder.scannedRolls.map((r, idx) => (
                      <div
                        key={r.labelId}
                        className="p-2.5 bg-[#FBFBF9] border border-[#EFEFEA] rounded-xl flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#171717] flex items-center gap-1.5">
                            <span className="text-[#8A8A82] font-mono">#{idx + 1}</span>
                            <span className="truncate">{r.productTitle}</span>
                            <span className="text-[10px] px-1.5 py-0.5 bg-white border border-[#E5E5DF] rounded text-[#5C5C57]">
                              {r.colorName}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#8A8A82] font-mono flex items-center gap-2 mt-0.5">
                            <span dir="ltr">{r.qrCode}</span>
                            <span>•</span>
                            <span>{r.packageType === 'roll' ? 'طاقه' : 'کامپکت'}</span>
                            <span>•</span>
                            <span>{r.scannedAt}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-[#0F5C52] tabular-nums">
                            {Number(r.weightKg).toFixed(2)} kg
                          </span>
                          <button
                            type="button"
                            onClick={() => unscanLabelFromDispatch(liveOrder.id, r.labelId)}
                            title="حذف از اسکن"
                            className="p-1 text-[#8A8A82] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Finalize Warehouse Exit Form */}
              <div className="pt-3 border-t border-[#EFEFEA] space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="ledger-label">نام انباردار تحویل‌دهنده</label>
                    <input
                      type="text"
                      value={clerkName}
                      onChange={(e) => setClerkName(e.target.value)}
                      className="ledger-input py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="ledger-label">یادداشت انبار (اختیاری)</label>
                    <input
                      type="text"
                      value={warehouseNotes}
                      onChange={(e) => setWarehouseNotes(e.target.value)}
                      placeholder="شماره باربری، راننده..."
                      className="ledger-input py-1.5 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={finalizing || liveOrder.scannedRolls.length === 0}
                  onClick={handleFinalizeExit}
                  className="w-full py-2.5 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-50 text-white rounded-xl font-semibold flex items-center justify-center gap-2 transition"
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>
                    {finalizing
                      ? 'در حال ثبت نهایی خروج و انتقال وزن‌ها...'
                      : liveOrder.autoIssueInvoiceOnFinalize
                      ? 'نهایی‌سازی رسید خروج (صدور خودکار فاکتور در صورت تطابق دقیق)'
                      : 'نهایی‌سازی رسید خروج از انبار و ثبت وزن‌های دقیق'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
