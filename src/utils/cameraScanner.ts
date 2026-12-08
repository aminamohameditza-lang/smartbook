import jsQR from 'jsqr';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { sanitizeScannedInput } from './barcodeValidator';

let sharedZxingReader: BrowserMultiFormatReader | null = null;

function getZxingReader(): BrowserMultiFormatReader {
  if (!sharedZxingReader) {
    const hints = new Map<DecodeHintType, any>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.QR_CODE
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    sharedZxingReader = new BrowserMultiFormatReader(hints);
  }
  return sharedZxingReader;
}

export interface CameraDiagnostic {
  errorType: 'permission_denied' | 'not_found' | 'in_use' | 'security_iframe' | 'unsupported' | 'unknown';
  title: string;
  message: string;
  actionSteps: string[];
  canRetry: boolean;
  isInIframe: boolean;
  platform?: 'ios' | 'android' | 'desktop';
  isSecureContext?: boolean;
}

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
  facingMode?: 'environment' | 'user';
}

/**
 * Detects the client platform for targeted browser permission guides.
 */
export function detectUserPlatform(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

/**
 * Query current browser camera permission status without triggering a prompt.
 */
export async function getCameraPermissionStatus(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unsupported';
  }
  try {
    const status = await navigator.permissions.query({ name: 'camera' as any });
    return status.state;
  } catch {
    return 'unsupported';
  }
}

export interface CameraPermissionCheckResult {
  success: boolean;
  stream?: MediaStream;
  errorType?: 'NotAllowedError' | 'NotFoundError' | 'NotSupportedError' | 'SecurityError' | 'Unknown';
  errorMessage?: string;
  diagnostic?: CameraDiagnostic;
}

/**
 * Robust permissions check and mobile camera stream acquisition.
 * Explicitly tests permissions API, secure context, and MediaDevices,
 * and classifies errors (NotAllowedError, NotFoundError, etc.) for UI modals.
 */
export async function requestMobileCameraAccess(
  preferredDeviceId?: string,
  preferredFacing: 'environment' | 'user' = 'environment'
): Promise<CameraPermissionCheckResult> {
  // 1. Check secure context (HTTPS / localhost required on mobile browsers)
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    const diag = diagnoseCameraError(new Error('Insecure Context: HTTPS required for camera access.'));
    return {
      success: false,
      errorType: 'NotSupportedError',
      errorMessage: 'HTTPS connection required by browser for camera access.',
      diagnostic: diag
    };
  }

  // 2. Check MediaDevices API availability
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const diag = diagnoseCameraError(new Error('MediaDevices API not supported'));
    return {
      success: false,
      errorType: 'NotSupportedError',
      errorMessage: 'Camera API is not supported in this browser.',
      diagnostic: diag
    };
  }

  // 3. Pre-check existing permission status if query API supported
  if (navigator.permissions?.query) {
    try {
      const status = await navigator.permissions.query({ name: 'camera' as any });
      if (status.state === 'denied') {
        const fakeErr = new Error('Permission denied by browser settings');
        fakeErr.name = 'NotAllowedError';
        const diag = diagnoseCameraError(fakeErr);
        return {
          success: false,
          errorType: 'NotAllowedError',
          errorMessage: 'Camera permission is blocked in browser settings.',
          diagnostic: diag
        };
      }
    } catch {
      // Ignore query failure, proceed to direct request
    }
  }

  // 4. Directly request stream using getUserMedia
  try {
    const stream = await getCameraStream(preferredDeviceId, preferredFacing);
    return {
      success: true,
      stream
    };
  } catch (err: any) {
    const errName = err?.name || '';
    const errMsg = (err?.message || '').toLowerCase();
    const diag = diagnoseCameraError(err);

    let errorType: 'NotAllowedError' | 'NotFoundError' | 'NotSupportedError' | 'SecurityError' | 'Unknown' = 'Unknown';

    if (
      errName === 'NotAllowedError' ||
      errName === 'PermissionDeniedError' ||
      errMsg.includes('permission denied') ||
      errMsg.includes('notallowed') ||
      errMsg.includes('denied')
    ) {
      errorType = 'NotAllowedError';
    } else if (
      errName === 'NotFoundError' ||
      errName === 'DevicesNotFoundError' ||
      errMsg.includes('not found') ||
      errMsg.includes('no camera') ||
      errMsg.includes('devicesnotfound')
    ) {
      errorType = 'NotFoundError';
    } else if (errName === 'SecurityError') {
      errorType = 'SecurityError';
    } else if (errName === 'NotSupportedError') {
      errorType = 'NotSupportedError';
    }

    return {
      success: false,
      errorType,
      errorMessage: diag.message,
      diagnostic: diag
    };
  }
}

/**
 * Broadcast channel & storage event synchronization across tabs and standalone popout windows.
 */
