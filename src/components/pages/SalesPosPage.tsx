import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { QuickScannerModal } from '../common/QuickScannerModal';
import { MobileCameraScanner } from '../common/MobileCameraScanner';
import { useBarcodeScanner, parseScannedBarcode } from '../../hooks/useBarcodeScanner';
import { ThermalReceiptModal } from '../common/ThermalReceiptModal';
import { ThermalReceiptLayoutModal } from '../common/ThermalReceiptLayoutModal';
import { CrdbReceiptModal } from '../common/CrdbReceiptModal';
import { Order, OrderPaymentSplit, Product } from '../../types/erp';
import { isMobileMoneyMethod } from '../../services/posEngine';
import { sendSingleSms } from '../../services/smsService';
import {
  isPosSoundEnabled,
  setPosSoundEnabled,
  playSuccessChime,
  playScanBeep,
  playWarningBeep,
  unlockAudioOnUserGesture
} from '../../utils/audio';
import { openStandaloneScanner } from '../../utils/cameraScanner';
import {
  ShoppingBag,
  Search,
  Plus,
  Minus,
  Trash2,
  User,
  UserPlus,
  CreditCard,
  Banknote,
  Smartphone,
  Building,
  CheckCircle2,
  Printer,
  Sparkles,
  ArrowRight,
  Package,
  MapPin,
  QrCode,
  Camera,
  Wifi,
  WifiOff,
  RefreshCw,
  HardDrive,
  Zap,
  Barcode,
  FileText,
  Volume2,
  VolumeX,
  ExternalLink,
  AlertTriangle,
  X,
  Check,
  Calculator,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Tag,
  Percent,
  TrendingUp,
  TrendingDown,
  Split
} from 'lucide-react';

interface SplitRowDraft {
  id: string;
  method: string;
  amount: string;
  reference: string;
}

