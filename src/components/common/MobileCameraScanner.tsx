import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  RefreshCw,
  Zap,
  ZapOff,
  SwitchCamera,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
  Sparkles
} from 'lucide-react';
import {
  playScanBeep,
  playWarningBeep,
  playDuplicateScanBeep,
  isPosSoundEnabled,
  setPosSoundEnabled,
  unlockAudioOnUserGesture
} from '../../utils/audio';
import { BrowserCameraSettingsGuide } from './BrowserCameraSettingsGuide';
import {
  decodeCodeFromImageFile,
  openStandaloneScanner,
  diagnoseCameraError,
  CameraDiagnostic
} from '../../utils/cameraScanner';
import { sanitizeScannedInput } from '../../utils/barcodeValidator';

export interface MobileCameraScannerProps {
  onScan: (scannedCode: string) => void;
  isActive?: boolean;
  onClose?: () => void;
  debounceMs?: number;
  inline?: boolean; // If true, renders as an inline panel in POS screen
  title?: string;
  subtitle?: string;
}

export interface CameraDeviceInfo {
  id: string;
  label: string;
}

export const MobileCameraScanner: React.FC<MobileCameraScannerProps> = ({
  onScan,
  isActive = true,
  onClose,
  debounceMs = 1500,
  inline = false,
  title = 'Mobile Camera Barcode & QR Scanner',
  subtitle = 'Auto-detects EAN-13, UPC, Code 128, & QR codes'
}) => {
  const [scannerStatus, setScannerStatus] = useState<'idle' | 'starting' | 'scanning' | 'detected' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('Ready to scan');
  const [cameras, setCameras] = useState<CameraDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [hasTorch, setHasTorch] = useState<boolean>(false);
  const [isTorchOn, setIsTorchOn] = useState<boolean>(false);
  const [cameraDiagnostic, setCameraDiagnostic] = useState<CameraDiagnostic | null>(null);
  const [isDecodingFile, setIsDecodingFile] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isPosSoundEnabled());
  const [lastDetectedCode, setLastDetectedCode] = useState<string | null>(null);

  const containerId = useRef(`html5qr-code-viewfinder-${Math.random().toString(36).substring(2, 9)}`).current;
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedTimeRef = useRef<number>(0);
  const lastScannedCodeRef = useRef<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isMountedRef = useRef<boolean>(true);

  // Toggle sound setting
  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setPosSoundEnabled(next);
  };

  // Safe scanner stop
  const stopScanner = useCallback(async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop();
        }
      } catch (e) {
        console.warn('Scanner stop note:', e);
      }
    }
    setScannerStatus('idle');
    setIsTorchOn(false);
    setHasTorch(false);
  }, []);

  // Handle successful code detection with validation, sanitization & anti-duplicate debounce
  const handleDecodedText = useCallback((decodedText: string) => {
    const sanitized = sanitizeScannedInput(decodedText);
    if (!sanitized.valid) {
      playWarningBeep();
      setStatusMessage(sanitized.reason || 'Ignored unsafe barcode data.');
      return;
    }
    const clean = sanitized.value;

    unlockAudioOnUserGesture();
    const now = Date.now();
    const isSameCode = clean === lastScannedCodeRef.current;
    const elapsed = now - lastScannedTimeRef.current;

    // Prevent rapid duplicate scans of the exact same product code
    if (isSameCode && elapsed < debounceMs) {
      playDuplicateScanBeep();
      return;
    }

    lastScannedTimeRef.current = now;
    lastScannedCodeRef.current = clean;
    setLastDetectedCode(clean);
    setScannerStatus('detected');
    setStatusMessage(`Scanned: ${clean}`);

    // Play pleasant POS register confirmation beep
    playScanBeep();

    // Trigger parent product lookup
    onScan(clean);

    // Reset status to scanning after visual feedback
    setTimeout(() => {
      if (isMountedRef.current) {
        setScannerStatus('scanning');
        setStatusMessage('Scanning active...');
      }
    }, 900);
  }, [debounceMs, onScan]);

  // Start Html5Qrcode live video scanner
  const startScanner = useCallback(async (cameraIdToUse?: string) => {
    unlockAudioOnUserGesture();
    setCameraDiagnostic(null);
    setScannerStatus('starting');
    setStatusMessage('Connecting to camera...');

    try {
      // 1. Ensure any previous instance is stopped
      if (html5QrCodeRef.current) {
        try {
          if (html5QrCodeRef.current.isScanning) {
            await html5QrCodeRef.current.stop();
          }
        } catch {}
      }

      // 2. Discover available camera devices
      let devices: CameraDeviceInfo[] = [];
      try {
        const found = await Html5Qrcode.getCameras();
        if (found && found.length > 0) {
          devices = found.map(d => ({ id: d.id, label: d.label || `Camera ${d.id}` }));
          setCameras(devices);
        }
      } catch (e) {
        console.warn('Device enumeration note:', e);
      }

      // 3. Instantiate Html5Qrcode
      const scanner = new Html5Qrcode(containerId, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.CODE_93,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.DATA_MATRIX
        ]
      });
      html5QrCodeRef.current = scanner;

      // 4. Determine camera config: preference to rear/back camera on mobile
      const activeCameraId = cameraIdToUse || selectedCameraId;
      const cameraConfig = activeCameraId
        ? activeCameraId
        : { facingMode: { exact: 'environment' } }; // Try exact environment, fallback to ideal in catch

      const config = {
        fps: 15, // Smooth 15-20fps decoding on mobile devices
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          // Responsive rectangular QR and Barcode scanning region
          const minDim = Math.min(viewfinderWidth, viewfinderHeight);
          const width = Math.min(viewfinderWidth * 0.88, 320);
          const height = Math.min(viewfinderHeight * 0.65, minDim * 0.75);
          return { width: Math.round(width), height: Math.round(height) };
        },
        aspectRatio: inline ? 1.4 : 1.33,
        showTorchButtonIfSupported: false // Custom UI handled
      };

      try {
        await scanner.start(
          cameraConfig,
          config,
          (decodedText) => handleDecodedText(decodedText),
          () => {
            // Frame scanned without detection - normal
          }
        );
      } catch (err1) {
        // Fallback to relaxed { facingMode: 'environment' } or universal video
        console.warn('Rear camera exact constraint fallback:', err1);
        await scanner.start(
          { facingMode: 'environment' },
          config,
          (decodedText) => handleDecodedText(decodedText),
          () => {}
        );
      }

      if (isMountedRef.current) {
        setScannerStatus('scanning');
        setStatusMessage('Scanning active. Point camera at barcode.');

        // Test torch capabilities
        try {
          const track = scanner.getRunningTrackCameraCapabilities();
          if (track && (track as any).torchFeature?.isSupported()) {
            setHasTorch(true);
          }
        } catch {}
      }
    } catch (err: any) {
      console.warn('Scanner start error:', err);
      if (isMountedRef.current) {
        const diag = diagnoseCameraError(err);
        setCameraDiagnostic(diag);
        setScannerStatus('error');
        setStatusMessage(diag.title);
      }
    }
  }, [containerId, handleDecodedText, inline, selectedCameraId]);

  // Flip camera (Front <-> Rear)
  const handleFlipCamera = async () => {
    if (cameras.length <= 1) {
      // Toggle facing mode
      await stopScanner();
      startScanner();
      return;
    }

    const currentIndex = cameras.findIndex(c => c.id === selectedCameraId);
    const nextIndex = (currentIndex + 1) % cameras.length;
    const nextCam = cameras[nextIndex];
    setSelectedCameraId(nextCam.id);

    await stopScanner();
    startScanner(nextCam.id);
  };

  // Toggle Torch/Flashlight
  const handleToggleTorch = async () => {
    if (!html5QrCodeRef.current || !hasTorch) return;
    try {
      const next = !isTorchOn;
      await (html5QrCodeRef.current as any).applyVideoConstraints({
        advanced: [{ torch: next }]
      });
      setIsTorchOn(next);
    } catch (e) {
      console.warn('Torch toggle error:', e);
    }
  };

  // Handle native photo capture (100% works in all iframes and mobile browsers)
  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    unlockAudioOnUserGesture();
    setIsDecodingFile(true);
    setStatusMessage('Analyzing photo barcode...');

    try {
      const detected = await decodeCodeFromImageFile(file);
      if (detected) {
        handleDecodedText(detected);
      } else {
        playWarningBeep();
        setStatusMessage('No readable barcode found in photo. Please ensure clear focus and good lighting.');
      }
    } catch {
      playWarningBeep();
      setStatusMessage('Failed to decode photo.');
    } finally {
      setIsDecodingFile(false);
      if (e.target) e.target.value = '';
    }
  };

  // Lifecycle
  useEffect(() => {
    isMountedRef.current = true;
    if (isActive) {
      startScanner();
    } else {
      stopScanner();
    }
    return () => {
      isMountedRef.current = false;
      stopScanner();
    };
  }, [isActive, startScanner, stopScanner]);

  return (
    <div
      className={`relative overflow-hidden transition-all ${
        inline
          ? 'bg-slate-900 text-white rounded-2xl border-2 border-slate-700 shadow-md'
          : 'bg-slate-950 text-white rounded-3xl border border-slate-800 shadow-2xl'
      }`}
    >
      {/* Hidden File Input for Native Camera Shutter */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoCapture}
        className="hidden"
      />

      {/* Header Controls */}
      <div className="p-3 sm:p-4 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors ${
              scannerStatus === 'scanning'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/30'
                : scannerStatus === 'detected'
                ? 'bg-emerald-400 text-slate-950 animate-bounce'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Camera className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-extrabold text-xs sm:text-sm text-slate-100 flex items-center gap-1.5">
              <span>{title}</span>
              {scannerStatus === 'scanning' && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              )}
            </h4>
            <p className="text-[10px] sm:text-[11px] text-slate-400 leading-tight">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Sound Toggle */}
          <button
            type="button"
            onClick={toggleSound}
            className={`p-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-700/60'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title={soundEnabled ? 'Mute Scan Sound' : 'Enable Scan Sound'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Flashlight/Torch (if supported) */}
          {hasTorch && scannerStatus === 'scanning' && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`p-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                isTorchOn
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Toggle Flashlight"
            >
              {isTorchOn ? <Zap className="w-3.5 h-3.5" /> : <ZapOff className="w-3.5 h-3.5" />}
            </button>
          )}

          {/* Flip Camera */}
          {scannerStatus === 'scanning' && (
            <button
              type="button"
              onClick={handleFlipCamera}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-colors cursor-pointer"
              title="Flip Front / Rear Camera"
            >
              <SwitchCamera className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Native Shutter Button (100% works everywhere) */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isDecodingFile}
            className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50"
            title="Snap photo with native device camera"
          >
            {isDecodingFile ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Snap Photo</span>
          </button>

          {/* Start / Stop Toggle */}
          <button
            type="button"
            onClick={scannerStatus === 'scanning' ? stopScanner : () => startScanner()}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
              scannerStatus === 'scanning'
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {scannerStatus === 'starting' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Starting...</span>
              </>
            ) : scannerStatus === 'scanning' ? (
              <span>Pause</span>
            ) : (
              <span>Start</span>
            )}
          </button>

          {/* Close button if provided */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close Scanner"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Viewfinder Area */}
      <div className="relative min-h-[220px] sm:min-h-[260px] bg-black flex items-center justify-center overflow-hidden">
        {/* Html5Qrcode DOM mount element */}
        <div
          id={containerId}
          className={`w-full overflow-hidden transition-opacity duration-300 ${
            scannerStatus === 'scanning' || scannerStatus === 'detected' ? 'opacity-100' : 'opacity-0 hidden'
          }`}
        />

        {/* Pulsating Target Aim Overlay */}
        {(scannerStatus === 'scanning' || scannerStatus === 'detected') && (
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
            <div
              className={`w-4/5 max-w-[280px] h-36 sm:h-44 border-2 rounded-2xl relative transition-all duration-200 ${
                scannerStatus === 'detected'
                  ? 'border-emerald-400 bg-emerald-500/25 ring-4 ring-emerald-400/50 scale-102'
                  : 'border-emerald-400/80 shadow-lg shadow-emerald-500/10'
              }`}
            >
              {/* Corner Accents */}
              <div className="absolute -top-1 -left-1 w-4 h-4 border-t-3 border-l-3 border-emerald-400 rounded-tl-lg" />
              <div className="absolute -top-1 -right-1 w-4 h-4 border-t-3 border-r-3 border-emerald-400 rounded-tr-lg" />
              <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-3 border-l-3 border-emerald-400 rounded-bl-lg" />
              <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-3 border-r-3 border-emerald-400 rounded-br-lg" />

              {/* Pulsating Laser Line */}
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-md shadow-emerald-400 animate-pulse" />

              <div className="absolute bottom-2 left-0 right-0 text-center">
                <span className="text-[10px] font-mono font-bold text-emerald-200 bg-black/75 px-3 py-0.5 rounded-full backdrop-blur-xs">
                  Align Barcode or QR Code
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Diagnostic / Error Overlay */}
        {scannerStatus === 'error' && cameraDiagnostic && (
          <div className="p-2 sm:p-3 w-full">
            <BrowserCameraSettingsGuide
              diagnostic={cameraDiagnostic}
              onRetry={() => startScanner()}
              isRetrying={false}
              onTriggerNativePhoto={() => fileInputRef.current?.click()}
              onSelectTestBarcode={(code) => handleDecodedText(code)}
              testProducts={[
                { code: 'PRD-001', name: 'Cement 50kg' },
                { code: 'PRD-002', name: 'Iron Sheet 30G' },
                { code: 'PRD-003', name: 'Paint White 20L' },
                { code: 'PRD-004', name: 'Water Pipe 1/2"' }
              ]}
            />
          </div>
        )}

        {/* Idle View (When Paused) */}
        {scannerStatus === 'idle' && (
          <div className="p-6 text-center text-xs text-slate-400 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 flex items-center justify-center mx-auto text-slate-300">
              <Camera className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <p className="font-bold text-slate-200 text-sm">Camera is Paused</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Click &quot;Start Scanner&quot; or tap &quot;Snap Photo&quot; to scan product barcodes.
              </p>
            </div>
            <div className="flex justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => startScanner()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Start Live Video</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer border border-slate-700"
              >
                <span>Snap Photo</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live Status Bar */}
      <div className="p-2.5 px-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              scannerStatus === 'scanning'
                ? 'bg-emerald-400 animate-pulse'
                : scannerStatus === 'detected'
                ? 'bg-emerald-300'
                : scannerStatus === 'error'
                ? 'bg-amber-400'
                : 'bg-slate-500'
            }`}
          />
          <span className="font-mono text-[11px] text-slate-300 truncate max-w-[240px]">
            {statusMessage}
          </span>
        </div>

        {lastDetectedCode && (
          <span className="text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-700/50">
            {lastDetectedCode}
          </span>
        )}
      </div>
    </div>
  );
};