export function broadcastScannedCode(code: string, metadata?: any): void {
  try {
    if (typeof window === 'undefined') return;
    const cleanCode = code.trim();
    if (!cleanCode) return;

    // 1. BroadcastChannel API for modern browsers
    if ('BroadcastChannel' in window) {
      try {
        const channel = new BroadcastChannel('mile_pos_scanner_sync');
        channel.postMessage({
          type: 'BARCODE_SCANNED',
          code: cleanCode,
          timestamp: Date.now(),
          metadata
        });
        channel.close();
      } catch (e) {
        console.warn('BroadcastChannel send error:', e);
      }
    }

    // 2. LocalStorage event fallback for cross-window notification
    try {
      localStorage.setItem(
        'mile_scanner_last_code',
        JSON.stringify({ code: cleanCode, timestamp: Date.now(), metadata })
      );
    } catch (e) {
      console.warn('LocalStorage broadcast error:', e);
    }
  } catch (err) {
    console.warn('broadcastScannedCode error:', err);
  }
}

/**
 * Opens a dedicated standalone scanner window outside of any embedded iframe.
 * Standalone windows have full native browser camera permissions and broadcast
 * scanned barcodes back to the POS register window.
 */
export function openStandaloneScanner(): Window | null {
  if (typeof window === 'undefined') return null;
  const baseUrl = window.location.origin + window.location.pathname;
  const targetUrl = `${baseUrl}?scanner=standalone`;
  const width = Math.min(window.screen?.availWidth || 540, 520);
  const height = Math.min(window.screen?.availHeight || 740, 720);
  const left = Math.max(0, (window.screen?.availWidth || 1000) - width - 40);
  const top = 60;

  return window.open(
    targetUrl,
    'mile_pos_live_scanner',
    `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes`
  );
}

/**
 * Enumerates all available video cameras (e.g. Back, Front, USB webcams)
 */
export async function getAvailableCameras(): Promise<CameraDeviceOption[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter(d => d.kind === 'videoinput');
    return videoDevices.map((d, index) => {
      const label = d.label || `Camera ${index + 1}`;
      const lower = label.toLowerCase();
      const isBack = lower.includes('back') || lower.includes('rear') || lower.includes('environment') || lower.includes('macro');
      const isFront = lower.includes('front') || lower.includes('user') || lower.includes('selfie') || lower.includes('facetime');
      return {
        deviceId: d.deviceId,
        label,
        facingMode: isBack ? 'environment' : isFront ? 'user' : undefined
      };
    });
  } catch (e) {
    console.warn('Failed to enumerate camera devices:', e);
    return [];
  }
}

/**
 * Multi-tier camera stream acquisition that automatically cascades through
 * constraints to prevent OverconstrainedError on desktop/laptop webcams,
 * handles preferred camera devices, and prioritizes back-camera for POS devices.
 */
export async function getCameraStream(
  preferredDeviceId?: string,
  preferredFacing: 'environment' | 'user' = 'environment'
): Promise<MediaStream> {
  if (typeof navigator === 'undefined') {
    const err = new Error('Navigator is not available.');
    err.name = 'NotSupportedError';
    throw err;
  }

  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices || !mediaDevices.getUserMedia) {
    const err = new Error('Camera API is not supported in this browser environment.');
    err.name = 'NotSupportedError';
    throw err;
  }

  // Tier 0: If specific camera deviceId is requested
  if (preferredDeviceId) {
    try {
      return await mediaDevices.getUserMedia({
        video: { deviceId: { exact: preferredDeviceId } },
        audio: false
      });
    } catch (e) {
      console.warn('Specified camera device failed, cascading to auto selection:', e);
    }
  }

  // Tier 1: Ideal back/environment camera with 720p (ideal for mobile POS barcode scanning)
  try {
    return await mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: preferredFacing },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
  } catch (err1: any) {
    // If inside an iframe and permission policy failed, or strict NotAllowed, test if simple constraints work
    console.warn('Tier 1 camera acquisition note:', err1?.name, err1?.message);
  }

  // Tier 2: Facing mode without resolution constraints
  try {
    return await mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: preferredFacing }
      },
      audio: false
    });
  } catch (err2: any) {
    console.warn('Tier 2 camera acquisition note:', err2?.name, err2?.message);
  }

  // Tier 3: Opposite facing mode (e.g. user/webcam if environment is unavailable on laptop)
  const oppositeFacing = preferredFacing === 'environment' ? 'user' : 'environment';
  try {
    return await mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: oppositeFacing }
      },
      audio: false
    });
  } catch (err3: any) {
    console.warn('Tier 3 camera acquisition note:', err3?.name, err3?.message);
  }

  // Tier 4: Universal fallback without any constraints (standard laptop webcam / USB cam)
  try {
    return await mediaDevices.getUserMedia({
      video: true,
      audio: false
    });
  } catch (err4: any) {
    console.warn('Tier 4 camera acquisition note:', err4?.name, err4?.message);

    // Tier 5: Device enumeration fallback
    if (mediaDevices.enumerateDevices) {
      try {
        const devices = await mediaDevices.enumerateDevices();
        const videoInputs = devices.filter(d => d.kind === 'videoinput');
        if (videoInputs.length > 0 && videoInputs[0].deviceId) {
          return await mediaDevices.getUserMedia({
            video: { deviceId: { exact: videoInputs[0].deviceId } },
            audio: false
          });
        }
      } catch (enumErr) {
        console.warn('Device enumeration fallback failed:', enumErr);
      }
    }

    // Re-throw final error if all cascades failed
    throw err4;
  }
}

