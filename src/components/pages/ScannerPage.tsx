import React, { useState, useRef, useEffect } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Product, Order } from '../../types/erp';
import { playScanSound } from '../../hooks/useBarcodeScanner';
import {
  getCameraStream,
  getAvailableCameras,
  diagnoseCameraError,
  CameraDiagnostic,
  CameraDeviceOption,
  decodeQrFromCanvas,
  decodeCodeFromImageFile,
  openStandaloneScanner,
  isTorchSupported,
  toggleTorch,
  requestMobileCameraAccess,
  CameraPermissionCheckResult
} from '../../utils/cameraScanner';
import { BrowserCameraSettingsGuide } from '../common/BrowserCameraSettingsGuide';
import { CameraPermissionModal, CameraErrorType } from '../common/CameraPermissionModal';
import {
  QrCode,
  Camera,
  Search,
  CheckCircle2,
  AlertTriangle,
  Download,
  Printer,
  Plus,
  ShoppingCart,
  SlidersHorizontal,
  Package,
  Layers,
  Sparkles,
  Barcode,
  Receipt,
  FileText,
  RefreshCw,
  Upload,
  ExternalLink,
  ShieldAlert,
  Zap,
  ZapOff,
  SwitchCamera,
  History,
  Clock,
  Trash2,
  ArrowRight
} from 'lucide-react';

export interface RecentScanItem {
  id: string;
  type: 'product' | 'order' | 'unknown';
  code: string;
  name: string;
  detail?: string;
  timestamp: string;
  stock?: number;
  unit?: string;
  price?: number;
  total?: number;
  status?: string;
  productId?: string;
  orderId?: string;
}

