import React, { useState, useRef, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { Product, Order } from '../../types/erp';
import { playScanSound } from '../../hooks/useBarcodeScanner';
import {
  getCameraStream,
  getAvailableCameras,
  diagnoseCameraError,
  CameraDiagnostic,
  CameraDeviceOption,
  decodeCanvasMultiFormat,
  decodeCodeFromImageFile,
  openStandaloneScanner,
  isTorchSupported,
  toggleTorch
} from '../../utils/cameraScanner';
import { parseStructuredCode, sanitizeScannedInput } from '../../utils/barcodeValidator';
import { BrowserCameraSettingsGuide } from './BrowserCameraSettingsGuide';
import {
  Camera,
  X,
  Search,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  Package,
  Receipt,
  ShoppingCart,
  Warehouse,
  Sparkles,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  Upload,
  Image as ImageIcon,
  ShieldAlert,
  Zap,
  ZapOff,
  SwitchCamera
} from 'lucide-react';

interface QuickScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: 'pos' | 'inventory' | 'general';
  onProductScanned?: (product: Product) => void;
  onOrderScanned?: (order: Order) => void;
}

export const QuickScannerModal: React.FC<QuickScannerModalProps> = ({
  isOpen,
  onClose,
  mode = 'general',
  onProductScanned,
  onOrderScanned
}) => {
  const { db, formatCurrency, addToast, setCurrentPage, setSelectedOrderForInvoice, language } = useErp();

  const [inputCode, setInputCode] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraDiagnostic, setCameraDiagnostic] = useState<CameraDiagnostic | null>(null);
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [matchedOrder, setMatchedOrder] = useState<Order | null>(null);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [scanSuccessFlash, setScanSuccessFlash] = useState(false);
  const [availableDevices, setAvailableDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasTorch, setHasTorch] = useState(false);
  const [torchActive, setTorchActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanIntervalRef = useRef<any>(null);
  const lastScannedTimeRef = useRef<number>(0);

  useEffect(() => {
    if (isOpen) {
      setInputCode('');
      setMatchedProduct(null);
      setMatchedOrder(null);
      setScanFeedback(null);
      setCameraError(null);
      setCameraDiagnostic(null);
      setScanSuccessFlash(false);
      setTorchActive(false);
      setTimeout(() => inputRef.current?.focus(), 150);

      // Probe available camera hardware
      getAvailableCameras().then(devices => {
        setAvailableDevices(devices);
        if (devices.length > 0 && !selectedDeviceId) {
          const back = devices.find(d => d.facingMode === 'environment');
          setSelectedDeviceId(back ? back.deviceId : devices[0].deviceId);
        }
      });
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  // CRITICAL FIX: Ensure video element gets srcObject immediately when rendered into DOM
  useEffect(() => {
    if (isCameraActive && videoRef.current && streamRef.current) {
      videoRef.current.setAttribute('playsinline', 'true');
      videoRef.current.setAttribute('webkit-playsinline', 'true');
      videoRef.current.muted = true;
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(e => console.warn('Video play note:', e));
    }
  }, [isCameraActive]);

  const startCamera = async () => {
    try {
      setIsStartingCamera(true);
      setCameraError(null);
      setCameraDiagnostic(null);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }

      const stream = await getCameraStream(selectedDeviceId, facingMode);
      streamRef.current = stream;

      setHasTorch(isTorchSupported(stream));
      setTorchActive(false);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(e => console.warn('Video play note:', e));
      }
      setIsCameraActive(true);
    } catch (err: any) {
      console.warn('Camera stream error:', err);
      const diag = diagnoseCameraError(err);
      setCameraDiagnostic(diag);
      setCameraError(diag.message);
      setIsCameraActive(false);
    } finally {
      setIsStartingCamera(false);
    }
  };

  const stopCamera = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
    setTorchActive(false);
  };

  const handleToggleTorch = async () => {
    if (!streamRef.current) return;
    const next = !torchActive;
    const ok = await toggleTorch(streamRef.current, next);
    if (ok) setTorchActive(next);
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (isCameraActive) {
      // Re-acquire with opposite facing
      setTimeout(() => startCamera(), 50);
    }
  };


  // Continuous live barcode & QR code decoding loop on video feed
  useEffect(() => {
    if (!isCameraActive) {
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
      return;
    }

    scanIntervalRef.current = setInterval(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      const now = Date.now();
      // Debounce detections by 1.5 seconds to avoid repeated immediate triggers
      if (now - lastScannedTimeRef.current < 1500) return;

      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const detected = await decodeCanvasMultiFormat(canvas);

      if (detected) {
        lastScannedTimeRef.current = now;
        playScanSound('success');
        setScanSuccessFlash(true);
        setTimeout(() => setScanSuccessFlash(false), 800);
        processCode(detected);
      }
    }, 180);

    return () => {
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
    };
  }, [isCameraActive]);

  // Handle native photo capture or file upload
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsDecodingImage(true);
    setScanFeedback(null);

    try {
      const detected = await decodeCodeFromImageFile(file);
      if (detected) {
        playScanSound('success');
        setScanSuccessFlash(true);
        setTimeout(() => setScanSuccessFlash(false), 800);
        processCode(detected);
      } else {
        playScanSound('error');
        setScanFeedback(
          language === 'sw'
            ? 'Msimbo wa QR au barcode haukusomeka kwenye picha hiyo. Tafadhali jaribu picha ingine au andika msimbo.'
            : 'No readable QR code or barcode found in the image. Please try another photo or enter manually.'
        );
      }
    } catch (err: any) {
      setScanFeedback('Failed to read image file.');
    } finally {
      setIsDecodingImage(false);
      if (e.target) e.target.value = '';
    }
  };

  // Process code string (from USB scanner, camera frame, file, or manual input)
  const processCode = (rawCode: string) => {
    const sanitized = sanitizeScannedInput(rawCode);
    if (!sanitized.valid) {
      if (rawCode.trim()) {
        playScanSound('error');
        setScanFeedback(sanitized.reason || 'Invalid or unsafe barcode payload.');
      }
      return;
    }
    const raw = sanitized.value;
    const parsed = parseStructuredCode(raw);

    // 1. Check structured Product QR Code (handles BARCODE:, CODE:, SKU:, ID:, and NEXUS:)
    if (parsed.kind === 'product') {
      const prod = db.products.find(
        p =>
          (parsed.productId && p.id === parsed.productId) ||
          (parsed.barcode && p.barcode && p.barcode.toLowerCase() === parsed.barcode.toLowerCase()) ||
          (parsed.sku && p.sku.toLowerCase() === parsed.sku.toLowerCase()) ||
          (parsed.code && p.code.toLowerCase() === parsed.code.toLowerCase())
      );

      if (prod) {
        handleProductFound(prod);
        return;
      }
    }

    // 2. Check structured Invoice QR Code
    if (parsed.kind === 'invoice') {
      const ord = db.orders.find(
        o =>
          (parsed.orderNumber && o.number === parsed.orderNumber) ||
          (parsed.receiptNumber && o.efdReceiptNumber === parsed.receiptNumber)
      );

      if (ord) {
        handleOrderFound(ord);
        return;
      }
    }

    // 3. Fallback: Search directly across all product barcodes, codes, SKUs, and order numbers
    const cleanLookup = raw.toLowerCase();
    const productMatch = db.products.find(
      p =>
        p.code.toLowerCase() === cleanLookup ||
        p.sku.toLowerCase() === cleanLookup ||
        (p.barcode && p.barcode.toLowerCase() === cleanLookup) ||
        p.id.toLowerCase() === cleanLookup ||
        p.name.toLowerCase() === cleanLookup
    );

    if (productMatch) {
      handleProductFound(productMatch);
      return;
    }

    const orderMatch = db.orders.find(
      o =>
        o.number.toLowerCase() === cleanLookup ||
        (o.efdReceiptNumber && o.efdReceiptNumber.toLowerCase() === cleanLookup) ||
        o.id.toLowerCase() === cleanLookup
    );

    if (orderMatch) {
      handleOrderFound(orderMatch);
      return;
    }

    // Not found feedback
    playScanSound('error');
    setScanFeedback(`No product or invoice found matching "${raw}"`);
    setMatchedProduct(null);
    setMatchedOrder(null);
  };

  const handleProductFound = (prod: Product) => {
    setMatchedProduct(prod);
    setMatchedOrder(null);
    setScanFeedback(null);
    addToast(`Identified Product: ${prod.name}`, 'success');

    if (mode === 'pos' && onProductScanned) {
      onProductScanned(prod);
      setInputCode('');
    } else if (mode === 'inventory' && onProductScanned) {
      onProductScanned(prod);
    }
  };

  const handleOrderFound = (ord: Order) => {
    setMatchedOrder(ord);
    setMatchedProduct(null);
    setScanFeedback(null);
    addToast(`Identified Invoice: ${ord.number}`, 'success');

    if (onOrderScanned) {
      onOrderScanned(ord);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      processCode(inputCode);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-700/60 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                <span>Quick Barcode & QR Scanner</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-700 text-emerald-100 font-bold uppercase tracking-wider">
                  {mode.toUpperCase()}
                </span>
              </h3>
              <p className="text-xs text-emerald-200/80">
                Scan product tags, shelf labels, or customer invoices
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden video-to-canvas decoder */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Hidden photo file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoUpload}
          className="hidden"
        />

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Scanner Input / Barcode Gun Reader */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Scan Barcode / QR Code (or Type & Press Enter)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={inputCode}
                onChange={e => setInputCode(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Scan with USB gun, paste code, or type SKU / Order #..."
                className="w-full pl-10 pr-24 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
              />
              <button
                type="button"
                onClick={() => processCode(inputCode)}
                disabled={!inputCode.trim()}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-40"
              >
                Lookup
              </button>
            </div>
          </div>

          {/* Camera Viewport Option */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-900 text-white">
            <div className="p-3 bg-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold flex items-center gap-2">
                <Camera className="w-4 h-4 text-emerald-400" />
                <span>Live Camera Viewport</span>
                {isCameraActive && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </span>

              <div className="flex items-center gap-1.5 flex-wrap">
                {hasTorch && isCameraActive && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    className={`p-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      torchActive
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                    }`}
                    title="Toggle Flashlight / Torch"
                  >
                    {torchActive ? <Zap className="w-3.5 h-3.5" /> : <ZapOff className="w-3.5 h-3.5" />}
                  </button>
                )}

                {isCameraActive && (
                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    className="p-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-xl transition-colors cursor-pointer"
                    title="Flip Camera (Front / Rear)"
                  >
                    <SwitchCamera className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isDecodingImage}
                  className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  title="Snap photo with camera app or upload label image (100% works in all environments)"
                >
                  {isDecodingImage ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <Camera className="w-3 h-3 text-emerald-200" />
                  )}
                  <span>{isDecodingImage ? 'Reading...' : 'Snap Photo'}</span>
                </button>

                <button
                  type="button"
                  onClick={isCameraActive ? stopCamera : startCamera}
                  disabled={isStartingCamera}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                    isCameraActive
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {isStartingCamera ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Connecting...</span>
                    </>
                  ) : isCameraActive ? (
                    'Stop Stream'
                  ) : (
                    'Start Live Stream'
                  )}
                </button>
              </div>
            </div>

            {/* Camera Switcher Dropdown (if multiple cameras available) */}
            {availableDevices.length > 1 && (
              <div className="px-3 py-1.5 bg-slate-800/40 border-t border-slate-800 flex items-center gap-2 text-xs">
                <span className="text-slate-400 text-[11px] whitespace-nowrap">Camera:</span>
                <select
                  value={selectedDeviceId}
                  onChange={e => {
                    setSelectedDeviceId(e.target.value);
                    if (isCameraActive) {
                      setTimeout(() => startCamera(), 50);
                    }
                  }}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-emerald-600 cursor-pointer"
                >
                  {availableDevices.map(d => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isCameraActive ? (
              <div
                className={`relative h-56 bg-black flex items-center justify-center overflow-hidden transition-all duration-300 ${
                  scanSuccessFlash ? 'ring-4 ring-emerald-400' : ''
                }`}
              >
                <video ref={videoRef} className="w-full h-full object-cover" playsInline muted autoPlay />
                {/* Scanner Target Overlay */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div
                    className={`w-44 h-44 border-2 rounded-2xl relative shadow-lg transition-colors ${
                      scanSuccessFlash
                        ? 'border-emerald-300 bg-emerald-500/20'
                        : 'border-emerald-400/80'
                    }`}
                  >
                    <div className="absolute top-0 left-0 right-0 h-0.5 bg-emerald-400 animate-pulse shadow-md shadow-emerald-400" />
                    <div className="absolute bottom-2 left-0 right-0 text-center text-[10px] font-mono text-emerald-200 bg-black/60 mx-4 py-0.5 rounded-full">
                      Point at Barcode / QR
                    </div>
                  </div>
                </div>
              </div>
            ) : cameraDiagnostic ? (
              <div className="p-2 sm:p-3">
                <BrowserCameraSettingsGuide
                  diagnostic={cameraDiagnostic}
                  onRetry={startCamera}
                  isRetrying={isStartingCamera}
                  onTriggerNativePhoto={() => fileInputRef.current?.click()}
                  onSelectTestBarcode={(code) => processCode(code)}
                  testProducts={db.products.slice(0, 4)}
                />
              </div>
            ) : (
              <div className="p-5 text-center text-xs text-slate-400 space-y-3">
                <p className="text-slate-300">Choose your preferred scanning method below:</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isDecodingImage}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-950/30"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>📸 Snap Photo with Device Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={isStartingCamera}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isStartingCamera ? 'animate-spin' : ''}`} />
                    <span>🎥 Live Video Feed</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openStandaloneScanner()}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
                    title="Launch dedicated popout window outside frame"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Popout Window</span>
                  </button>
                </div>

                {/* Quick 1-Click Barcodes */}
                <div className="pt-2 border-t border-slate-800/80 text-left">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Quick Barcode Test (1-Click Lookup):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {db.products.slice(0, 4).map(prod => (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => processCode(prod.code)}
                        className="px-2 py-0.5 bg-slate-800/80 hover:bg-emerald-900/40 border border-slate-700/80 text-slate-300 hover:text-emerald-300 rounded text-[11px] font-mono cursor-pointer"
                      >
                        ⚡ {prod.code}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  USB / Bluetooth handheld laser scanners and manual keyboard typing work directly in the field above anytime.
                </p>
              </div>
            )}
          </div>

          {/* Scan Feedback Error */}
          {scanFeedback && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2 animate-fade-in">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>{scanFeedback}</span>
            </div>
          )}

          {/* Result 1: Product Matched */}
          {matchedProduct && (
            <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 space-y-3 animate-fade-in">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-emerald-800 bg-emerald-200/70 px-2 py-0.5 rounded">
                    Product Found
                  </span>
                  <h4 className="font-extrabold text-slate-900 text-sm mt-1">{matchedProduct.name}</h4>
                  <div className="text-xs font-mono text-slate-500">
                    {matchedProduct.code} · {matchedProduct.sku}
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-black text-emerald-950 text-base font-mono block">
                    {formatCurrency(matchedProduct.sellingPrice)}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    matchedProduct.quantity <= 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {matchedProduct.quantity} {matchedProduct.unit} in stock
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-emerald-200/60 flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (onProductScanned) {
                      onProductScanned(matchedProduct);
                    }
                    onClose();
                  }}
                  className="flex-1 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold transition-colors cursor-pointer text-center flex items-center justify-center gap-1.5"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>{mode === 'pos' ? 'Add to POS Cart' : 'Select Product'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage('products');
                    onClose();
                  }}
                  className="px-3 py-2 bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl font-bold transition-colors cursor-pointer"
                >
                  View Details
                </button>
              </div>
            </div>
          )}

          {/* Result 2: Order / Invoice Matched */}
          {matchedOrder && (
            <div className="p-4 rounded-2xl border border-teal-200 bg-teal-50/60 space-y-3 animate-fade-in">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-teal-800 bg-teal-200/70 px-2 py-0.5 rounded">
                    Invoice Found
                  </span>
                  <h4 className="font-extrabold text-slate-900 text-sm mt-1">Invoice #{matchedOrder.number}</h4>
                  <div className="text-xs font-mono text-slate-500">
                    Receipt Ref: {matchedOrder.number} · {new Date(matchedOrder.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-black text-teal-950 text-base font-mono block">
                    {formatCurrency(matchedOrder.total)}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 uppercase">
                    {matchedOrder.paymentStatus}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-teal-200/60 flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrderForInvoice(matchedOrder);
                    onClose();
                  }}
                  className="flex-1 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold transition-colors cursor-pointer text-center flex items-center justify-center gap-1.5"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>View Sales Receipt</span>
                </button>
              </div>
            </div>
          )}

          {/* Quick Test Chips from real inventory/orders only */}
          {(db.products.length > 0 || db.orders.length > 0) && (
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Quick lookup from your existing catalog & orders:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {db.products.slice(0, 3).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => processCode(p.code)}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 rounded-lg text-xs font-mono transition-colors cursor-pointer"
                  >
                    📦 {p.code} ({p.name.slice(0, 14)}...)
                  </button>
                ))}
                {db.orders.slice(0, 2).map(o => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => processCode(o.number)}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 rounded-lg text-xs font-mono transition-colors cursor-pointer"
                  >
                    🧾 {o.number}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