/**
 * Checks if the video stream track supports torch (flashlight).
 */
export function isTorchSupported(stream: MediaStream | null): boolean {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof (track as any).getCapabilities !== 'function') return false;
  try {
    const caps = (track as any).getCapabilities();
    return Boolean(caps && caps.torch);
  } catch {
    return false;
  }
}

/**
 * Toggles the torch (flashlight) on the given video stream if supported.
 */
export async function toggleTorch(stream: MediaStream | null, enabled: boolean): Promise<boolean> {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof (track as any).applyConstraints !== 'function') return false;
  try {
    await (track as any).applyConstraints({
      advanced: [{ torch: enabled }]
    });
    return true;
  } catch (e) {
    console.warn('Failed to toggle torch:', e);
    return false;
  }
}

/**
 * Analyzes browser camera errors and returns clear diagnostic advice.
 */
export function diagnoseCameraError(err: any): CameraDiagnostic {
  const errName = err?.name || '';
  const errMsg = (err?.message || '').toLowerCase();
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  // Iframe security / permissions policy restriction
  if (
    isInIframe &&
    (errName === 'NotAllowedError' ||
      errName === 'PermissionDeniedError' ||
      errName === 'SecurityError' ||
      errMsg.includes('permission denied') ||
      errMsg.includes('permissions policy') ||
      errMsg.includes('feature policy') ||
      errMsg.includes('disallowed'))
  ) {
    return {
      errorType: 'security_iframe',
      title: 'Camera Blocked by Embedded Frame',
      message: 'Live WebRTC camera streaming is restricted inside this embedded preview frame.',
      actionSteps: [
        'Click "📸 Snap Photo with Device Camera" below to use your native camera shutter (100% works inside preview).',
        'Or click "🌐 Open Scanner in New Window" to run standalone with native 60fps live video permissions.',
        'Or type/paste the SKU/Barcode or use any standard USB / Bluetooth barcode gun.'
      ],
      canRetry: true,
      isInIframe: true
    };
  }

  // Browser permission denied in standalone window
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errMsg.includes('permission denied')) {
    return {
      errorType: 'permission_denied',
      title: 'Camera Permission Denied',
      message: 'Your browser has blocked camera access for this application.',
      actionSteps: [
        'Click the camera or lock/tune icon in your browser URL address bar.',
        'Change "Camera" permission from "Block" to "Allow".',
        'Click "Request Permission Again" to re-connect.',
        'Or use "📸 Snap Photo with Device Camera" to take a photo of the barcode without streaming.'
      ],
      canRetry: true,
      isInIframe
    };
  }

  // No physical webcam / camera detected
  if (
    errName === 'NotFoundError' ||
    errName === 'DevicesNotFoundError' ||
    errMsg.includes('no camera') ||
    errMsg.includes('not found') ||
    errMsg.includes('devicesnotfound')
  ) {
    return {
      errorType: 'not_found',
      title: 'No Camera Hardware Detected',
      message: 'No physical webcam or video camera was found connected to this device.',
      actionSteps: [
        'Connect an external USB webcam or use a mobile device/tablet with a built-in camera.',
        'Use "📸 Snap Photo / Upload File" below to scan photos of barcode labels.',
        'Or scan directly using any standard USB / Bluetooth handheld barcode scanner.'
      ],
      canRetry: true,
      isInIframe
    };
  }

  // Camera in use by another application
  if (
    errName === 'NotReadableError' ||
    errName === 'TrackStartError' ||
    errMsg.includes('already in use') ||
    errMsg.includes('busy') ||
    errMsg.includes('could not start video source')
  ) {
    return {
      errorType: 'in_use',
      title: 'Camera Is in Use by Another Application',
      message: 'Another application or browser tab is currently using your camera hardware.',
      actionSteps: [
        'Close other apps using your webcam (Zoom, Google Meet, Teams, FaceTime, OBS).',
        'Close other browser tabs that might have an active camera video stream.',
        'Click "Request Permission Again" to re-acquire the camera stream.'
      ],
      canRetry: true,
      isInIframe
    };
  }

  // Security policy error
  if (errName === 'SecurityError') {
    return {
      errorType: 'security_iframe',
      title: 'Camera Restricted by Security Policy',
      message: 'Camera access is restricted by the current window host or security policy.',
      actionSteps: [
        'Use "📸 Snap Photo with Device Camera" to scan directly via native device camera.',
        'Click "🌐 Open Scanner in New Window" to run standalone outside of the frame.',
        'Or enter the barcode number manually above.'
      ],
      canRetry: true,
      isInIframe: true
    };
  }

  // Not supported error
  if (errName === 'NotSupportedError') {
    return {
      errorType: 'unsupported',
      title: 'Camera Not Supported by Browser',
      message: 'Your browser or connection does not support the WebRTC MediaDevices API.',
      actionSteps: [
        'Please use a modern browser such as Google Chrome, Apple Safari, Microsoft Edge, or Firefox.',
        'Ensure the application is served over a secure HTTPS connection or localhost.',
        'You can also scan using "📸 Snap Photo with Device Camera" or a USB laser gun.'
      ],
      canRetry: false,
      isInIframe
    };
  }

  return {
    errorType: 'unknown',
    title: 'Camera Currently Unavailable',
    message: err?.message || 'Unable to connect to camera video feed.',
    actionSteps: [
      'Click "📸 Snap Photo with Device Camera" to take a photo directly with your device camera.',
      'Click "Request Permission Again" to retry camera connection.',
      'Or click "🌐 Open Scanner in New Window" for full native camera support.',
      'You can also type the barcode or use an external USB/Bluetooth scanner.'
    ],
    canRetry: true,
    isInIframe
  };
}