export const ScannerPage: React.FC = () => {
  const { db, allBizProducts, activeBranchId, setCurrentPage, adjustStock, checkoutPOS, triggerConfetti, formatCurrency, addToast, setSelectedOrderForInvoice, formatDateTime, language } = useErp();

  const [scannedInput, setScannedInput] = useState('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [matchedOrder, setMatchedOrder] = useState<Order | null>(null);
  const [scanSuccessAnim, setScanSuccessAnim] = useState(false);
  const [saleQty, setSaleQty] = useState<number>(1);

  // Recent Scans State (Tracks last 10 scanned items with timestamps)
  const [recentScans, setRecentScans] = useState<RecentScanItem[]>(() => {
    try {
      const stored = localStorage.getItem('milemarket_recent_scans');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.slice(0, 10);
        }
      }
    } catch (e) {
      console.warn('Could not read recent scans from storage:', e);
    }
    return [];
  });

  // Generator State
  const [genMode, setGenMode] = useState<'product' | 'invoice' | 'custom'>('product');
  const [genText, setGenText] = useState(
    db.products[0] ? `MILE_PRODUCT|ID:${db.products[0].id}|SKU:${db.products[0].sku}|CODE:${db.products[0].code}` : 'PRD-0001'
  );
  const genQrCanvasRef = useRef<HTMLCanvasElement>(null);

  // Camera state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraDiagnostic, setCameraDiagnostic] = useState<CameraDiagnostic | null>(null);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [availableDevices, setAvailableDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasTorch, setHasTorch] = useState(false);
  const [torchActive, setTorchActive] = useState(false);
  const [isPermissionModalOpen, setIsPermissionModalOpen] = useState(false);
  const [permissionModalErrorType, setPermissionModalErrorType] = useState<CameraErrorType | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanIntervalRef = useRef<any>(null);
  const lastScannedTimeRef = useRef<number>(0);

  // Probe available camera devices
  useEffect(() => {
    getAvailableCameras().then(devices => {
      setAvailableDevices(devices);
      if (devices.length > 0 && !selectedDeviceId) {
        const back = devices.find(d => d.facingMode === 'environment');
        setSelectedDeviceId(back ? back.deviceId : devices[0].deviceId);
      }
    });
  }, []);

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

  // Generate QR whenever genText changes
  useEffect(() => {
    if (genQrCanvasRef.current && genText) {
      QRCode.toCanvas(
        genQrCanvasRef.current,
        genText,
        {
          width: 170,
          margin: 1.5,
          color: {
            dark: '#022c22',
            light: '#ffffff'
          }
        },
        err => {
          if (err) console.error('Error generating QR:', err);
        }
      );
    }
  }, [genText]);

  // Lookup function
  const handleLookup = (codeStr: string) => {
    const raw = codeStr.trim();
    if (!raw) return;

    // 1. Check for Product QR Code formats
    if (raw.startsWith('MILE_PRODUCT|') || raw.startsWith('NEXUS:')) {
      let productId = '';
      let sku = '';
      let code = '';

      if (raw.startsWith('MILE_PRODUCT|')) {
        const segs = raw.replace('MILE_PRODUCT|', '').split('|');
        for (const s of segs) {
          if (s.startsWith('ID:')) productId = s.replace('ID:', '');
          if (s.startsWith('SKU:')) sku = s.replace('SKU:', '');
          if (s.startsWith('CODE:')) code = s.replace('CODE:', '');
        }
      } else if (raw.startsWith('NEXUS:')) {
        const parts = raw.split(':');
        productId = parts[1] || '';
        code = parts[2] || '';
        sku = parts[3] || '';
      }

      const byProduct = db.products.find(
        p => (productId && p.id === productId) || (sku && p.sku === sku) || (code && p.code === code)
      );

      if (byProduct) {
        triggerProductFound(byProduct);
        return;
      }
    }

    // 2. Check for Invoice QR Code formats
    if (raw.startsWith('MILE_INVOICE|') || raw.startsWith('TRA_EFD|')) {
      let orderNum = '';
      let receiptNum = '';

      const segs = raw.split('|');
      for (const s of segs) {
        if (s.startsWith('ORDER:')) orderNum = s.replace('ORDER:', '');
        if (s.startsWith('RECEIPT:')) receiptNum = s.replace('RECEIPT:', '');
      }

      const byOrder = db.orders.find(
        o => (orderNum && o.number.toLowerCase() === orderNum.toLowerCase()) ||
             (receiptNum && (o.efdReceiptNumber?.toLowerCase() === receiptNum.toLowerCase() || o.number.toLowerCase() === receiptNum.toLowerCase()))
      );

      if (byOrder) {
        triggerOrderFound(byOrder);
        return;
      }
    }

    // 3. Fallback direct check in products
    const foundProduct = db.products.find(
      p =>
        p.code.toLowerCase() === raw.toLowerCase() ||
        p.sku.toLowerCase() === raw.toLowerCase() ||
        p.name.toLowerCase() === raw.toLowerCase()
    );

    if (foundProduct) {
      triggerProductFound(foundProduct);
      return;
    }

    // 4. Fallback direct check in orders
    const foundOrder = db.orders.find(
      o =>
        o.number.toLowerCase() === raw.toLowerCase() ||
        (o.efdReceiptNumber && o.efdReceiptNumber.toLowerCase() === raw.toLowerCase())
    );

    if (foundOrder) {
      triggerOrderFound(foundOrder);
      return;
    }

    if (activeBranchId !== 'all') {
      const existsElsewhere = allBizProducts.find(
        p =>
          p.code.toLowerCase() === raw.toLowerCase() ||
          p.sku.toLowerCase() === raw.toLowerCase() ||
          p.name.toLowerCase() === raw.toLowerCase() ||
          raw.includes(p.id) ||
          (p.barcode && p.barcode === raw)
      );
      if (existsElsewhere) {
        addToast(
          language === 'sw'
            ? 'Bidhaa hii haipatikani katika tawi hili ulilochagua.'
            : 'This product is not available at the selected branch.',
          'warning'
        );
        setMatchedProduct(null);
        setMatchedOrder(null);
        return;
      }
    }

    addToast(`No product or invoice found matching: "${raw}"`, 'error');
    addRecentScan({
      type: 'unknown',
      code: raw,
      name: `Unmatched Scan (${raw})`,
      detail: 'Item not found in current branch or catalog',
      status: 'Not Found'
    });
    setMatchedProduct(null);
    setMatchedOrder(null);
  };

  const formatScanTime = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      const now = new Date();
      const diffMs = now.getTime() - d.getTime();
      const diffMins = Math.floor(diffMs / 60000);

      if (diffMins < 1) return language === 'sw' ? 'Sasa hivi' : 'Just now';
      if (diffMins < 60) return language === 'sw' ? `Dak ${diffMins} zilizopita` : `${diffMins}m ago`;

      return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      return isoStr;
    }
  };

  const addRecentScan = (item: Omit<RecentScanItem, 'id' | 'timestamp'>) => {
    const newItem: RecentScanItem = {
      id: `scan-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...item
    };

    setRecentScans(prev => {
      const nextScans = [newItem, ...prev].slice(0, 10);
      try {
        localStorage.setItem('milemarket_recent_scans', JSON.stringify(nextScans));
      } catch (e) {
        console.warn('Could not save recent scans:', e);
      }
      return nextScans;
    });
  };

  const handleClearRecentScans = () => {
    setRecentScans([]);
    try {
      localStorage.removeItem('milemarket_recent_scans');
      addToast(language === 'sw' ? 'Historia ya skani imefutwa' : 'Recent scans cleared', 'info');
    } catch (e) {
      console.warn(e);
    }
  };

  const handleSelectRecentScan = (scan: RecentScanItem) => {
    if (scan.type === 'product') {
      const prod =
        (scan.productId && db.products.find(p => p.id === scan.productId)) ||
        db.products.find(p => p.code.toLowerCase() === scan.code.toLowerCase() || p.sku.toLowerCase() === scan.code.toLowerCase());

      if (prod) {
        setMatchedProduct(prod);
        setMatchedOrder(null);
        setScannedInput(prod.code);
        setSaleQty(1);
        addToast(`Loaded ${prod.name} from recent scans`, 'info');
        return;
      }
    } else if (scan.type === 'order') {
      const ord =
        (scan.orderId && db.orders.find(o => o.id === scan.orderId)) ||
        db.orders.find(o => o.number.toLowerCase() === scan.code.toLowerCase());

      if (ord) {
        setMatchedOrder(ord);
        setMatchedProduct(null);
        setScannedInput(ord.number);
        addToast(`Loaded Order #${ord.number} from recent scans`, 'info');
        return;
      }
    }

    handleLookup(scan.code);
  };

  const triggerProductFound = (prod: Product) => {
    setMatchedProduct(prod);
    setMatchedOrder(null);
    setScanSuccessAnim(true);
    setSaleQty(1);
    addToast(`Identified Product: ${prod.name} (${prod.code})`, 'success');
    addRecentScan({
      type: 'product',
      code: prod.code || prod.sku,
      name: prod.name,
      detail: `SKU: ${prod.sku} · Available: ${prod.quantity} ${prod.unit || 'pcs'}`,
      stock: prod.quantity,
      unit: prod.unit || 'pcs',
      price: prod.sellingPrice,
      productId: prod.id,
      status: prod.quantity <= (prod.minStock ?? 5) ? 'Low Stock' : 'Active'
    });
    setTimeout(() => setScanSuccessAnim(false), 800);
  };

  const handleCompleteSaleForProduct = () => {
    if (!matchedProduct) return;
    if (saleQty <= 0) {
      addToast('Please enter a valid quantity greater than 0.', 'warning');
      return;
    }
    if (saleQty > matchedProduct.quantity) {
      addToast(`Cannot sell ${saleQty}. Only ${matchedProduct.quantity} ${matchedProduct.unit || 'units'} available in stock.`, 'error');
      return;
    }

    try {
      const order = checkoutPOS(
        [{ productId: matchedProduct.id, quantity: saleQty, price: matchedProduct.sellingPrice, name: matchedProduct.name }],
        null,
        0,
        'Cash'
      );
      playScanSound('success');
      triggerConfetti();
      addToast(`Sale completed successfully! Order #${order.number}`, 'success');
      setSelectedOrderForInvoice(order);
      setMatchedProduct(null);
      setScannedInput('');
      setSaleQty(1);
    } catch (err: any) {
      addToast(err?.message || 'Failed to complete sale transaction.', 'error');
    }
  };

  const triggerOrderFound = (ord: Order) => {
    setMatchedOrder(ord);
    setMatchedProduct(null);
    setScanSuccessAnim(true);
    addToast(`Identified Customer Invoice: ${ord.number}`, 'success');
    addRecentScan({
      type: 'order',
      code: ord.number,
      name: `Invoice #${ord.number}`,
      detail: `${ord.items.length} items · Payment: ${ord.paymentStatus}`,
      total: ord.total,
      orderId: ord.id,
      status: ord.status
    });
    setTimeout(() => setScanSuccessAnim(false), 800);
  };

  // Camera toggle & multi-tier acquisition
  const toggleCamera = async () => {
    if (isCameraActive) {
      stopCamera();
    } else {
      await startCamera();
    }
  };

  // Robust mobile camera permission check and stream acquisition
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
        addToast(language === 'sw' ? 'Kamera imeunganishwa kikamilifu!' : 'Mobile camera activated successfully!', 'success');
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
      console.warn('Camera request error:', err);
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
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (isCameraActive) {
      setTimeout(() => startCamera(), 50);
    }
  };

  // Continuous video scanning loop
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
      if (now - lastScannedTimeRef.current < 1500) return;

      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      let detected: string | null = null;
      if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        try {
          const detector = new (window as any).BarcodeDetector({
            formats: ['qr_code', 'ean_13', 'code_128', 'code_39', 'upc_a', 'upc_e']
          });
          const barcodes = await detector.detect(canvas);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            detected = barcodes[0].rawValue.trim();
          }
        } catch {
          // Fallback to jsQR
        }
      }

      if (!detected) {
        detected = decodeQrFromCanvas(canvas);
      }

      if (detected) {
        lastScannedTimeRef.current = now;
        playScanSound('success');
        setScannedInput(detected);
        handleLookup(detected);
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
    try {
      const detected = await decodeCodeFromImageFile(file);
      if (detected) {
        playScanSound('success');
        setScannedInput(detected);
        handleLookup(detected);
        addToast(`Code detected from image: ${detected}`, 'success');
      } else {
        playScanSound('error');
        addToast('No readable barcode or QR code found in image.', 'warning');
      }
    } catch {
      addToast('Failed to process image file.', 'error');
    } finally {
      setIsDecodingImage(false);
      if (e.target) e.target.value = '';
    }
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const handleDownloadGenQr = () => {
    const canvas = genQrCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `QR-${genText}.png`;
    a.click();
    addToast('QR image downloaded', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-indigo-950 rounded-2xl p-5 text-white shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/30 text-indigo-300 text-xs font-semibold">
              Optical Hub
            </span>
            <span className="text-xs text-slate-400 font-mono">CODE128 & QR Matrix</span>
          </div>
          <h2 className="text-xl font-bold mt-1">Barcode & QR Code Station</h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Instant point-and-scan product identification, label generator, and fast inventory adjustments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleCamera}
            disabled={isStartingCamera}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer shadow-md ${
              isCameraActive
                ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-950/20'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/20'
            }`}
          >
            {isStartingCamera ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            <span>{isStartingCamera ? 'Connecting...' : isCameraActive ? 'Close Camera' : 'Open Camera & Scan'}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isDecodingImage}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-all cursor-pointer shadow-md shadow-indigo-950/20"
          >
            {isDecodingImage ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>{isDecodingImage ? 'Decoding...' : 'Upload Barcode / QR Code'}</span>
          </button>
        </div>
      </div>

      {/* Hidden processing canvas and photo file input */}
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Interactive Scanner & Detection Result (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Scanner Terminal */}
          <div
            className={`bg-white rounded-2xl border p-5 shadow-2xs transition-all duration-300 ${
              scanSuccessAnim
                ? 'border-emerald-500 ring-4 ring-emerald-500/20'
                : 'border-slate-200/90'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Barcode className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-sm">Optical Laser Scanner Input</h3>
              </div>
              <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                Listening for scan events
              </span>
            </div>

            {/* Camera Viewport (Conditional) */}
            {/* Camera Viewport (Conditional) */}
            {isCameraActive ? (
              <div className="relative mb-4 bg-black rounded-xl overflow-hidden aspect-video flex items-center justify-center border-2 border-indigo-500 shadow-md">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-red-500 shadow-lg shadow-red-500 animate-pulse"></div>

                {/* Scanner Status Bar */}
                <div className="absolute top-2 inset-x-3 bg-black/75 backdrop-blur-xs text-white text-[11px] px-3 py-1.5 rounded-lg flex items-center justify-between font-mono shadow-sm z-10">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${cameraError ? 'bg-rose-500' : isStartingCamera ? 'bg-amber-400 animate-ping' : 'bg-emerald-400 animate-pulse'}`}></span>
                    <span className="font-bold">
                      Scanner Status: {cameraError ? 'Camera Blocked - Please check settings' : isStartingCamera ? 'Accessing Camera...' : 'Ready to Scan'}
                    </span>
                  </div>
                </div>

                <div className="absolute bottom-2 inset-x-3 bg-black/75 backdrop-blur-xs text-white text-[11px] px-3 py-1.5 rounded-lg font-mono flex items-center justify-between z-10">
                  <span>Align code with laser line</span>
                  <div className="flex items-center gap-2">
                    {hasTorch && (
                      <button
                        type="button"
                        onClick={handleToggleTorch}
                        className={`px-2.5 py-1 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                          torchActive ? 'bg-amber-500 text-slate-950 shadow-md' : 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                        }`}
                        title="Toggle Flashlight Torch"
                      >
                        {torchActive ? <Zap className="w-3 h-3" /> : <ZapOff className="w-3 h-3" />}
                        <span>{torchActive ? 'Flash ON' : 'Flash OFF'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleFlipCamera}
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <SwitchCamera className="w-3 h-3" />
                      <span>Flip</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Input Form */}
            <form
              onSubmit={e => {
                e.preventDefault();
                handleLookup(scannedInput);
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={scannedInput}
                  onChange={e => setScannedInput(e.target.value)}
                  placeholder="Scan with USB laser gun or type PRD-0001, WM-001..."
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-indigo-600 focus:bg-white"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer"
              >
                Scan / Find
              </button>
            </form>

            {/* Quick Lookup Buttons from real inventory/orders */}
            {(db.products.length > 0 || db.orders.length > 0) && (
              <div className="mt-4 pt-3 border-t border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                  Quick lookup from your existing catalog & orders:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {db.products.slice(0, 4).map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setScannedInput(p.code);
                        handleLookup(p.code);
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 text-slate-700 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer"
                    >
                      📦 {p.code} ({p.name.slice(0, 14)}...)
                    </button>
                  ))}
                  {db.orders.slice(0, 2).map(o => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        setScannedInput(o.number);
                        handleLookup(o.number);
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 text-slate-700 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer"
                    >
                      🧾 {o.number}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Result 1: Matched Product Details Card */}
          {matchedProduct && (
            <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Product Verified
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1">
                    {matchedProduct.name}
                  </h3>
                  <div className="text-xs font-mono text-slate-400 mt-0.5">
                    {matchedProduct.code} · SKU: {matchedProduct.sku}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-400">Retail Unit Price</div>
                  <div className="text-lg font-black text-emerald-950 font-mono">
                    {formatCurrency(matchedProduct.sellingPrice)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400">Available Stock:</span>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {matchedProduct.quantity} {matchedProduct.unit}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Min Alert Target:</span>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {matchedProduct.minStock} {matchedProduct.unit}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Unit Cost:</span>
                  <div className="font-bold text-slate-900 mt-0.5 font-mono">
                    {formatCurrency(matchedProduct.purchasePrice)}
                  </div>
                </div>
              </div>

              {/* Quantity and Complete Sale Checkout */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Quantity to Sell:</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={matchedProduct.quantity}
                      value={saleQty}
                      onChange={e => setSaleQty(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-20 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-center"
                    />
                    <span className="text-xs text-slate-500">{matchedProduct.unit || 'pcs'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs py-1 px-3 bg-emerald-50 rounded-xl border border-emerald-100">
                  <span className="text-emerald-800 font-semibold">Total Sale Amount:</span>
                  <span className="font-black text-emerald-950 font-mono text-sm">
                    {formatCurrency(matchedProduct.sellingPrice * saleQty)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCompleteSaleForProduct}
                    className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-950/20 cursor-pointer transition-all"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Complete Sale & Checkout</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      adjustStock(matchedProduct.id, 'STOCK_IN', 5, 'Quick scan replenishment');
                      setMatchedProduct(prev => (prev ? { ...prev, quantity: prev.quantity + 5 } : null));
                      addToast('Stock replenished by +5 units', 'success');
                    }}
                    className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-emerald-700" />
                    <span>Quick Add +5 Stock</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Result 2: Matched Customer Invoice Details Card */}
          {matchedOrder && (
            <div className="bg-white rounded-2xl border border-teal-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800 bg-teal-50 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <Receipt className="w-3 h-3 text-teal-700" /> Customer Invoice Verified
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1">
                    Order #{matchedOrder.number}
                  </h3>
                  <div className="text-xs font-mono text-slate-400 mt-0.5">
                    Receipt Ref: {matchedOrder.number}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-400">Total Amount</div>
                  <div className="text-lg font-black text-emerald-950 font-mono">
                    {formatCurrency(matchedOrder.total)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400">Fulfillment:</span>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {matchedOrder.status}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Payment:</span>
                  <div className="font-bold text-emerald-800 mt-0.5">
                    {matchedOrder.paymentStatus} ({matchedOrder.paymentMethod || 'Cash'})
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Items:</span>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {matchedOrder.items.reduce((s, it) => s + it.quantity, 0)} items
                  </div>
                </div>
              </div>

              {/* Action */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrderForInvoice(matchedOrder)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>Open Full Sales Invoice</span>
                </button>
              </div>
            </div>
          )}

          {!matchedProduct && !matchedOrder && (
            <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center text-slate-400">
              <QrCode className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
              <div className="text-sm font-semibold text-slate-600">No product or invoice currently scanned</div>
              <div className="text-xs text-slate-400 mt-1">
                Scan or enter any product code, barcode, or invoice number to inspect details and instant actions
              </div>
            </div>
          )}

          {/* Recent Scans Section (Last 10 Items Scanned) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#005B3A] border border-emerald-200/70 flex items-center justify-center shadow-xs">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 text-sm">
                      {language === 'sw' ? 'Skani za Hivi Karibuni' : 'Recent Scans'}
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {recentScans.length} / 10
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {language === 'sw'
                      ? 'Orodha ya vitu 10 vilivyoskaniwa hivi karibuni na muda wake'
                      : 'Last 10 items scanned with timestamps to track recent inventory actions'}
                  </p>
                </div>
              </div>

              {recentScans.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearRecentScans}
                  className="px-2.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Clear recent scan history"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{language === 'sw' ? 'Futa' : 'Clear'}</span>
                </button>
              )}
            </div>

            {recentScans.length === 0 ? (
              <div className="py-7 px-4 bg-slate-50/70 border border-dashed border-slate-200 rounded-xl text-center text-slate-400">
                <Clock className="w-6 h-6 mx-auto mb-1.5 opacity-40 text-slate-400" />
                <div className="text-xs font-bold text-slate-600">No recent scans yet</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Scan barcodes, QR codes, or enter item codes above to track your inventory scans here
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                {recentScans.map((scan) => {
                  const isCurrentMatch =
                    (scan.type === 'product' && matchedProduct?.code === scan.code) ||
                    (scan.type === 'order' && matchedOrder?.number === scan.code);

                  return (
                    <div
                      key={scan.id}
                      onClick={() => handleSelectRecentScan(scan)}
                      className={`p-3 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        isCurrentMatch
                          ? 'bg-emerald-50/80 hover:bg-emerald-100/60'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            scan.type === 'product'
                              ? 'bg-emerald-100/70 text-emerald-800'
                              : scan.type === 'order'
                              ? 'bg-teal-100/70 text-teal-800'
                              : 'bg-amber-100/70 text-amber-800'
                          }`}
                        >
                          {scan.type === 'product' ? (
                            <Package className="w-4 h-4" />
                          ) : scan.type === 'order' ? (
                            <Receipt className="w-4 h-4" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900 truncate">
                              {scan.name}
                            </span>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.2 rounded-md ${
                                scan.type === 'product'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : scan.type === 'order'
                                  ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {scan.type === 'product' ? 'Product' : scan.type === 'order' ? 'Invoice' : 'Unmatched'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono mt-0.5">
                            <span className="font-semibold text-slate-700">{scan.code}</span>
                            {scan.stock !== undefined && (
                              <>
                                <span>·</span>
                                <span className={scan.stock <= 5 ? 'text-amber-600 font-bold' : 'text-slate-600'}>
                                  Stock: {scan.stock} {scan.unit}
                                </span>
                              </>
                            )}
                            {scan.price !== undefined && (
                              <>
                                <span>·</span>
                                <span className="font-bold text-[#005B3A]">
                                  {formatCurrency(scan.price)}
                                </span>
                              </>
                            )}
                            {scan.total !== undefined && (
                              <>
                                <span>·</span>
                                <span className="font-bold text-teal-800">
                                  {formatCurrency(scan.total)}
                                </span>
                              </>
                            )}
                            {scan.detail && scan.type === 'unknown' && (
                              <>
                                <span>·</span>
                                <span className="text-slate-400 italic">{scan.detail}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 flex-shrink-0 text-right">
                        <div
                          className="text-[10px] text-slate-400 font-mono flex items-center gap-1"
                          title={`Exact scan timestamp: ${new Date(scan.timestamp).toLocaleString()}`}
                        >
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{formatScanTime(scan.timestamp)}</span>
                        </div>
                        <span className="p-1 rounded-md text-slate-400 hover:text-emerald-700">
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Code Generator & Printable Label Sheets (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">QR Code & Barcode Generator</h3>
              <p className="text-xs text-slate-400">Create printable codes for product tags, shelves, and customer invoices</p>
            </div>

            {/* Generator Mode Selector */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setGenMode('product');
                  if (db.products[0]) {
                    setGenText(`MILE_PRODUCT|ID:${db.products[0].id}|SKU:${db.products[0].sku}|CODE:${db.products[0].code}`);
                  }
                }}
                className={`flex-1 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  genMode === 'product' ? 'bg-emerald-700 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Product QR
              </button>
              <button
                type="button"
                onClick={() => {
                  setGenMode('invoice');
                  if (db.orders[0]) {
                    setGenText(`MILE_INVOICE|ORDER:${db.orders[0].number}|TOTAL:${db.orders[0].total}|DATE:${db.orders[0].createdAt}`);
                  }
                }}
                className={`flex-1 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  genMode === 'invoice' ? 'bg-emerald-700 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Invoice QR
              </button>
              <button
                type="button"
                onClick={() => setGenMode('custom')}
                className={`flex-1 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  genMode === 'custom' ? 'bg-emerald-700 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Custom
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                {genMode === 'product' ? 'Select Product' : genMode === 'invoice' ? 'Select Customer Order' : 'Custom Text / Payload'}
              </label>

              {genMode === 'product' && (
                <select
                  onChange={e => {
                    const p = db.products.find(item => item.id === e.target.value);
                    if (p) {
                      setGenText(`MILE_PRODUCT|ID:${p.id}|SKU:${p.sku}|CODE:${p.code}|PRICE:${p.sellingPrice}`);
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:border-emerald-600 outline-none"
                >
                  {db.products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.code} - {p.name} ({formatCurrency(p.sellingPrice)})
                    </option>
                  ))}
                </select>
              )}

              {genMode === 'invoice' && (
                <select
                  onChange={e => {
                    const o = db.orders.find(item => item.id === e.target.value);
                    if (o) {
                      setGenText(`MILE_INVOICE|ORDER:${o.number}|TOTAL:${o.total}|DATE:${o.createdAt}`);
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:border-emerald-600 outline-none"
                >
                  {db.orders.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.number} - {formatCurrency(o.total)} ({o.paymentStatus})
                    </option>
                  ))}
                </select>
              )}

              {genMode === 'custom' && (
                <input
                  type="text"
                  value={genText}
                  onChange={e => setGenText(e.target.value)}
                  placeholder="Type any SKU, Barcode, or URL to encode..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:border-emerald-600 outline-none"
                />
              )}
            </div>

            {/* Generated QR View */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 flex flex-col items-center justify-center text-center">
              <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-2xs mb-2">
                <canvas ref={genQrCanvasRef}></canvas>
              </div>
              <span className="font-mono text-[11px] font-bold text-slate-800 break-all max-w-[280px]">{genText}</span>

              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleDownloadGenQr}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download QR PNG</span>
                </button>
              </div>
            </div>
          </div>

          {/* Printable Labels Sheet Preview */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Printable Barcode Labels</h3>
                <p className="text-xs text-slate-400">Sticky retail price tags ready to print</p>
              </div>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Labels</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px]">
              {db.products.slice(0, 4).map(p => (
                <div
                  key={p.id}
                  className="p-2.5 border border-slate-200 rounded-xl bg-slate-50/50 flex flex-col justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-900 truncate">{p.name}</div>
                    <div className="font-mono text-slate-400 text-[9px]">{p.code}</div>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="font-mono font-bold text-slate-900">
                      {formatCurrency(p.sellingPrice)}
                    </span>
                    <span className="font-mono text-[9px] text-slate-500">{p.sku}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* User-friendly Camera Permission Dialog (Handles NotAllowedError and NotFoundError) */}
      <CameraPermissionModal
        isOpen={isPermissionModalOpen}
        onClose={() => setIsPermissionModalOpen(false)}
        errorType={permissionModalErrorType}
        diagnostic={cameraDiagnostic}
        onRetry={handleRequestMobileCameraAccess}
        isRetrying={isStartingCamera}
        onTriggerNativePhoto={() => fileInputRef.current?.click()}
        language={language}
      />
    </div>
  );
};
