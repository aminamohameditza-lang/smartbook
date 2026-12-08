import React, { useState, useRef, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { playScanSound } from '../../hooks/useBarcodeScanner';
import {
  getCameraStream,
  getAvailableCameras,
  diagnoseCameraError,
  CameraDiagnostic,
  CameraDeviceOption,
  decodeQrFromCanvas,
  decodeCodeFromImageFile,
  broadcastScannedCode,
  isTorchSupported,
  toggleTorch,
  requestMobileCameraAccess,
  CameraPermissionCheckResult
} from '../../utils/cameraScanner';
import { BrowserCameraSettingsGuide } from './BrowserCameraSettingsGuide';
import { CameraPermissionModal, CameraErrorType } from './CameraPermissionModal';
import {
  Camera,
  Search,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Upload,
  Zap,
  ZapOff,
  SwitchCamera,
  X,
  Package,
  ShoppingCart
} from 'lucide-react';

export const StandaloneScannerView: React.FC = () => {
  const { db, formatCurrency } = useErp();

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraDiagnostic, setCameraDiagnostic] = useState<CameraDiagnostic | null>(null);
  const [availableDevices, setAvailableDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchActive, setTorchActive] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [lastScannedItem, setLastScannedItem] = useState<{ name: string; code: string; price: number } | null>(null);
  const [scanFlash, setScanFlash] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isPermissionModalOpen, setIsPermissionModalOpen] = useState(false);
  const [permissionModalErrorType, setPermissionModalErrorType] = useState<CameraErrorType | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanIntervalRef = useRef<any>(null);
  const lastScannedTimeRef = useRef<number>(0);

  // Initialize available cameras
  useEffect(() => {
    getAvailableCameras().then(devices => {
      setAvailableDevices(devices);
      if (devices.length > 0) {
        // Prefer back camera if available
        const back = devices.find(d => d.facingMode === 'environment');
        setSelectedDeviceId(back ? back.deviceId : devices[0].deviceId);
      }
    });
  }, []);

  // Auto-start camera when window loads
  useEffect(() => {
    startCamera();
    return () => {
      stopCamera();
    };
  }, [selectedDeviceId, facingMode]);

  // Ensure stream is attached to video whenever camera becomes active or video mounts
  useEffect(() => {
    if (isCameraActive && videoRef.current && streamRef.current) {
      videoRef.current.setAttribute('playsinline', 'true');
      videoRef.current.setAttribute('webkit-playsinline', 'true');
      videoRef.current.muted = true;
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(e => console.warn('Video play note:', e));
    }
  }, [isCameraActive]);

  // Robust mobile camera permissions check and start
  const handleRequestMobileCameraAccess = async () => {
    try {
      setIsStartingCamera(true);
      setCameraError(null);
      setCameraDiagnostic(null);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }

      const result = await requestMobileCameraAccess(selectedDeviceId, facingMode);

      if (result.success && result.stream) {
        streamRef.current = result.stream;
        setHasTorch(isTorchSupported(result.stream));
        setTorchActive(false);

        if (videoRef.current) {
          videoRef.current.setAttribute('playsinline', 'true');
          videoRef.current.setAttribute('webkit-playsinline', 'true');
          videoRef.current.muted = true;
          videoRef.current.srcObject = result.stream;
          videoRef.current.play().catch(e => console.warn('Video play note:', e));
        }

        setIsCameraActive(true);
        setIsPermissionModalOpen(false);
      } else {
        setIsCameraActive(false);
        setCameraDiagnostic(result.diagnostic || null);
        setCameraError(result.errorMessage || 'Camera access could not be acquired.');

        // Explicitly trigger user-friendly modal on NotAllowedError or NotFoundError
        if (result.errorType === 'NotAllowedError' || result.errorType === 'NotFoundError') {
          setPermissionModalErrorType(result.errorType);
          setIsPermissionModalOpen(true);
        } else if (result.diagnostic?.errorType === 'permission_denied') {
          setPermissionModalErrorType('NotAllowedError');
          setIsPermissionModalOpen(true);
        } else if (result.diagnostic?.errorType === 'not_found') {
          setPermissionModalErrorType('NotFoundError');
          setIsPermissionModalOpen(true);
        }
      }
    } catch (err: any) {
      console.warn('Standalone camera start error:', err);
      const diag = diagnoseCameraError(err);
      setCameraDiagnostic(diag);
      setCameraError(diag.message);
      setIsCameraActive(false);

      const errName = err?.name || '';
      const errMsg = (err?.message || '').toLowerCase();
      if (errName === 'NotAllowedError' || errMsg.includes('permission denied')) {
        setPermissionModalErrorType('NotAllowedError');
        setIsPermissionModalOpen(true);
      } else if (errName === 'NotFoundError' || errMsg.includes('not found')) {
        setPermissionModalErrorType('NotFoundError');
        setIsPermissionModalOpen(true);
      }
    } finally {
      setIsStartingCamera(false);
    }
  };

  const startCamera = async () => {
    return handleRequestMobileCameraAccess();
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
    setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleDeviceChange = (deviceId: string) => {
    setSelectedDeviceId(deviceId);
  };

  // Video scanning loop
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
      if (now - lastScannedTimeRef.current < 1600) return;

      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      let detected: string | null = null;

      // 1. BarcodeDetector API
      if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        try {
          const detector = new (window as any).BarcodeDetector({
            formats: ['qr_code', 'ean_13', 'code_128', 'code_39', 'upc_a', 'upc_e']
          });
          const barcodes = await detector.detect(canvas);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            detected = barcodes[0].rawValue.trim();
          }
        } catch {}
      }

      // 2. jsQR
      if (!detected) {
        detected = decodeQrFromCanvas(canvas);
      }

      if (detected) {
        lastScannedTimeRef.current = now;
        handleCodeDetected(detected);
      }
    }, 180);

    return () => {
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
    };
  }, [isCameraActive]);

  const handleCodeDetected = (code: string) => {
    playScanSound('success');
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 800);

    setLastScannedCode(code);

    // Look up product in catalog
    const lower = code.toLowerCase();
    const match = db.products.find(
      p =>
        p.code.toLowerCase() === lower ||
        p.sku.toLowerCase() === lower ||
        (p.barcode && p.barcode.toLowerCase() === lower) ||
        p.id.toLowerCase() === lower ||
        p.name.toLowerCase() === lower
    );

    if (match) {
      setLastScannedItem({
        name: match.name,
        code: match.code,
        price: match.sellingPrice
      });
    } else {
      setLastScannedItem(null);
    }

    // Broadcast to primary POS register window
    broadcastScannedCode(code, {
      productName: match?.name,
      timestamp: Date.now()
    });
  };

  const handleFileCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingImage(true);
    try {
      const detected = await decodeCodeFromImageFile(file);
      if (detected) {
        handleCodeDetected(detected);
      } else {
        playScanSound('error');
        alert('No readable barcode or QR code detected in the photo. Please ensure good lighting and clear focus.');
      }
    } catch {
      playScanSound('error');
      alert('Error processing image.');
    } finally {
      setIsProcessingImage(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualInput.trim()) {
      handleCodeDetected(manualInput.trim());
      setManualInput('');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans select-none">
      {/* Top Header */}
      <header className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-900/40">
            <Camera className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold flex items-center gap-2">
              <span>milemarket Live Scanner</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </h1>
            <p className="text-[11px] text-slate-400">
              Synced with main register window
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isCameraActive && (
            <button
              type="button"
              onClick={handleRequestMobileCameraAccess}
              disabled={isStartingCamera}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/30 transition-all cursor-pointer"
              title="Request mobile camera access and prompt browser for permissions"
            >
              {isStartingCamera ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>{isStartingCamera ? 'Connecting...' : 'Request Mobile Camera Access'}</span>
            </button>
          )}

          {hasTorch && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`p-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                torchActive
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Toggle Flashlight"
            >
              {torchActive ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleFlipCamera}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-colors cursor-pointer"
            title="Flip Front / Rear Camera"
          >
            <SwitchCamera className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => window.close()}
            className="p-2 bg-slate-800 hover:bg-rose-900/60 hover:text-rose-200 text-slate-400 rounded-xl transition-colors cursor-pointer"
            title="Close Scanner Window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Hidden processing canvas & native camera file input */}
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileCapture}
        className="hidden"
      />

      {/* Main Viewfinder Section */}
      <main className="flex-1 flex flex-col p-4 space-y-4 max-w-md mx-auto w-full">
        {/* Live Camera Viewport or Fallback Diagnostic Guide */}
        {isCameraActive ? (
          <div
            className={`relative aspect-square sm:aspect-4/3 bg-black rounded-2xl overflow-hidden border-2 transition-all duration-300 shadow-2xl ${
              scanFlash
                ? 'border-emerald-400 ring-4 ring-emerald-400/50'
                : 'border-slate-800'
            }`}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* Scanner Status Bar */}
            <div className="absolute top-3 inset-x-3 bg-slate-950/80 backdrop-blur-md text-white text-[11px] px-3 py-2 rounded-xl flex items-center justify-between font-mono shadow-lg border border-slate-800 z-20">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${cameraError ? 'bg-rose-500' : isStartingCamera ? 'bg-amber-400 animate-ping' : 'bg-emerald-400 animate-pulse'}`}></span>
                <span className="font-bold text-slate-200">
                  Scanner Status: <span className={cameraError ? 'text-rose-400' : 'text-emerald-400'}>{cameraError ? 'Camera Blocked - Please check settings' : isStartingCamera ? 'Accessing Camera...' : 'Ready to Scan'}</span>
                </span>
              </div>
            </div>

            {/* Scanning Target Reticle */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div
                className={`w-52 h-52 border-2 rounded-2xl relative transition-colors ${
                  scanFlash
                    ? 'border-emerald-400 bg-emerald-500/25'
                    : 'border-emerald-400/80 shadow-lg shadow-emerald-500/10'
                }`}
              >
                {/* Laser Scan line */}
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-emerald-400 shadow-md shadow-emerald-400 animate-pulse" />
                <div className="absolute bottom-2.5 left-0 right-0 text-center">
                  <span className="text-[10px] font-mono font-bold text-emerald-200 bg-black/70 px-3 py-1 rounded-full">
                    Point at Barcode or QR
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : cameraDiagnostic ? (
          <BrowserCameraSettingsGuide
            diagnostic={cameraDiagnostic}
            onRetry={startCamera}
            isRetrying={isStartingCamera}
            onTriggerNativePhoto={() => fileInputRef.current?.click()}
            onSelectTestBarcode={(code) => handleCodeDetected(code)}
            testProducts={db.products.slice(0, 4)}
          />
        ) : isStartingCamera ? (
          <div className="aspect-square sm:aspect-4/3 bg-slate-900 border border-slate-800 rounded-2xl flex flex-col items-center justify-center p-6 text-center space-y-3">
            <RefreshCw className="w-10 h-10 text-emerald-400 animate-spin" />
            <h3 className="font-bold text-sm text-white">Starting Camera Hardware...</h3>
            <p className="text-xs text-slate-300 max-w-xs leading-relaxed">
              If prompted by your browser, tap <strong className="text-emerald-400">"Allow"</strong> to grant camera permissions.
            </p>
          </div>
        ) : (
          <div className="aspect-square sm:aspect-4/3 bg-slate-900 border border-slate-800 rounded-2xl flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-emerald-950 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Camera className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-sm text-white">Live Camera Scanner</h3>
            <p className="text-xs text-slate-400 max-w-xs">
              Tap the button below to allow camera access and begin scanning.
            </p>
            <button
              type="button"
              onClick={handleRequestMobileCameraAccess}
              disabled={isStartingCamera}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-950/40"
            >
              {isStartingCamera ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              <span>{isStartingCamera ? 'Requesting Access...' : 'Request Mobile Camera Access'}</span>
            </button>
          </div>
        )}

        {/* Camera Switcher Dropdown (if multiple cameras available and camera active) */}
        {isCameraActive && availableDevices.length > 1 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400 text-[11px] whitespace-nowrap">Camera:</span>
            <select
              value={selectedDeviceId}
              onChange={e => handleDeviceChange(e.target.value)}
              className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-600 cursor-pointer"
            >
              {availableDevices.map(d => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Alternative Shutter Button (When live camera active) */}
        {isCameraActive && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessingImage}
              className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/30 cursor-pointer transition-transform active:scale-95 disabled:opacity-50"
            >
              {isProcessingImage ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Reading Photo...</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  <span>Snap Photo with Device Camera</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Last Scanned Status Box */}
        {lastScannedCode && (
          <div className="p-3.5 rounded-2xl bg-emerald-950/70 border border-emerald-500/40 text-left space-y-1 animate-fade-in">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Code Broadcasted to POS Cart!</span>
              </span>
              <span className="font-mono text-[10px] text-emerald-300/80 px-2 py-0.5 rounded-full bg-emerald-900/60">
                {lastScannedCode}
              </span>
            </div>

            {lastScannedItem && (
              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="font-bold text-white truncate max-w-[200px]">
                  {lastScannedItem.name}
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  {formatCurrency(lastScannedItem.price)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Manual Type / Search Input */}
        <form onSubmit={handleManualSubmit} className="relative">
          <input
            type="text"
            value={manualInput}
            onChange={e => setManualInput(e.target.value)}
            placeholder="Or type SKU / Code and hit Enter..."
            className="w-full pl-3.5 pr-20 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={!manualInput.trim()}
            className="absolute right-1 top-1/2 -translate-y-1/2 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            Send
          </button>
        </form>

        {/* Quick Test Barcodes */}
        <div className="pt-1">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
            Quick 1-Click Test Barcodes:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {db.products.slice(0, 4).map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleCodeDetected(p.code)}
                className="px-2.5 py-1 bg-slate-900 hover:bg-emerald-900/50 border border-slate-800 hover:border-emerald-600 text-slate-300 hover:text-emerald-200 rounded-lg text-[11px] font-mono cursor-pointer transition-colors"
              >
                ⚡ {p.code}
              </button>
            ))}
          </div>
        </div>
      </main>

      {/* User-friendly Camera Permission Dialog (Handles NotAllowedError and NotFoundError) */}
      <CameraPermissionModal
        isOpen={isPermissionModalOpen}
        onClose={() => setIsPermissionModalOpen(false)}
        errorType={permissionModalErrorType}
        diagnostic={cameraDiagnostic}
        onRetry={handleRequestMobileCameraAccess}
        isRetrying={isStartingCamera}
        onTriggerNativePhoto={() => fileInputRef.current?.click()}
      />
    </div>
  );
};