const createIdempotencyKey = () =>
  `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const SalesPosPage: React.FC = () => {
  const {
    db,
    checkoutPOS,
    saveCustomer,
    formatCurrency,
    setSelectedOrderForInvoice,
    addToast,
    language,
    t,
    activeBranchId,
    isOnline,
    pendingOfflineCount,
    setOfflineSyncModalOpen,
    syncOfflineNow,
    isSyncingOffline,
    simulatedOffline,
    toggleSimulatedOffline,
    currentUser,
    requestDiscountApproval
  } = useErp();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discount, setDiscount] = useState<number>(0);
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountInputValue, setDiscountInputValue] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isInlineScannerOpen, setIsInlineScannerOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState<boolean>(false);
  const [posThermalOrder, setPosThermalOrder] = useState<Order | null>(null);
  const [isThermalModalOpen, setIsThermalModalOpen] = useState(false);
  const [isReceiptLayoutModalOpen, setIsReceiptLayoutModalOpen] = useState(false);
  const [selectedLayoutOrder, setSelectedLayoutOrder] = useState<Order | null>(null);
  const [autoPrintThermal, setAutoPrintThermal] = useState<boolean>(() => {
    return localStorage.getItem('pos_auto_print_thermal') !== 'false';
  });
  const [autoSendSms, setAutoSendSms] = useState<boolean>(() => {
    return localStorage.getItem('pos_auto_send_sms') !== 'false';
  });

  // Sound preference state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isPosSoundEnabled());

  // Payment settlement state (single + split + mobile money)
  const [activePaymentMethod, setActivePaymentMethod] = useState<string>('Cash');
  const [cashTenderedInput, setCashTenderedInput] = useState<string>('');
  const [mobileMoneyReference, setMobileMoneyReference] = useState<string>('');
  const [confirmMobileMoneyNow, setConfirmMobileMoneyNow] = useState<boolean>(false);
  const [isSplitPaymentMode, setIsSplitPaymentMode] = useState<boolean>(false);
  const [splitPayments, setSplitPayments] = useState<SplitRowDraft[]>([
    { id: 'sp-1', method: 'Cash', amount: '', reference: '' },
    { id: 'sp-2', method: 'M-Pesa', amount: '', reference: '' }
  ]);
  const [isProcessingSale, setIsProcessingSale] = useState<boolean>(false);
  const [cartIdempotencyKey, setCartIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [clearCartConfirmOpen, setClearCartConfirmOpen] = useState<boolean>(false);

  // Quick Register Customer Modal state
  const [isQuickCustomerModalOpen, setIsQuickCustomerModalOpen] = useState<boolean>(false);
  const [quickCustForm, setQuickCustForm] = useState({
    name: '',
    phone: '',
    email: '',
    tinNumber: ''
  });

  // Success Confirmation Modal (CRDB Bank style receipt)
  const [completedOrderInfo, setCompletedOrderInfo] = useState<{
    order: Order;
    cashTendered?: number;
    cashChange?: number;
  } | null>(null);
  const [selectedCrdbOrder, setSelectedCrdbOrder] = useState<Order | null>(null);

  // Scanner status feedback indicator
  const [scannerFeedback, setScannerFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
    productName?: string;
    code?: string;
  } | null>(null);

  // Cart state
  const [cart, setCart] = useState<
    {
      productId: string;
      name: string;
      price: number;
      originalPrice?: number;
      quantity: number;
      maxQty: number;
      discountType?: 'percent' | 'fixed' | 'none';
      discountValue?: number;
      itemDiscount?: number;
      finalPrice?: number;
    }[]
  >([]);

  // Item Discount Modal State
  const [itemDiscountModalProduct, setItemDiscountModalProduct] = useState<{
    productId: string;
    name: string;
    originalPrice: number;
  } | null>(null);
  const [itemDiscType, setItemDiscType] = useState<'percent' | 'fixed'>('percent');
  const [itemDiscInput, setItemDiscInput] = useState<string>('');

  const searchInputRef = useRef<HTMLInputElement>(null);

  const toggleSoundSetting = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setPosSoundEnabled(next);
    if (next) {
      playScanBeep();
    }
  };

  // Filter products for POS (respecting activeBranchId if specified)
  const filteredProducts = useMemo(() => {
    return db.products.filter(p => {
      if (p.status !== 'Active') return false;
      if (activeBranchId !== 'all' && p.branchId !== activeBranchId) return false;
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (
        search &&
        !`${p.name} ${p.sku} ${p.code} ${p.barcode || ''}`.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [db.products, activeBranchId, selectedCategory, search]);

  const addToCart = useCallback((productId: string, qtyToAdd: number = 1) => {
    unlockAudioOnUserGesture();
    const prod = db.products.find(p => p.id === productId);
    if (!prod) return;

    if (prod.quantity <= 0) {
      playWarningBeep();
      addToast(
        language === 'sw' ? `Bidhaa "${prod.name}" imeisha stoo!` : `Item "${prod.name}" is out of stock!`,
        'warning'
      );
      setScannerFeedback({
        type: 'warning',
        message: `Out of Stock: ${prod.name}`,
        productName: prod.name
      });
      return;
    }

    setCart(prev => {
      const existing = prev.find(item => item.productId === productId);
      if (existing) {
        if (existing.quantity >= prod.quantity) {
          playWarningBeep();
          addToast(
            language === 'sw'
              ? `Idadi haiwezi kuzidi stoo iliyopo (${prod.quantity} ${prod.unit || 'pcs'})`
              : `Cannot exceed current available stock (${prod.quantity} ${prod.unit || 'pcs'})`,
            'warning'
          );
          setScannerFeedback({
            type: 'warning',
            message: `Max Stock Reached (${prod.quantity})`,
            productName: prod.name
          });
          return prev;
        }

        const newQty = Math.min(existing.quantity + qtyToAdd, prod.quantity);
        setScannerFeedback({
          type: 'success',
          message: `Updated: ${prod.name} (Qty: ${newQty})`,
          productName: prod.name
        });

        return prev.map(item =>
          item.productId === productId ? { ...item, quantity: newQty } : item
        );
      }

      setScannerFeedback({
        type: 'success',
        message: `Added: ${prod.name} (Qty: 1)`,
        productName: prod.name
      });

      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          price: prod.sellingPrice,
          originalPrice: prod.sellingPrice,
          quantity: 1,
          maxQty: prod.quantity,
          discountType: 'none',
          discountValue: 0,
          itemDiscount: 0,
          finalPrice: prod.sellingPrice
        }
      ];
    });
  }, [db.products, addToast, language]);

  const updateQuantity = (productId: string, delta: number) => {
    unlockAudioOnUserGesture();
    setCart(prev => {
      return prev
        .map(item => {
          if (item.productId === productId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            if (newQty > item.maxQty) {
              playWarningBeep();
              addToast(
                language === 'sw'
                  ? `Imefikia kikomo cha stoo (${item.maxQty})`
                  : `Cannot exceed current stock (${item.maxQty})`,
                'warning'
              );
              return item;
            }
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter(Boolean) as typeof prev;
    });
  };

  const removeItem = (productId: string) => {
    unlockAudioOnUserGesture();
    setCart(prev => prev.filter(item => item.productId !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscount(0);
    setLoyaltyPointsToRedeem(0);
    setCashTenderedInput('');
    setMobileMoneyReference('');
    setConfirmMobileMoneyNow(false);
    setIsSplitPaymentMode(false);
    setScannerFeedback(null);
    setCartIdempotencyKey(createIdempotencyKey());
    setClearCartConfirmOpen(false);
  };

  const handleQuickRegisterCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustForm.name.trim() || !quickCustForm.phone.trim()) {
      addToast(
        language === 'sw' ? 'Jina na Namba ya Simu ni lazima.' : 'Customer Name and Phone are required.',
        'warning'
      );
      return;
    }
    const created = saveCustomer({
      name: quickCustForm.name.trim(),
      phone: quickCustForm.phone.trim(),
      email: quickCustForm.email.trim() || undefined,
      tinNumber: quickCustForm.tinNumber.trim() || undefined,
      status: 'Active'
    });
    setSelectedCustomerId(created.id);
    setLoyaltyPointsToRedeem(0);
    setQuickCustForm({ name: '', phone: '', email: '', tinNumber: '' });
    setIsQuickCustomerModalOpen(false);
  };

  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState<number>(0);

  // Calculations
  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + ((item.originalPrice ?? item.price) * item.quantity), 0);
  }, [cart]);

  const totalItemDiscounts = useMemo(() => {
    return cart.reduce((sum, item) => sum + ((item.itemDiscount || 0) * item.quantity), 0);
  }, [cart]);

  const subtotalAfterItemDiscounts = Math.max(0, subtotal - totalItemDiscounts);
  const validDiscount = Math.min(discount, subtotalAfterItemDiscounts);

  const selectedCustomer = useMemo(() => {
    return db.customers.find(c => c.id === selectedCustomerId) || null;
  }, [db.customers, selectedCustomerId]);

  const maxLoyaltyPoints = selectedCustomer?.loyaltyPoints || 0;
  const validPointsRedeemed = Math.min(Math.max(0, loyaltyPointsToRedeem), maxLoyaltyPoints);
  const loyaltyDiscountAmount = validPointsRedeemed * 50; // 1 pt = 50 TZS
  const validLoyaltyDiscount = Math.min(loyaltyDiscountAmount, Math.max(0, subtotalAfterItemDiscounts - validDiscount));
  const actualPointsRedeemed = Math.round(validLoyaltyDiscount / 50);

  const afterDiscount = Math.max(0, subtotalAfterItemDiscounts - validDiscount - validLoyaltyDiscount);
  const isVatActive = db.settings.vatEnabled !== false;
  const taxRate = isVatActive ? (db.settings.taxRate || 18) : 0;
  const tax = isVatActive ? Math.round(afterDiscount * (taxRate / 100)) : 0;
  const grandTotal = afterDiscount + tax;

  const projectedPointsEarned = selectedCustomerId ? Math.floor(grandTotal / 1000) : 0;

  // Cost of Goods Sold (COGS) & Real-time Transaction Profit Calculation
  const totalCogs = useMemo(() => {
    return cart.reduce((sum, item) => {
      const product = db.products.find(p => p.id === item.productId);
      const unitCost = product?.purchasePrice ?? 0;
      return sum + (unitCost * item.quantity);
    }, 0);
  }, [cart, db.products]);

  // Pre-tax net transaction revenue after all line-item and bill-level discounts
  const netTransactionRevenue = afterDiscount;
  // Real-time net transaction profit (Net Revenue − Cost of Goods Sold)
  const netTransactionProfit = cart.length > 0 ? (netTransactionRevenue - totalCogs) : 0;
  // Real-time profit margin percentage
  const profitMarginPercent = netTransactionRevenue > 0
    ? Math.round((netTransactionProfit / netTransactionRevenue) * 1000) / 10
    : 0;

  // Tender & Change calculation
  const cashTenderedAmount = useMemo(() => {
    if (!cashTenderedInput.trim()) return grandTotal;
    const parsed = parseFloat(cashTenderedInput.replace(/,/g, ''));
    return isNaN(parsed) ? grandTotal : parsed;
  }, [cashTenderedInput, grandTotal]);

  const cashChangeAmount = useMemo(() => {
    return Math.max(0, cashTenderedAmount - grandTotal);
  }, [cashTenderedAmount, grandTotal]);

  const isCashInsufficient = useMemo(() => {
    return !isSplitPaymentMode && activePaymentMethod === 'Cash' && cart.length > 0 && cashTenderedAmount < grandTotal;
  }, [isSplitPaymentMode, activePaymentMethod, cart.length, cashTenderedAmount, grandTotal]);

  const splitSum = useMemo(() => {
    return splitPayments.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  }, [splitPayments]);

  const splitRemaining = useMemo(() => {
    return Math.round((grandTotal - splitSum) * 100) / 100;
  }, [grandTotal, splitSum]);

  const toggleSplitMode = () => {
    setIsSplitPaymentMode(prev => {
      const next = !prev;
      if (next) {
        const half = Math.floor(grandTotal / 2);
        const rem = Math.max(0, grandTotal - half);
        setSplitPayments([
          { id: 'sp-1', method: 'Cash', amount: half > 0 ? String(half) : '', reference: '' },
          { id: 'sp-2', method: 'M-Pesa', amount: rem > 0 ? String(rem) : '', reference: '' }
        ]);
      }
      return next;
    });
  };

  // Handle scanned barcode / QR code with automatic product identification
  const handleBarcodeScanned = useCallback((scannedCode: string) => {
    const raw = scannedCode.trim();
    if (!raw) return;

    unlockAudioOnUserGesture();

    // 1. Clean code via structured QR parser
    const cleanLookup = parseScannedBarcode(raw).toLowerCase();
    const rawLower = raw.toLowerCase();

    // 2. Exact or attribute lookup across product catalog
    const match = db.products.find(
      p =>
        p.code.toLowerCase() === cleanLookup ||
        p.sku.toLowerCase() === cleanLookup ||
        (p.barcode && p.barcode.toLowerCase() === cleanLookup) ||
        p.id.toLowerCase() === cleanLookup ||
        p.code.toLowerCase() === rawLower ||
        p.sku.toLowerCase() === rawLower ||
        (p.barcode && p.barcode.toLowerCase() === rawLower) ||
        p.name.toLowerCase() === cleanLookup ||
        p.name.toLowerCase() === rawLower
    );

    if (match) {
      addToCart(match.id, 1);
      playScanBeep();
      addToast(
        language === 'sw'
          ? `Msimbo: ${match.name} (Imeongezwa kwenye kikapu)`
          : `Scanner match: ${match.name} (Added to cart)`,
        'success'
      );
      setSearch('');
      if (searchInputRef.current) {
        searchInputRef.current.value = '';
      }
    } else {
      setSearch(raw);
      if (searchInputRef.current) {
        searchInputRef.current.value = raw;
        searchInputRef.current.focus();
      }
      playWarningBeep();
      setScannerFeedback({
        type: 'error',
        message: `Product Not Found for: "${raw}"`,
        code: raw
      });
      addToast(
        language === 'sw'
          ? `Hakuna bidhaa inayolingana na msimbo: "${raw}"`
          : `Product not found for barcode: "${raw}"`,
        'warning'
      );
    }
  }, [db.products, addToCart, addToast, language]);

  // Hardware USB/Bluetooth Barcode Scanner listener
  const { isScanningActive, lastScannedBarcode } = useBarcodeScanner({
    onScan: handleBarcodeScanned,
    targetInputRef: searchInputRef,
    enabled: true,
    playSound: false // Sound handled in handleBarcodeScanned
  });

  // Complete POS Sale
  const handleCheckout = useCallback((paymentMethod: string = activePaymentMethod) => {
    if (isProcessingSale) return; // Prevent duplicate clicks/submissions

    if (cart.length === 0) {
      playWarningBeep();
      addToast(
        language === 'sw' ? 'Kikapu kiko tupu. Ongeza bidhaa kuendelea.' : 'Cart is empty. Add products to proceed.',
        'error'
      );
      return;
    }

    // Validate Split Payment vs Single Payment
    let parsedSplits: OrderPaymentSplit[] | undefined;
    if (isSplitPaymentMode) {
      parsedSplits = splitPayments
        .map(sp => ({
          method: sp.method,
          amount: Math.round((parseFloat(sp.amount) || 0) * 100) / 100,
          provider: isMobileMoneyMethod(sp.method) ? sp.method : undefined,
          reference: sp.reference.trim() || undefined,
          verificationStatus: (
            isMobileMoneyMethod(sp.method)
              ? confirmMobileMoneyNow
                ? 'Confirmed'
                : 'Pending Verification'
              : sp.method.toLowerCase() === 'credit'
              ? 'Pending Verification'
              : 'Confirmed'
          ) as OrderPaymentSplit['verificationStatus']
        }))
        .filter(sp => sp.amount > 0);

      if (parsedSplits.length === 0) {
        playWarningBeep();
        addToast('Enter payment amounts for at least one split method.', 'error');
        return;
      }

      const sumSplits = parsedSplits.reduce((s, r) => s + r.amount, 0);
      if (Math.abs(sumSplits - grandTotal) > 0.01) {
        playWarningBeep();
        addToast(
          `Split payments (${formatCurrency(sumSplits)}) must equal order total (${formatCurrency(grandTotal)}).`,
          'error'
        );
        return;
      }

      if (parsedSplits.some(sp => sp.method.toLowerCase() === 'credit') && !selectedCustomerId) {
        playWarningBeep();
        addToast('Please select or register a Customer before completing a Credit sale.', 'warning');
        return;
      }

      if (
        confirmMobileMoneyNow &&
        parsedSplits.some(sp => isMobileMoneyMethod(sp.method) && !sp.reference)
      ) {
        playWarningBeep();
        addToast('Enter Mobile Money transaction reference before confirming received.', 'warning');
        return;
      }
    } else {
      if (paymentMethod === 'Cash' && cashTenderedAmount < grandTotal) {
        playWarningBeep();
        addToast(
          language === 'sw'
            ? `Pesa zilizolipwa (${formatCurrency(cashTenderedAmount)}) hazitoshi jumla (${formatCurrency(grandTotal)})!`
            : `Cash tendered (${formatCurrency(cashTenderedAmount)}) is less than total (${formatCurrency(grandTotal)})!`,
          'error'
        );
        return;
      }

      if (paymentMethod === 'Credit' && !selectedCustomerId) {
        playWarningBeep();
        addToast('Please select or register a Customer before completing a Credit sale.', 'warning');
        return;
      }

      if (isMobileMoneyMethod(paymentMethod) && confirmMobileMoneyNow && !mobileMoneyReference.trim()) {
        playWarningBeep();
        addToast('Enter Mobile Money transaction reference before confirming payment received.', 'warning');
        return;
      }

      if (isMobileMoneyMethod(paymentMethod)) {
        parsedSplits = [
          {
            method: paymentMethod,
            amount: grandTotal,
            provider: paymentMethod,
            reference: mobileMoneyReference.trim() || undefined,
            verificationStatus: confirmMobileMoneyNow ? 'Confirmed' : 'Pending Verification'
          }
        ];
      }
    }

    // Verify discount approval status (Approval Workflow)
    const pendingRequests = (db.discountApprovals || []).filter(r => r.status === 'Pending' || r.status === 'Rejected');
    if (pendingRequests.length > 0) {
      const hasUnapproved = cart.some(item =>
        pendingRequests.some(pr => pr.productId === item.productId && pr.cashierId === currentUser?.id && (pr.status === 'Pending' || pr.status === 'Rejected'))
      );
      if (hasUnapproved) {
        playWarningBeep();
        addToast('Cannot checkout: You have pending or rejected discount approval requests for items in the cart.', 'error');
        return;
      }
    }

    setIsProcessingSale(true);

    try {
      const cashSplitAmount = parsedSplits
        ? parsedSplits.filter(s => s.method.toLowerCase() === 'cash').reduce((s, r) => s + r.amount, 0)
        : 0;
      const finalTendered =
        !isSplitPaymentMode && paymentMethod === 'Cash'
          ? cashTenderedAmount
          : cashSplitAmount > 0
          ? cashSplitAmount
          : grandTotal;
      const finalChange = !isSplitPaymentMode && paymentMethod === 'Cash' ? cashChangeAmount : 0;

      // Commit transaction to database atomically
      const order = checkoutPOS(
        cart.map(c => ({
          productId: c.productId,
          quantity: c.quantity,
          price: c.price,
          originalPrice: c.originalPrice,
          name: c.name,
          discountType: c.discountType,
          discountValue: c.discountValue,
          itemDiscount: c.itemDiscount,
          finalPrice: c.finalPrice
        })),
        selectedCustomerId || null,
        validDiscount,
        isSplitPaymentMode ? 'Split' : paymentMethod,
        actualPointsRedeemed,
        {
          saleSource: 'POS',
          idempotencyKey: cartIdempotencyKey,
          cashTendered: !isSplitPaymentMode && paymentMethod === 'Cash' ? finalTendered : undefined,
          changeDue: !isSplitPaymentMode && paymentMethod === 'Cash' ? finalChange : undefined,
          paymentsBreakdown: parsedSplits,
          transactionReference: mobileMoneyReference.trim() || undefined,
          confirmMobileMoneyNow
        }
      );

      // CRITICAL REQUIREMENT: Trigger cash register confirmation chime ONLY after confirmed save!
      playSuccessChime();

      // Set order confirmation details
      setCompletedOrderInfo({
        order,
        cashTendered: finalTendered,
        cashChange: finalChange
      });

      // Clear cart, reset inputs, rotate idempotency key for next sale
      setCart([]);
      setDiscount(0);
      setLoyaltyPointsToRedeem(0);
      setCashTenderedInput('');
      setMobileMoneyReference('');
      setConfirmMobileMoneyNow(false);
      setIsSplitPaymentMode(false);
      setCartIdempotencyKey(createIdempotencyKey());
      setMobileCartOpen(false);

      // Open dedicated thermal receipt
      setPosThermalOrder(order);
      if (autoPrintThermal) {
        setIsThermalModalOpen(true);
      }

      // Auto-send SMS Receipt if customer has phone and auto-send SMS is enabled
      if (autoSendSms && selectedCustomerId) {
        const cust = db.customers.find(c => c.id === selectedCustomerId);
        if (cust && cust.phone) {
          const smsText = `${db.settings.businessName}: Asante kwa kununua! Risiti #${order.number}, Jumla: ${formatCurrency(order.total)}. Karibu tena!`;
          sendSingleSms(cust.phone, smsText)
            .then(res => {
              if (res.success) {
                addToast(
                  language === 'sw'
                    ? `Risiti ya SMS imetumwa kiotomatiki kwa ${cust.phone}!`
                    : `SMS receipt automatically sent to ${cust.phone}!`,
                  'success'
                );
              } else {
                console.warn('Auto SMS receipt warning:', res.error);
              }
            })
            .catch(err => console.warn('Auto SMS receipt error:', err));
        }
      }
    } catch (err: any) {
      console.error('POS Checkout error:', err);
      playWarningBeep();
      addToast(err?.message || 'Failed to complete sale. Please check inventory stock.', 'error');
    } finally {
      setIsProcessingSale(false);
    }
  }, [
    isProcessingSale,
    cart,
    isSplitPaymentMode,
    splitPayments,
    grandTotal,
    confirmMobileMoneyNow,
    selectedCustomerId,
    cashTenderedAmount,
    mobileMoneyReference,
    db.discountApprovals,
    db.customers,
    db.settings.businessName,
    currentUser?.id,
    activePaymentMethod,
    cashChangeAmount,
    checkoutPOS,
    validDiscount,
    actualPointsRedeemed,
    cartIdempotencyKey,
    autoPrintThermal,
    autoSendSms,
    addToast,
    formatCurrency,
    language
  ]);

  // Smart POS keyboard shortcuts (F2 search focus, F4 scanner modal, F8 checkout, Escape close modal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        setScannerOpen(prev => !prev);
        return;
      }
      if (e.key === 'F8') {
        if (
          cart.length > 0 &&
          !isProcessingSale &&
          !completedOrderInfo &&
          !isQuickCustomerModalOpen &&
          !isDiscountModalOpen &&
          !itemDiscountModalProduct &&
          !clearCartConfirmOpen
        ) {
          e.preventDefault();
          handleCheckout(activePaymentMethod);
        }
        return;
      }
      if (e.key === 'Escape') {
        if (scannerOpen) setScannerOpen(false);
        else if (clearCartConfirmOpen) setClearCartConfirmOpen(false);
        else if (isQuickCustomerModalOpen) setIsQuickCustomerModalOpen(false);
        else if (isDiscountModalOpen) setIsDiscountModalOpen(false);
        else if (itemDiscountModalProduct) setItemDiscountModalProduct(null);
        else if (mobileCartOpen) setMobileCartOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cart.length,
    isProcessingSale,
    completedOrderInfo,
    isQuickCustomerModalOpen,
    isDiscountModalOpen,
    itemDiscountModalProduct,
    clearCartConfirmOpen,
    scannerOpen,
    mobileCartOpen,
    activePaymentMethod,
    handleCheckout
  ]);

  const activeBranchName =
    activeBranchId !== 'all'
      ? db.branches.find(b => b.id === activeBranchId)?.name
      : t('allBranches');

  return (
    <div className="space-y-4">
      {/* Offline Sync Status & Connectivity Alert Banner */}
      {!isOnline ? (
        <div className="bg-amber-50 border border-amber-300/80 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-900 border border-amber-400 flex items-center justify-center flex-shrink-0">
              <WifiOff className="w-4 h-4 text-amber-800" />
            </div>
            <div>
              <div className="font-black text-amber-950 flex items-center gap-1.5">
                <span>Offline POS Mode Active</span>
                <span className="w-2 h-2 rounded-full bg-amber-600 animate-ping" />
              </div>
              <p className="text-[11px] text-amber-800/90 leading-tight">
                All sales and receipts are safely cached in localStorage and will automatically sync to Cloud Firestore once reconnected.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOfflineSyncModalOpen(true)}
              className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              Sync Center ({pendingOfflineCount} cached)
            </button>
            {simulatedOffline && (
              <button
                type="button"
                onClick={toggleSimulatedOffline}
                className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                Go Online
              </button>
            )}
          </div>
        </div>
      ) : pendingOfflineCount > 0 ? (
        <div className="bg-emerald-50 border border-emerald-300/80 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-900 border border-emerald-400 flex items-center justify-center flex-shrink-0">
              <RefreshCw className="w-4 h-4 text-emerald-800" />
            </div>
            <div>
              <div className="font-black text-emerald-950">
                Online with {pendingOfflineCount} Offline Sale{pendingOfflineCount > 1 ? 's' : ''} Ready to Sync
              </div>
              <p className="text-[11px] text-emerald-800/90 leading-tight">
                Stored in device localStorage. Click Sync to push directly to Cloud Firestore.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => syncOfflineNow()}
              disabled={isSyncingOffline}
              className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingOffline ? 'animate-spin' : ''}`} />
              <span>{isSyncingOffline ? 'Syncing...' : 'Sync to Firestore Now'}</span>
            </button>
            <button
              type="button"
              onClick={() => setOfflineSyncModalOpen(true)}
              className="px-2.5 py-1.5 bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Queue Details
            </button>
          </div>
        </div>
      ) : null}

      {/* POS Two-column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Product Catalog & Scanner */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
            {/* Scanner Status & Tool Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-500 pb-1 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 text-emerald-800">
                  <Barcode className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Scanner Ready · F2 Search · F4 Cam · F8 Pay</span>
                </span>
                {isScanningActive && (
                  <span className="flex items-center gap-1 text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded-md font-mono text-[10px]">
                    <Zap className="w-3 h-3 text-emerald-700" />
                    <span>Gun: {lastScannedBarcode}</span>
                  </span>
                )}
              </div>

              {/* Action Buttons: Sound, Popout Scanner, Fullscreen Modal */}
              <div className="flex items-center gap-1.5">
                {/* Staff Sound On/Off Setting */}
                <button
                  type="button"
                  onClick={toggleSoundSetting}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                    soundEnabled
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                  title={soundEnabled ? 'Sound notifications active' : 'Sound notifications muted'}
                >
                  {soundEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Sound ON</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                      <span>Sound OFF</span>
                    </>
                  )}
                </button>

                {/* Thermal Receipt Layouts Selector Button */}
                <button
                  type="button"
                  onClick={() => {
                    const target = db.orders[0] || null;
                    setSelectedLayoutOrder(target);
                    setIsReceiptLayoutModalOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-200 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                  title={language === 'sw' ? 'Sanidi na hakiki muundo wa risiti ya thermal kabla ya kuchapa' : 'Configure and preview thermal receipt layouts before printing'}
                >
                  <Printer className="w-3.5 h-3.5 text-[#005B3A]" />
                  <span className="hidden sm:inline">{language === 'sw' ? 'Muundo wa Risiti' : 'Receipt Layouts'}</span>
                </button>

                {/* Popout Scanner Window */}
                <button
                  type="button"
                  onClick={() => openStandaloneScanner()}
                  className="px-2 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer hidden sm:flex items-center gap-1"
                  title="Open live camera in separate popout window with cross-tab cart sync"
                >
                  <ExternalLink className="w-3 h-3 text-indigo-600" />
                  <span>Popout Scanner</span>
                </button>

                {/* Toggle Inline Camera Scanner */}
                <button
                  type="button"
                  onClick={() => setIsInlineScannerOpen(prev => !prev)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isInlineScannerOpen
                      ? 'bg-[#005B3A] text-white shadow-xs'
                      : 'bg-[#E8F5EF] text-[#005B3A] hover:bg-emerald-100'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isInlineScannerOpen ? 'Hide Camera' : 'Camera Scanner'}</span>
                  {isInlineScannerOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {/* Inline Live Mobile Camera Barcode & QR Scanner Viewport */}
            {isInlineScannerOpen && (
              <div className="animate-fade-in pt-1">
                <MobileCameraScanner
                  inline={true}
                  onScan={handleBarcodeScanned}
                  onClose={() => setIsInlineScannerOpen(false)}
                  title="POS Mobile Barcode & QR Scanner"
                  subtitle="EAN-13, UPC, Code 128, & QR codes auto-detected"
                />
              </div>
            )}

            {/* Scanner Feedback Notification Pill */}
            {scannerFeedback && (
              <div
                className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 animate-fade-in ${
                  scannerFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : scannerFeedback.type === 'warning'
                    ? 'bg-amber-50 text-amber-900 border border-amber-200'
                    : 'bg-rose-50 text-rose-900 border border-rose-200'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  {scannerFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  )}
                  <span className="truncate">{scannerFeedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setScannerFeedback(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Search Input with Camera Modal Trigger */}
            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleBarcodeScanned(search);
                  }
                }}
                placeholder={language === 'sw' ? 'Tafuta bidhaa, SKU au msimbo wa barcode...' : 'Search product name, SKU, or scan barcode...'}
                className="w-full pl-12 pr-32 h-14 sm:h-16 bg-white border-2 border-slate-200 focus:border-[#005B3A] rounded-2xl text-base sm:text-lg focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="h-11 px-3 bg-[#E8F5EF] hover:bg-emerald-100 text-[#005B3A] rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                  title="Open Fullscreen QR / Barcode Scanner Modal"
                >
                  <Camera className="w-4 h-4 text-[#005B3A]" />
                  <span className="hidden sm:inline">Scan QR</span>
                </button>
              </div>
            </div>

            {/* Fast Quick Scan Simulation Chips (For rapid keyboard/scanner testing) */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs text-slate-400 font-extrabold uppercase tracking-wider">
                Quick Scan:
              </span>
              {db.products.slice(0, 5).map(prod => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleBarcodeScanned(prod.code)}
                  className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-[#E8F5EF] hover:text-[#005B3A] border border-slate-200 text-xs font-mono font-bold text-slate-700 transition-colors cursor-pointer min-h-[32px]"
                  title={`Simulate scanner input for ${prod.name}`}
                >
                  ⚡ {prod.code}
                </button>
              ))}
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-thin">
              <button
                onClick={() => setSelectedCategory('all')}
                className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-black whitespace-nowrap transition-colors cursor-pointer min-h-[40px] ${
                  selectedCategory === 'all'
                    ? 'bg-[#005B3A] text-white shadow-md'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                {t('allItems')} ({filteredProducts.length})
              </button>
              {db.categories.map(c => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.id)}
                  className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer min-h-[40px] ${
                    selectedCategory === c.id
                      ? 'bg-[#005B3A] text-white shadow-md'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  {language === 'sw' && c.nameSw ? c.nameSw : c.name}
                </button>
              ))}
            </div>
          </div>

          {/* Product Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            {filteredProducts.length === 0 ? (
              <div className="col-span-full py-16 text-center bg-white rounded-3xl border border-slate-200 p-8">
                <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h4 className="font-extrabold text-slate-800 text-base">
                  {language === 'sw' ? 'Hakuna Bidhaa Iliyopatikana' : 'No Products Found'}
                </h4>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  No registered products matched your query. Use the camera scanner or add new items.
                </p>
              </div>
            ) : (
              filteredProducts.map(p => {
                const inCartItem = cart.find(c => c.productId === p.id);
                const isOutOfStock = p.quantity <= 0;
                return (
                  <div
                    key={p.id}
                    className={`bg-white rounded-2xl border p-3.5 sm:p-4 flex flex-col justify-between transition-all hover:shadow-md ${
                      inCartItem
                        ? 'border-[#005B3A] ring-2 ring-emerald-500/20'
                        : isOutOfStock
                        ? 'border-slate-200 opacity-60 bg-slate-50'
                        : 'border-slate-200/90'
                    }`}
                  >
                    <div>
                      {p.imageUrl && (
                        <div className="w-full h-24 rounded-xl bg-slate-50 border border-slate-200/80 mb-2 overflow-hidden flex items-center justify-center">
                          <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-1.5 mb-1.5">
                        <span className="text-[10px] font-mono font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md">
                          {p.code}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            p.quantity <= 0
                              ? 'bg-rose-100 text-rose-800'
                              : p.quantity <= p.minStock
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {p.quantity} {p.unit}
                        </span>
                      </div>
                      <h4 className="font-black text-slate-900 text-xs sm:text-sm line-clamp-2 leading-snug">
                        {p.name}
                      </h4>
                      {p.barcode && (
                        <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                          #{p.barcode}
                        </span>
                      )}
                    </div>

                    <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="font-black font-mono text-slate-900 text-xs sm:text-base">
                        {formatCurrency(p.sellingPrice)}
                      </div>
                      <button
                        type="button"
                        disabled={isOutOfStock}
                        onClick={() => addToCart(p.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-1 transition-all cursor-pointer min-h-[40px] ${
                          isOutOfStock
                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                            : 'bg-[#005B3A] hover:bg-[#00472D] text-white active:scale-95 shadow-xs'
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                        <span>{language === 'sw' ? 'Weka' : 'Add'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right 5 Columns: Desktop Active POS Register & Checkout */}
        <div className="hidden lg:flex lg:col-span-5 bg-white rounded-3xl border border-slate-200/90 shadow-sm flex-col sticky top-20 overflow-hidden">
          {/* Cart Header with Active Branch Badge */}
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-[#00472D] text-white">
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="w-6 h-6 text-emerald-300" />
              <div>
                <h3 className="font-black text-base sm:text-lg leading-tight">
                  {t('currentSale')}
                </h3>
                <span className="text-xs text-emerald-300 font-mono font-bold">
                  {activeBranchName}
                </span>
              </div>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setClearCartConfirmOpen(true)}
                className="text-xs text-emerald-200 hover:text-white font-extrabold cursor-pointer px-2.5 py-1 rounded-lg hover:bg-white/10"
              >
                {t('clearCart')}
              </button>
            )}
          </div>

          {/* Customer & Discount Controls */}
          <div className="p-4 sm:p-5 border-b border-slate-100 bg-white space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-black uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <User className="w-4 h-4 text-slate-400" /> {t('customerAccount')}
                </label>
                <button
                  type="button"
                  onClick={() => setIsQuickCustomerModalOpen(true)}
                  className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>{language === 'sw' ? 'Mpya' : '+ New Customer'}</span>
                </button>
              </div>
              <select
                value={selectedCustomerId}
                onChange={e => {
                  setSelectedCustomerId(e.target.value);
                  setLoyaltyPointsToRedeem(0);
                }}
                className="w-full px-3.5 h-11 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:border-[#005B3A] focus:bg-white outline-none cursor-pointer"
              >
                <option value="">{t('walkInCustomer')}</option>
                {db.customers
                  .filter(c => c.status === 'Active')
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone} · {c.loyaltyPoints || 0} pts{(c.creditBalance || 0) > 0 ? ` · Bal: ${formatCurrency(c.creditBalance || 0)}` : ''})
                    </option>
                  ))}
              </select>
            </div>

            {/* Customer Loyalty Points Redemption Widget */}
            {selectedCustomer && (
              <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between text-xs font-black text-amber-900">
                  <span className="flex items-center gap-1">
                    <span>⭐ Customer Loyalty Points</span>
                  </span>
                  <span className="font-mono bg-amber-200/70 px-2 py-0.5 rounded-full text-amber-950">
                    {maxLoyaltyPoints} Available
                  </span>
                </div>

                <div className="text-[11px] text-amber-800">
                  Worth up to <span className="font-bold">{formatCurrency(maxLoyaltyPoints * 50)}</span> (1 pt = 50 TZS discount)
                </div>

                {maxLoyaltyPoints > 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min="0"
                      max={maxLoyaltyPoints}
                      value={loyaltyPointsToRedeem || ''}
                      onChange={e => setLoyaltyPointsToRedeem(parseInt(e.target.value) || 0)}
                      placeholder="Pts to redeem"
                      className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setLoyaltyPointsToRedeem(maxLoyaltyPoints)}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Redeem All
                    </button>
                    {loyaltyPointsToRedeem > 0 && (
                      <button
                        type="button"
                        onClick={() => setLoyaltyPointsToRedeem(0)}
                        className="px-2 py-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                  {t('cashDiscount')}
                </label>
                <button
                  type="button"
                  onClick={() => setIsDiscountModalOpen(true)}
                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] font-black text-xs rounded-xl flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Discount</span>
                </button>
              </div>
              <input
                type="number"
                min="0"
                step="500"
                value={discount}
                onChange={e => setDiscount(parseFloat(e.target.value) || 0)}
                placeholder="0"
                className="w-full px-3.5 h-11 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-900 focus:border-[#005B3A] focus:bg-white outline-none"
              />
            </div>
          </div>

          {/* Cart Items List */}
          <div className="p-4 sm:p-5 flex-1 overflow-y-auto max-h-[260px] space-y-3 scrollbar-thin">
            {cart.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                <ShoppingBag className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
                <div className="font-extrabold text-slate-700 text-sm">{t('cartEmpty')}</div>
                <div className="text-xs text-slate-400 mt-0.5">{t('cartEmptySub')}</div>
              </div>
            ) : (
              cart.map(item => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100 gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-black text-slate-900 text-sm truncate">{item.name}</div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5 font-bold flex flex-wrap items-center gap-2">
                      <span>
                        {formatCurrency(item.price)} × {item.quantity} ={' '}
                        <span className="font-black text-[#005B3A]">{formatCurrency(item.price * item.quantity)}</span>
                      </span>
                      {item.itemDiscount && item.itemDiscount > 0 ? (
                        <span className="text-[10px] bg-red-50 text-red-700 px-1.5 py-0.5 rounded font-bold">
                          Disc: -{formatCurrency(item.itemDiscount * item.quantity)}
                        </span>
                      ) : null}
                      {(() => {
                        const latestReq = (db.discountApprovals || []).find(r => r.productId === item.productId && r.cashierId === currentUser?.id);
                        if (!latestReq) return null;
                        if (latestReq.status === 'Pending') {
                          return <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold">⏳ Pending Approval</span>;
                        }
                        if (latestReq.status === 'Rejected') {
                          return <span className="text-[10px] bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded font-bold">❌ Rejected</span>;
                        }
                        if (latestReq.status === 'Approved') {
                          return <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold">✅ Approved</span>;
                        }
                        return null;
                      })()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setItemDiscountModalProduct({
                          productId: item.productId,
                          name: item.name,
                          originalPrice: item.originalPrice ?? item.price
                        });
                        setItemDiscType(item.discountType === 'fixed' ? 'fixed' : 'percent');
                        setItemDiscInput(item.discountValue ? String(item.discountValue) : '');
                      }}
                      className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                      title="Apply Item Discount"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>{item.itemDiscount && item.itemDiscount > 0 ? `${item.discountValue}${item.discountType === 'percent' ? '%' : ' TZS'}` : 'Disc'}</span>
                    </button>
                    <button
                      onClick={() => updateQuantity(item.productId, -1)}
                      className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center font-black text-slate-800 cursor-pointer min-h-[36px] min-w-[36px]"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-7 text-center font-mono font-black text-slate-900 text-sm">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.productId, 1)}
                      className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center font-black text-slate-800 cursor-pointer min-h-[36px] min-w-[36px]"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => removeItem(item.productId)}
                      className="p-2 text-slate-400 hover:text-red-500 transition-colors ml-1 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      title="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals, Tender & Payment Calculation */}
          <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/70 space-y-3 text-xs sm:text-sm">
            <div className="flex justify-between text-slate-600 font-semibold">
              <span>{t('subtotal')}:</span>
              <span className="font-bold font-mono">{formatCurrency(subtotal)}</span>
            </div>

            {totalItemDiscounts > 0 && (
              <div className="flex justify-between text-red-600 font-semibold">
                <span>Item Discounts:</span>
                <span className="font-bold font-mono">-{formatCurrency(totalItemDiscounts)}</span>
              </div>
            )}

            {validDiscount > 0 && (
              <div className="flex justify-between text-red-600 font-semibold">
                <span>{t('discountApplied')}:</span>
                <span className="font-bold font-mono">-{formatCurrency(validDiscount)}</span>
              </div>
            )}

            {validLoyaltyDiscount > 0 && (
              <div className="flex justify-between text-amber-700 font-semibold">
                <span>⭐ Loyalty Discount ({actualPointsRedeemed} pts):</span>
                <span className="font-bold font-mono">-{formatCurrency(validLoyaltyDiscount)}</span>
              </div>
            )}

            {selectedCustomerId && (
              <div className="flex justify-between text-emerald-800 text-[11px] font-semibold bg-emerald-50 px-2 py-1 rounded-lg">
                <span>⭐ Points to earn this sale:</span>
                <span className="font-bold font-mono">+{projectedPointsEarned} pts</span>
              </div>
            )}

            {db.settings.vatEnabled !== false && (
              <div className="flex justify-between text-slate-600 font-semibold">
                <span>{t('tax')} ({db.settings.taxRate || 18}%):</span>
                <span className="font-bold font-mono">{formatCurrency(tax)}</span>
              </div>
            )}

            {/* Real-time Profit & Margin Indicator */}
            {cart.length > 0 && (
              <div
                data-testid="pos-realtime-profit-indicator"
                className={`p-3 rounded-2xl border transition-all ${
                  netTransactionProfit >= 0
                    ? 'bg-emerald-50/80 border-emerald-200 shadow-xs'
                    : 'bg-rose-50 border-rose-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {netTransactionProfit >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-700 shrink-0" />
                    )}
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                      {language === 'sw' ? 'Faida Halisi (Live)' : 'Real-time Profit'}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                      netTransactionProfit >= 0
                        ? 'bg-emerald-200/80 text-emerald-900'
                        : 'bg-rose-200 text-rose-900'
                    }`}
                  >
                    {profitMarginPercent >= 0 ? `+${profitMarginPercent}%` : `${profitMarginPercent}%`} Margin
                  </span>
                </div>

                <div className="flex items-baseline justify-between mt-1.5">
                  <div className="text-lg sm:text-xl font-black font-mono tracking-tight leading-none">
                    <span className={netTransactionProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'}>
                      {formatCurrency(netTransactionProfit)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-medium">
                    COGS: <span className="font-mono font-bold text-slate-700">{formatCurrency(totalCogs)}</span>
                  </div>
                </div>

                {netTransactionProfit < 0 && (
                  <p className="text-[10px] text-rose-700 font-bold mt-1.5 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>Warning: Sale price is below inventory cost!</span>
                  </p>
                )}
              </div>
            )}

            {/* Prominent Payment Amount Card */}
            <div className="p-3.5 rounded-2xl bg-[#E8F5EF] border-2 border-emerald-300 text-center">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-800">
                {t('grandTotal')}
              </span>
              <div className="text-2xl sm:text-3xl font-black text-[#005B3A] font-mono mt-0.5">
                {formatCurrency(grandTotal)}
              </div>
            </div>

            {/* Payment Method Selector + Split Toggle */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {isSplitPaymentMode ? 'Split Payment Mode:' : 'Select Payment Method:'}
                </span>
                <button
                  type="button"
                  onClick={toggleSplitMode}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                    isSplitPaymentMode
                      ? 'bg-[#005B3A] text-white border-[#005B3A]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Split className="w-3 h-3" />
                  <span>{isSplitPaymentMode ? 'Single Payment' : 'Split Payment'}</span>
                </button>
              </div>

              {!isSplitPaymentMode ? (
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'Cash', label: '💵 Cash' },
                    { id: 'M-Pesa', label: '📱 M-Pesa' },
                    { id: 'Mixx by Yas', label: '📱 Mixx/Tigo' },
                    { id: 'Airtel Money', label: '📱 Airtel' },
                    { id: 'Halopesa', label: '📱 Halo' },
                    { id: 'Bank', label: '🏦 CRDB' },
                    { id: 'Card', label: '💳 Card' },
                    { id: 'Credit', label: '📋 Credit' }
                  ].map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActivePaymentMethod(m.id)}
                      className={`p-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex flex-col items-center justify-center gap-1 border ${
                        activePaymentMethod === m.id
                          ? 'bg-[#005B3A] text-white border-[#005B3A] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate max-w-full">{m.label}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-3 bg-white rounded-2xl border border-slate-200 space-y-2.5">
                  {splitPayments.map((sp, idx) => (
                    <div key={sp.id} className="grid grid-cols-12 gap-1.5 items-center">
                      <select
                        value={sp.method}
                        onChange={e =>
                          setSplitPayments(prev =>
                            prev.map(row => (row.id === sp.id ? { ...row, method: e.target.value } : row))
                          )
                        }
                        className="col-span-4 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                      >
                        <option value="Cash">Cash</option>
                        <option value="M-Pesa">M-Pesa</option>
                        <option value="Mixx by Yas">Mixx by Yas</option>
                        <option value="Airtel Money">Airtel Money</option>
                        <option value="Halopesa">Halopesa</option>
                        <option value="Card">Card</option>
                        <option value="Bank">Bank</option>
                        <option value="Credit">Credit</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        value={sp.amount}
                        onChange={e =>
                          setSplitPayments(prev =>
                            prev.map(row => (row.id === sp.id ? { ...row, amount: e.target.value } : row))
                          )
                        }
                        placeholder="Amount"
                        className="col-span-4 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold tabular-nums"
                      />
                      <input
                        type="text"
                        value={sp.reference}
                        onChange={e =>
                          setSplitPayments(prev =>
                            prev.map(row => (row.id === sp.id ? { ...row, reference: e.target.value } : row))
                          )
                        }
                        placeholder={isMobileMoneyMethod(sp.method) ? 'Txn Ref' : 'Ref (opt)'}
                        className="col-span-3 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-mono"
                      />
                      {splitPayments.length > 2 ? (
                        <button
                          type="button"
                          onClick={() => setSplitPayments(prev => prev.filter(r => r.id !== sp.id))}
                          className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                          aria-label={`Remove split row ${idx + 1}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="col-span-1" />
                      )}
                    </div>
                  ))}

                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSplitPayments(prev => [
                          ...prev,
                          {
                            id: 'sp-' + Date.now(),
                            method: 'Cash',
                            amount: splitRemaining > 0 ? String(splitRemaining) : '',
                            reference: ''
                          }
                        ])
                      }
                      className="font-bold text-[#005B3A] hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> Add Method
                    </button>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        Math.abs(splitRemaining) <= 0.01 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {Math.abs(splitRemaining) <= 0.01
                        ? 'Balanced'
                        : splitRemaining > 0
                        ? `Remaining: ${formatCurrency(splitRemaining)}`
                        : `Over by: ${formatCurrency(Math.abs(splitRemaining))}`}
                    </span>
                  </div>

                  {splitPayments.some(sp => isMobileMoneyMethod(sp.method)) && (
                    <label className="flex items-center gap-2 pt-1 text-[11px] font-bold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={confirmMobileMoneyNow}
                        onChange={e => setConfirmMobileMoneyNow(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#005B3A]"
                      />
                      <span>Confirm Mobile Money payment received now</span>
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Mobile Money Verification Details (when single Mobile Money method selected) */}
            {!isSplitPaymentMode && isMobileMoneyMethod(activePaymentMethod) && cart.length > 0 && (
              <div className="p-3 bg-white rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#005B3A]" />
                    <span>{activePaymentMethod} Verification</span>
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {confirmMobileMoneyNow ? 'Confirmed' : 'Pending Verification'}
                  </span>
                </div>
                <input
                  type="text"
                  value={mobileMoneyReference}
                  onChange={e => setMobileMoneyReference(e.target.value)}
                  placeholder="Transaction Ref / SMS Code (e.g. QK78ABC12)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-900 focus:bg-white focus:border-[#005B3A] outline-none"
                />
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmMobileMoneyNow}
                    onChange={e => setConfirmMobileMoneyNow(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#005B3A]"
                  />
                  <span>Payment confirmation SMS received (mark Paid now)</span>
                </label>
              </div>
            )}

            {/* Cash Tender & Change Calculator (Active when Cash is selected) */}
            {!isSplitPaymentMode && activePaymentMethod === 'Cash' && cart.length > 0 && (
              <div className="p-3 bg-white rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1">
                    <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Cash Tendered (Pesa ya Mteja):</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCashTenderedInput(grandTotal.toString())}
                    className="text-[10px] text-emerald-700 hover:underline cursor-pointer"
                  >
                    Exact Amount
                  </button>
                </div>

                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={cashTenderedInput}
                    onChange={e => setCashTenderedInput(e.target.value)}
                    placeholder={grandTotal.toString()}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base font-mono font-black text-slate-900 focus:bg-white focus:border-[#005B3A] outline-none tabular-nums"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    TZS
                  </span>
                </div>

                {/* Quick Tender Preset Chips */}
                <div className="flex flex-wrap gap-1">
                  {[10000, 20000, 50000, 100000].map(amt => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashTenderedInput(amt.toString())}
                      className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-colors tabular-nums"
                    >
                      +{formatCurrency(amt)}
                    </button>
                  ))}
                </div>

                {/* Change or Shortfall Display */}
                {isCashInsufficient ? (
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center justify-between tabular-nums">
                    <span>Insufficient Payment:</span>
                    <span className="font-mono text-rose-700 font-black">
                      Shortfall: {formatCurrency(grandTotal - cashTenderedAmount)}
                    </span>
                  </div>
                ) : (
                  <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-bold flex items-center justify-between tabular-nums">
                    <span>Change to Return (Chenji):</span>
                    <span className="font-mono text-[#005B3A] text-sm font-black">
                      {formatCurrency(cashChangeAmount)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Complete Sale Button */}
            <div className="pt-2">
              <button
                type="button"
                disabled={cart.length === 0 || isProcessingSale || isCashInsufficient}
                onClick={() => handleCheckout(activePaymentMethod)}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#005B3A] hover:bg-[#00472D] active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-md shadow-emerald-950/20 transition-all cursor-pointer min-h-[52px]"
              >
                {isProcessingSale ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>Processing Sale & Receipt...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Complete Sale ({formatCurrency(grandTotal)})</span>
                  </>
                )}
              </button>

              <div className="flex flex-col gap-1.5 pt-2 px-1 text-[11px] text-slate-400">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-600 hover:text-slate-900 select-none">
                    <input
                      type="checkbox"
                      checked={autoPrintThermal}
                      onChange={e => {
                        const val = e.target.checked;
                        setAutoPrintThermal(val);
                        localStorage.setItem('pos_auto_print_thermal', val ? 'true' : 'false');
                      }}
                      className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer accent-[#005B3A]"
                    />
                    <span className="text-[10px] font-bold flex items-center gap-1 text-[#005B3A]">
                      <Printer className="w-3 h-3 text-[#005B3A]" />
                      Auto-Print 80mm
                    </span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-600 hover:text-slate-900 select-none">
                    <input
                      type="checkbox"
                      checked={autoSendSms}
                      onChange={e => {
                        const val = e.target.checked;
                        setAutoSendSms(val);
                        localStorage.setItem('pos_auto_send_sms', val ? 'true' : 'false');
                      }}
                      className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer accent-[#005B3A]"
                    />
                    <span className="text-[10px] font-bold flex items-center gap-1 text-[#005B3A]">
                      <MessageSquare className="w-3 h-3 text-[#005B3A]" />
                      Auto-Send SMS Receipt
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <span className="font-mono text-[10px]">
                    {isOnline ? '🟢 Cloud Connected' : '🟡 Local Storage Offline'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Cart Floating Bottom Bar */}
      <div className="lg:hidden fixed bottom-16 inset-x-0 p-3 bg-white/95 backdrop-blur-md border-t border-slate-200 z-30 shadow-xl flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="flex items-center gap-2.5 text-left flex-1"
        >
          <div className="relative">
            <div className="w-12 h-12 rounded-2xl bg-[#005B3A] text-white flex items-center justify-center shadow-md">
              <ShoppingBag className="w-6 h-6" />
            </div>
            {cart.length > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white font-bold text-xs flex items-center justify-center">
                {cart.reduce((s, i) => s + i.quantity, 0)}
              </span>
            )}
          </div>
          <div>
            <span className="text-[10px] font-black uppercase text-slate-400 block">
              Cart Total
            </span>
            <span className="text-base font-black text-slate-900 font-mono">
              {formatCurrency(grandTotal)}
            </span>
          </div>
        </button>

        <button
          type="button"
          disabled={cart.length === 0}
          onClick={() => setMobileCartOpen(true)}
          className="px-5 py-3 rounded-2xl bg-[#005B3A] text-white font-black text-sm disabled:opacity-40 flex items-center gap-2 shadow-md cursor-pointer"
        >
          <span>Pay Now</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile Cart Drawer Modal */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end animate-fade-in">
          <div className="w-full bg-white rounded-t-3xl max-h-[90vh] flex flex-col overflow-hidden animate-slide-up">
            <div className="p-4 bg-[#00472D] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-emerald-300" />
                <h3 className="font-black text-base">Cart & Mobile Checkout</h3>
              </div>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              {cart.map(item => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200 gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-black text-slate-900 text-sm truncate">{item.name}</div>
                    <div className="text-xs text-slate-500 font-mono font-bold flex flex-wrap items-center gap-1.5">
                      <span>
                        {formatCurrency(item.price)} × {item.quantity} ={' '}
                        <span className="text-[#005B3A] font-black">{formatCurrency(item.price * item.quantity)}</span>
                      </span>
                      {item.itemDiscount && item.itemDiscount > 0 ? (
                        <span className="text-[10px] bg-red-50 text-red-700 px-1 py-0.5 rounded font-bold">
                          Disc: -{formatCurrency(item.itemDiscount * item.quantity)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setItemDiscountModalProduct({
                          productId: item.productId,
                          name: item.name,
                          originalPrice: item.originalPrice ?? item.price
                        });
                        setItemDiscType(item.discountType === 'fixed' ? 'fixed' : 'percent');
                        setItemDiscInput(item.discountValue ? String(item.discountValue) : '');
                      }}
                      className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1"
                      title="Apply Discount"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>{item.itemDiscount && item.itemDiscount > 0 ? `${item.discountValue}%` : 'Disc'}</span>
                    </button>
                    <button
                      onClick={() => updateQuantity(item.productId, -1)}
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center font-bold"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center font-bold text-sm">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.productId, 1)}
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => removeItem(item.productId)}
                      className="p-1.5 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Real-time Profit & Margin Indicator (Mobile Drawer) */}
              {cart.length > 0 && (
                <div
                  data-testid="pos-realtime-profit-indicator-mobile"
                  className={`p-3 rounded-2xl border ${
                    netTransactionProfit >= 0
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-rose-50 border-rose-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold flex items-center gap-1 text-slate-700">
                      {netTransactionProfit >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5 text-rose-700" />
                      )}
                      {language === 'sw' ? 'Faida Halisi (Live)' : 'Real-time Profit'}:
                    </span>
                    <span
                      className={`font-black px-2 py-0.5 rounded-full text-[10px] ${
                        netTransactionProfit >= 0
                          ? 'bg-emerald-200 text-emerald-900'
                          : 'bg-rose-200 text-rose-900'
                      }`}
                    >
                      {profitMarginPercent >= 0 ? `+${profitMarginPercent}%` : `${profitMarginPercent}%`} Margin
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mt-1 text-xs">
                    <span className={`font-mono font-black text-sm ${netTransactionProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                      {formatCurrency(netTransactionProfit)}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      COGS: <strong className="text-slate-700 font-mono">{formatCurrency(totalCogs)}</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Mobile Drawer Customer Selector + Quick Add */}
              <div className="flex items-center gap-2">
                <select
                  value={selectedCustomerId}
                  onChange={e => {
                    setSelectedCustomerId(e.target.value);
                    setLoyaltyPointsToRedeem(0);
                  }}
                  className="flex-1 px-3 h-10 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                >
                  <option value="">{t('walkInCustomer')}</option>
                  {db.customers
                    .filter(c => c.status === 'Active')
                    .map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsQuickCustomerModalOpen(true)}
                  className="px-3 h-10 bg-emerald-50 text-[#005B3A] rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" /> New
                </button>
              </div>

              {/* Total & Payment Method in Mobile Drawer */}
              <div className="p-4 rounded-2xl bg-[#E8F5EF] border border-emerald-300 text-center space-y-1">
                <span className="text-xs font-black uppercase text-emerald-800">Grand Total</span>
                <div className="text-2xl font-black font-mono text-[#005B3A] tabular-nums">
                  {formatCurrency(grandTotal)}
                </div>
              </div>

              {/* Mobile Payment Method Picker */}
              <div className="grid grid-cols-4 gap-1.5">
                {['Cash', 'M-Pesa', 'Mixx by Yas', 'Airtel Money', 'Halopesa', 'Bank', 'Card', 'Credit'].map(method => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => {
                      setIsSplitPaymentMode(false);
                      setActivePaymentMethod(method);
                    }}
                    className={`py-2 px-1 rounded-xl text-[11px] font-bold border cursor-pointer truncate ${
                      !isSplitPaymentMode && activePaymentMethod === method
                        ? 'bg-[#005B3A] text-white border-[#005B3A]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {method === 'Mixx by Yas' ? 'Mixx/Tigo' : method}
                  </button>
                ))}
              </div>

              {/* Mobile Money reference inside Mobile Drawer */}
              {!isSplitPaymentMode && isMobileMoneyMethod(activePaymentMethod) && (
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <input
                    type="text"
                    value={mobileMoneyReference}
                    onChange={e => setMobileMoneyReference(e.target.value)}
                    placeholder="Transaction Ref / SMS Code"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmMobileMoneyNow}
                      onChange={e => setConfirmMobileMoneyNow(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#005B3A]"
                    />
                    <span>Confirm Mobile Money received now</span>
                  </label>
                </div>
              )}

              {/* Cash Tender for Mobile Drawer */}
              {!isSplitPaymentMode && activePaymentMethod === 'Cash' && (
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    Cash Tendered:
                  </label>
                  <input
                    type="number"
                    value={cashTenderedInput}
                    onChange={e => setCashTenderedInput(e.target.value)}
                    placeholder={grandTotal.toString()}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-sm"
                  />
                  <div className="flex justify-between text-xs font-bold pt-1 tabular-nums">
                    <span>Change:</span>
                    <span className="text-[#005B3A] font-mono">
                      {formatCurrency(cashChangeAmount)}
                    </span>
                  </div>
                </div>
              )}

              {/* Complete Sale Button in Drawer */}
              <button
                type="button"
                disabled={isProcessingSale || isCashInsufficient}
                onClick={() => handleCheckout(activePaymentMethod)}
                className="w-full py-3.5 bg-[#005B3A] text-white rounded-2xl font-black text-base flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-40"
              >
                {isProcessingSale ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>Processing Sale...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Confirm Sale ({formatCurrency(grandTotal)})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* OFFICIAL CRDB BANK STYLE TICKET RECEIPT MODAL (Triggers On Sale Complete) */}
      {/* ========================================================================= */}
      <CrdbReceiptModal
        order={completedOrderInfo?.order || selectedCrdbOrder}
        isOpen={Boolean(completedOrderInfo || selectedCrdbOrder)}
        onClose={() => {
          setCompletedOrderInfo(null);
          setSelectedCrdbOrder(null);
        }}
        cashTendered={completedOrderInfo?.cashTendered}
        cashChange={completedOrderInfo?.cashChange}
        isSaleCompletion={Boolean(completedOrderInfo)}
        onStartNewSale={() => {
          setCompletedOrderInfo(null);
          setSelectedCrdbOrder(null);
          setTimeout(() => searchInputRef.current?.focus(), 100);
        }}
      />

      {/* Recent Sales History */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">
              {language === 'sw' ? 'Mauzo ya Hivi Karibuni & Risiti' : 'Recent Sales & Receipts'}
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              {db.orders.length} total orders registered
            </span>
          </div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Order Number</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3 hidden md:table-cell">Date</th>
                <th className="py-2.5 px-3 text-right">Total Paid</th>
                <th className="py-2.5 px-3">Payment Method</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.orders.slice(0, 6).map(o => {
                const cust = db.customers.find(c => c.id === o.customerId);
                return (
                  <tr key={o.id} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                      {o.number}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">
                      {cust?.name || t('walkInCustomer')}
                    </td>
                    <td className="py-2.5 px-3 hidden md:table-cell text-slate-400 text-[11px]">
                      {new Date(o.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900">
                      {formatCurrency(o.total)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded text-[10px]">
                        {o.paymentMethod || 'Cash'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedCrdbOrder(o)}
                          className="inline-flex items-center gap-1 text-xs text-emerald-800 hover:text-emerald-950 font-bold bg-emerald-100/80 hover:bg-emerald-200/90 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                          title={language === 'sw' ? 'Fungua Risiti ya Benki (CRDB Style)' : 'View Bank Style Receipt'}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                          <span>CRDB</span>
                        </button>
                        <button
                          onClick={() => {
                            setSelectedLayoutOrder(o);
                            setIsReceiptLayoutModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs text-[#005B3A] hover:text-[#00472D] font-bold bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                          title={language === 'sw' ? 'Chagua muundo wa risiti ya thermal (Standard / Detailed yenye Logo / 58mm)' : 'Select thermal receipt layout (Standard / Detailed with Logo / 58mm)'}
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Layout</span>
                        </button>
                        <button
                          onClick={() => setSelectedOrderForInvoice(o)}
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                          title="View Tax Invoice"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* POS Barcode & QR Scanner Modal */}
      <QuickScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        mode="pos"
        onProductScanned={(p) => {
          addToCart(p.id, 1);
        }}
        onOrderScanned={(o) => {
          setPosThermalOrder(o);
          setIsThermalModalOpen(true);
          setScannerOpen(false);
        }}
      />

      {/* Dedicated 80mm Thermal Receipt View */}
      <ThermalReceiptModal
        order={posThermalOrder}
        isOpen={isThermalModalOpen}
        onClose={() => {
          setIsThermalModalOpen(false);
          setPosThermalOrder(null);
        }}
        autoPrint={autoPrintThermal}
        onOpenLayoutSelector={() => {
          setSelectedLayoutOrder(posThermalOrder);
          setIsThermalModalOpen(false);
          setIsReceiptLayoutModalOpen(true);
        }}
      />

      {/* New Thermal Receipt Layout Selection & Customization Modal */}
      <ThermalReceiptLayoutModal
        order={selectedLayoutOrder || posThermalOrder || (db.orders[0] ?? null)}
        isOpen={isReceiptLayoutModalOpen}
        onClose={() => {
          setIsReceiptLayoutModalOpen(false);
          setSelectedLayoutOrder(null);
        }}
      />

      {/* Discount Modal */}
      {isDiscountModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setIsDiscountModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 p-6 space-y-5 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#005B3A] flex items-center justify-center font-bold">
                  <Tag className="w-5 h-5" />
                </div>
                <h3 className="font-black text-slate-900 text-lg">Apply Sale Discount</h3>
              </div>
              <button
                onClick={() => setIsDiscountModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  className={`flex-1 py-2.5 text-xs font-black rounded-xl transition-all cursor-pointer ${
                    discountType === 'percent'
                      ? 'bg-white text-[#005B3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Percentage (%)
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('fixed')}
                  className={`flex-1 py-2.5 text-xs font-black rounded-xl transition-all cursor-pointer ${
                    discountType === 'fixed'
                      ? 'bg-white text-[#005B3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fixed Amount (TZS)
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {discountType === 'percent' ? 'Discount Percentage (%)' : 'Fixed Discount Amount (TZS)'}
                </label>
                <input
                  type="number"
                  min="0"
                  max={discountType === 'percent' ? '100' : subtotal.toString()}
                  value={discountInputValue}
                  onChange={e => setDiscountInputValue(e.target.value)}
                  placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 5000'}
                  className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-200 rounded-2xl font-mono font-bold text-lg text-slate-900 focus:border-[#005B3A] focus:bg-white outline-none"
                />
              </div>

              {discountType === 'percent' && (
                <div className="grid grid-cols-4 gap-2">
                  {[5, 10, 15, 20].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setDiscountInputValue(pct.toString())}
                      className="py-2 bg-slate-100 hover:bg-emerald-50 hover:text-[#005B3A] rounded-xl font-black text-xs text-slate-700 transition-colors cursor-pointer"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-1 font-semibold text-slate-600">
                <div className="flex justify-between">
                  <span>Cart Subtotal:</span>
                  <span className="font-mono font-bold">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#005B3A]">
                  <span>Calculated Discount:</span>
                  <span className="font-mono font-bold">
                    {formatCurrency(
                      discountType === 'percent'
                        ? Math.round(subtotal * (parseFloat(discountInputValue) || 0) / 100)
                        : Math.min(subtotal, parseFloat(discountInputValue) || 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDiscount(0);
                    setIsDiscountModalOpen(false);
                    setDiscountInputValue('');
                    addToast('Discount cleared', 'info');
                  }}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-sm transition-colors cursor-pointer"
                >
                  Clear Discount
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const val = parseFloat(discountInputValue) || 0;
                    let calculated = 0;
                    if (discountType === 'percent') {
                      calculated = Math.round(subtotal * (val / 100));
                    } else {
                      calculated = val;
                    }
                    const finalDisc = Math.min(subtotal, Math.max(0, calculated));
                    setDiscount(finalDisc);
                    setIsDiscountModalOpen(false);
                    addToast(`Discount of ${formatCurrency(finalDisc)} applied successfully`, 'success');
                  }}
                  className="flex-1 py-3 bg-[#005B3A] hover:bg-[#00472D] text-white font-black rounded-2xl text-sm shadow-md transition-colors cursor-pointer"
                >
                  Apply Discount
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Item Discount Modal */}
      {itemDiscountModalProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#005B3A] flex items-center justify-center">
                  <Tag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Apply Item Discount</h3>
                  <p className="text-xs text-slate-400 truncate max-w-[240px]">{itemDiscountModalProduct.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setItemDiscountModalProduct(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setItemDiscType('percent')}
                  className={`flex-1 py-2.5 rounded-xl font-black text-xs transition-all cursor-pointer ${
                    itemDiscType === 'percent' ? 'bg-white text-[#005B3A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Percentage (%)
                </button>
                <button
                  type="button"
                  onClick={() => setItemDiscType('fixed')}
                  className={`flex-1 py-2.5 rounded-xl font-black text-xs transition-all cursor-pointer ${
                    itemDiscType === 'fixed' ? 'bg-white text-[#005B3A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Fixed Amount (TZS)
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {itemDiscType === 'percent' ? 'Discount Percentage (%)' : 'Fixed Discount Amount (TZS)'}
                </label>
                <input
                  type="number"
                  min="0"
                  max={itemDiscType === 'percent' ? '100' : itemDiscountModalProduct.originalPrice.toString()}
                  value={itemDiscInput}
                  onChange={e => setItemDiscInput(e.target.value)}
                  placeholder={itemDiscType === 'percent' ? 'e.g. 10' : 'e.g. 2000'}
                  className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-200 rounded-2xl font-mono font-bold text-lg text-slate-900 focus:border-[#005B3A] focus:bg-white outline-none"
                />
              </div>

              {itemDiscType === 'percent' && (
                <div className="grid grid-cols-4 gap-2">
                  {[5, 10, 15, 20].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setItemDiscInput(pct.toString())}
                      className="py-2 bg-slate-100 hover:bg-emerald-50 hover:text-[#005B3A] rounded-xl font-black text-xs text-slate-700 transition-colors cursor-pointer"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-1 font-semibold text-slate-600">
                <div className="flex justify-between">
                  <span>Original Unit Price:</span>
                  <span className="font-mono font-bold">{formatCurrency(itemDiscountModalProduct.originalPrice)}</span>
                </div>
                <div className="flex justify-between text-[#005B3A]">
                  <span>Discount Value:</span>
                  <span className="font-mono font-bold">
                    -{formatCurrency(
                      itemDiscType === 'percent'
                        ? Math.round(itemDiscountModalProduct.originalPrice * (parseFloat(itemDiscInput) || 0) / 100)
                        : Math.min(itemDiscountModalProduct.originalPrice, parseFloat(itemDiscInput) || 0)
                    )}
                  </span>
                </div>
                <div className="flex justify-between font-black text-slate-900 pt-1 border-t border-slate-200">
                  <span>Final Unit Price:</span>
                  <span className="font-mono">
                    {formatCurrency(
                      Math.max(
                        0,
                        itemDiscountModalProduct.originalPrice -
                          (itemDiscType === 'percent'
                            ? Math.round(itemDiscountModalProduct.originalPrice * (parseFloat(itemDiscInput) || 0) / 100)
                            : Math.min(itemDiscountModalProduct.originalPrice, parseFloat(itemDiscInput) || 0))
                      )
                    )}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCart(prev => prev.map(item => {
                      if (item.productId === itemDiscountModalProduct.productId) {
                        return {
                          ...item,
                          price: item.originalPrice ?? item.price,
                          discountType: 'none',
                          discountValue: 0,
                          itemDiscount: 0,
                          finalPrice: item.originalPrice ?? item.price
                        };
                      }
                      return item;
                    }));
                    setItemDiscountModalProduct(null);
                    addToast('Item discount cleared', 'info');
                  }}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-sm transition-colors cursor-pointer"
                >
                  Clear Discount
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const val = parseFloat(itemDiscInput) || 0;
                    if (val < 0) {
                      addToast('Discount cannot be negative', 'error');
                      return;
                    }
                    const orig = itemDiscountModalProduct.originalPrice;
                    let comp = 0;
                    if (itemDiscType === 'percent') {
                      if (val > 100) {
                        addToast('Percentage discount cannot exceed 100%', 'error');
                        return;
                      }
                      comp = Math.round(orig * (val / 100));
                    } else {
                      if (val > orig) {
                        addToast('Discount cannot exceed unit price', 'error');
                        return;
                      }
                      comp = val;
                    }
                    const finalUnit = Math.max(0, orig - comp);

                    const maxAllowedPct = db.settings.maxCashierDiscountPercent ?? 10;
                    const isManagerOrAdmin = currentUser?.role === 'Super Administrator' || currentUser?.role === 'Branch Manager';
                    const effectivePct = itemDiscType === 'percent' ? val : Math.round((val / orig) * 100);

                    if (!isManagerOrAdmin && effectivePct > maxAllowedPct) {
                      requestDiscountApproval({
                        branchId: activeBranchId !== 'all' ? activeBranchId : (db.branches[0]?.id || 'br-kariakoo'),
                        cashierId: currentUser?.id || 'usr-guest',
                        cashierName: currentUser?.name || 'Cashier',
                        productId: itemDiscountModalProduct.productId,
                        productName: itemDiscountModalProduct.name,
                        originalPrice: orig,
                        quantity: cart.find(i => i.productId === itemDiscountModalProduct.productId)?.quantity || 1,
                        discountType: itemDiscType,
                        discountValue: val,
                        discountAmount: comp,
                        finalPrice: finalUnit
                      });
                      setItemDiscountModalProduct(null);
                      return;
                    }

                    setCart(prev => prev.map(item => {
                      if (item.productId === itemDiscountModalProduct.productId) {
                        return {
                          ...item,
                          price: finalUnit,
                          originalPrice: orig,
                          discountType: itemDiscType,
                          discountValue: val,
                          itemDiscount: comp,
                          finalPrice: finalUnit
                        };
                      }
                      return item;
                    }));
                    setItemDiscountModalProduct(null);
                    addToast(`Discount applied successfully to ${itemDiscountModalProduct.name}`, 'success');
                  }}
                  className="flex-1 py-3 bg-[#005B3A] hover:bg-[#00472D] text-white font-black rounded-2xl text-sm shadow-md transition-colors cursor-pointer"
                >
                  Apply Discount
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Register Customer Modal */}
      {isQuickCustomerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setIsQuickCustomerModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#005B3A] flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <h3 className="font-black text-slate-900 text-base">
                  {language === 'sw' ? 'Sajili Mteja Haraka' : 'Quick Register Customer'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickCustomerModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuickRegisterCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={quickCustForm.name}
                  onChange={e => setQuickCustForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Amina Hassan"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-[#005B3A] focus:bg-white outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Phone Number *</label>
                <input
                  type="text"
                  required
                  value={quickCustForm.phone}
                  onChange={e => setQuickCustForm(prev => ({ ...prev, phone: e.target.value }))}
                  placeholder="+255 7..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-[#005B3A] focus:bg-white outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={quickCustForm.email}
                    onChange={e => setQuickCustForm(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="client@email.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-[#005B3A] focus:bg-white outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">TIN (optional)</label>
                  <input
                    type="text"
                    value={quickCustForm.tinNumber}
                    onChange={e => setQuickCustForm(prev => ({ ...prev, tinNumber: e.target.value }))}
                    placeholder="TRA TIN"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-[#005B3A] focus:bg-white outline-none"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsQuickCustomerModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-[#005B3A] hover:bg-[#00472D] text-white font-black rounded-xl cursor-pointer"
                >
                  Save & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-app Clear Cart Confirmation Modal */}
      {clearCartConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setClearCartConfirmOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-base">
                  {language === 'sw' ? 'Futa Kikapu?' : 'Clear Current Cart?'}
                </h3>
                <p className="text-xs text-slate-500">
                  {cart.length} item{cart.length === 1 ? '' : 's'} will be removed from this sale.
                </p>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setClearCartConfirmOpen(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Keep Items
              </button>
              <button
                type="button"
                onClick={clearCart}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl text-xs cursor-pointer"
              >
                Clear Cart
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Quick Scan Action Button */}
      <div className="fixed bottom-6 right-6 z-40">
        <button
          type="button"
          onClick={() => {
            setSearch('');
            setScannerOpen(true);
            setTimeout(() => searchInputRef.current?.focus(), 100);
            addToast('Quick Scan triggered — ready to scan barcode', 'info');
          }}
          className="flex items-center gap-2 px-5 py-3.5 bg-[#005B3A] hover:bg-[#00472D] text-white font-bold rounded-full shadow-xl transition-all hover:scale-105 active:scale-95 cursor-pointer border-2 border-emerald-400"
          title="Quick Scan Barcode without leaving cart (F4)"
        >
          <Barcode className="w-5 h-5 text-emerald-200" />
          <span className="text-xs sm:text-sm font-black tracking-wide">Quick Scan (F4)</span>
        </button>
      </div>
    </div>
  );
};