/**
 * Decodes QR code from a canvas containing video or image data.
 */
export function decodeQrFromCanvas(canvas: HTMLCanvasElement): string | null {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = (jsQR as any)(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth'
    });

    if (code && code.data) {
      const check = sanitizeScannedInput(String(code.data));
      return check.valid ? check.value : null;
    }
  } catch {
    // Canvas read error
  }
  return null;
}

/**
 * Multi-format barcode & QR decoder for live video frames and captured images.
 * Combines native BarcodeDetector (when available), @zxing/browser (universal Safari/Firefox/Chrome/iOS fallback for 1D & 2D),
 * and jsQR, sanitizing every decoded value.
 */
export async function decodeCanvasMultiFormat(canvas: HTMLCanvasElement): Promise<string | null> {
  // 1. Native BarcodeDetector (Chromium/Android fast path)
  if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const detector = new (window as any).BarcodeDetector({
        formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf', 'data_matrix']
      });
      const barcodes = await detector.detect(canvas);
      if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
        const check = sanitizeScannedInput(String(barcodes[0].rawValue));
        if (check.valid) return check.value;
      }
    } catch {
      // Fall through to ZXing
    }
  }

  // 2. Universal @zxing/browser multi-format 1D + 2D decoder (Safari, iOS, Firefox, WebViews)
  try {
    const reader = getZxingReader();
    const res = reader.decodeFromCanvas(canvas);
    const text = res?.getText?.();
    if (text) {
      const check = sanitizeScannedInput(String(text));
      if (check.valid) return check.value;
    }
  } catch {
    // NotFoundException on empty frames is normal
  }

  // 3. jsQR fast inverted-QR fallback
  return decodeQrFromCanvas(canvas);
}

/**
 * Decodes barcode or QR code from a file (e.g. photo snapped by device camera shutter).
 * Employs multi-scale rendering, BarcodeDetector, @zxing/browser (EAN-13/8, UPC-A/E, CODE-128/39, QR), and jsQR with contrast thresholding.
 */
export async function decodeCodeFromImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        // Multi-resolution scaling to handle modern 12-48MP smartphone photos quickly and accurately
        const targetScales = [1200, 800, 1600];

        for (const maxDim of targetScales) {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;

          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) continue;

          ctx.drawImage(img, 0, 0, w, h);

          // 1. Multi-format decode (BarcodeDetector + ZXing + jsQR)
          const detected = await decodeCanvasMultiFormat(canvas);
          if (detected) {
            resolve(detected);
            return;
          }

          // 2. High-contrast thresholding for barcodes/QRs with shadows or glare
          try {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const d = imgData.data;
            for (let i = 0; i < d.length; i += 4) {
              const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
              const v = lum > 128 ? 255 : 0;
              d[i] = v;
              d[i + 1] = v;
              d[i + 2] = v;
            }
            ctx.putImageData(imgData, 0, 0);
            const contrastDetected = await decodeCanvasMultiFormat(canvas);
            if (contrastDetected) {
              resolve(contrastDetected);
              return;
            }
          } catch {
            // Ignore threshold error
          }
        }

        resolve(null);
      };
      img.onerror = () => resolve(null);
      img.src = event.target?.result as string;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}
