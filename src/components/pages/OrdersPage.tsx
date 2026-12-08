import React, { useState, useMemo, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { Order, OrderStatus, SaleSource } from '../../types/erp';
import { fetchPaginatedOrders } from '../../services/firestorePaginationService';
import { exportToCsv } from '../../utils/export';
import { exportTableToPdf, exportInvoicePdf, PdfSummaryCard } from '../../utils/pdfExport';
import { InvoiceQrModal } from '../common/InvoiceQrModal';
import { QuickScannerModal } from '../common/QuickScannerModal';
import { ThermalReceiptModal } from '../common/ThermalReceiptModal';
import { CrdbReceiptModal } from '../common/CrdbReceiptModal';
import { canUserProcessRefund, isMobileMoneyMethod } from '../../services/posEngine';
import {
  FileText,
  Search,
  Download,
  Eye,
  Edit2,
  Printer,
  X,
  CheckCircle2,
  QrCode,
  Camera,
  Sparkles,
  Plus,
  RotateCcw,
  Smartphone,
  Receipt,
  Trash2,
  ShieldCheck
} from 'lucide-react';

interface ManualSaleLine {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  maxQty: number;
}

export const OrdersPage: React.FC = () => {
  const {
    db,
    checkoutPOS,
    refundOrder,
    verifyMobileMoneyPayment,
    updateOrderStatus,
    formatCurrency,
    formatDate,
    setSelectedOrderForInvoice,
    currentUser,
    activeBranchId,
    language,
    addToast
  } = useErp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'' | SaleSource>('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Modals
  const [statusModalOrder, setStatusModalOrder] = useState<Order | null>(null);
  const [newStatus, setNewStatus] = useState<OrderStatus>('Processing');
  const [newPaymentStatus, setNewPaymentStatus] = useState<'Paid' | 'Pending'>('Paid');
  const [qrModalOrder, setQrModalOrder] = useState<Order | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [crdbModalOrder, setCrdbModalOrder] = useState<Order | null>(null);
  const [thermalOrder, setThermalOrder] = useState<Order | null>(null);

  // Refund modal state
  const [refundModalOrder, setRefundModalOrder] = useState<Order | null>(null);
  const [refundReason, setRefundReason] = useState('');

  // Verify Mobile Money modal state
  const [verifyModalOrder, setVerifyModalOrder] = useState<Order | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<'Confirmed' | 'Reconciled' | 'Failed'>('Confirmed');
  const [verifyRef, setVerifyRef] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');

  // + New Manual Sale modal state
  const [manualSaleOpen, setManualSaleOpen] = useState(false);
  const [manualCustomerId, setManualCustomerId] = useState('');
  const [manualSelectedProductId, setManualSelectedProductId] = useState('');
  const [manualItemQty, setManualItemQty] = useState('1');
  const [manualLines, setManualLines] = useState<ManualSaleLine[]>([]);
  const [manualDiscount, setManualDiscount] = useState('0');
  const [manualPaymentMethod, setManualPaymentMethod] = useState('Cash');
  const [manualTxRef, setManualTxRef] = useState('');
  const [manualConfirmMobileNow, setManualConfirmMobileNow] = useState(false);
  const [manualNotes, setManualNotes] = useState('');

  const canRefund = canUserProcessRefund(currentUser);

  const [dbOrders, setDbOrders] = useState<Order[]>([]);
  const [lastOrderDoc, setLastOrderDoc] = useState<any>(null);

  useEffect(() => {
    let isMounted = true;
    fetchPaginatedOrders(currentUser?.businessId || 'biz-default', 8, null, statusFilter || undefined, activeBranchId !== 'all' ? activeBranchId : undefined)
      .then(res => {
        if (isMounted) {
          setDbOrders(res.items.length > 0 ? res.items : db.orders);
          setLastOrderDoc(res.lastDoc);
        }
      })
      .catch(() => {
        if (isMounted) setDbOrders(db.orders);
      });
    return () => { isMounted = false; };
  }, [currentUser?.businessId, statusFilter, activeBranchId, db.orders]);

  const filteredOrders = useMemo(() => {
    const sourceOrders = dbOrders.length > 0 ? dbOrders : db.orders;
    return sourceOrders.filter(o => {
      const cust = db.customers.find(c => c.id === o.customerId);
      const matchSearch =
        !search ||
        o.number.toLowerCase().includes(search.toLowerCase()) ||
        (cust?.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (o.cashierName || '').toLowerCase().includes(search.toLowerCase());

      const matchStatus = !statusFilter || o.status === statusFilter;
      const effectiveSource: SaleSource = o.saleSource || 'POS';
      const matchSource = !sourceFilter || effectiveSource === sourceFilter;
      return matchSearch && matchStatus && matchSource;
    });
  }, [dbOrders, db.orders, db.customers, search, statusFilter, sourceFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedOrders = filteredOrders.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  const availableProducts = useMemo(() => {
    return db.products.filter(
      p =>
        p.status === 'Active' &&
        p.quantity > 0 &&
        (activeBranchId === 'all' || p.branchId === activeBranchId)
    );
  }, [db.products, activeBranchId]);

  const manualSubtotal = useMemo(() => {
    return manualLines.reduce((s, it) => s + it.price * it.quantity, 0);
  }, [manualLines]);

  const manualDiscountNum = Math.min(manualSubtotal, Math.max(0, parseFloat(manualDiscount) || 0));
  const manualAfterDiscount = Math.max(0, manualSubtotal - manualDiscountNum);
  const manualTax = db.settings.vatEnabled !== false ? Math.round(manualAfterDiscount * ((db.settings.taxRate || 18) / 100)) : 0;
  const manualGrandTotal = manualAfterDiscount + manualTax;

  const handleOpenStatusModal = (o: Order) => {
    setStatusModalOrder(o);
    setNewStatus(o.status);
    setNewPaymentStatus(o.paymentStatus === 'Paid' ? 'Paid' : 'Pending');
  };

  const handleSaveStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalOrder) return;
    updateOrderStatus(statusModalOrder.id, newStatus, newPaymentStatus);
    setStatusModalOrder(null);
  };

  const handleOpenVerifyModal = (o: Order) => {
    const linkedPay = db.payments.find(
      p => p.orderId === o.id && (p.verificationStatus === 'Pending Verification' || p.status === 'Pending')
    );
    setVerifyModalOrder(o);
    setVerifyStatus('Confirmed');
    setVerifyRef(linkedPay?.transactionReference || o.paymentsBreakdown?.find(s => s.reference)?.reference || '');
    setVerifyNotes('');
  };

  const handleSubmitVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyModalOrder) return;
    const targetPay =
      db.payments.find(
        p => p.orderId === verifyModalOrder.id && (p.verificationStatus === 'Pending Verification' || p.status === 'Pending')
      ) || db.payments.find(p => p.orderId === verifyModalOrder.id);

    if (!targetPay) {
      addToast('No pending payment record found for this order.', 'warning');
      setVerifyModalOrder(null);
      return;
    }

    verifyMobileMoneyPayment(targetPay.id, verifyStatus, verifyRef.trim() || undefined, verifyNotes.trim() || undefined);
    setVerifyModalOrder(null);
  };

  const handleSubmitRefund = (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalOrder) return;
    if (!refundReason.trim()) {
      addToast('Please provide a reason for the refund.', 'warning');
      return;
    }
    const updated = refundOrder(refundModalOrder.id, refundReason.trim());
    if (updated) {
      setRefundModalOrder(null);
      setRefundReason('');
    }
  };

  const handleAddManualLine = () => {
    const prod = availableProducts.find(p => p.id === manualSelectedProductId);
    if (!prod) {
      addToast('Select a product to add.', 'warning');
      return;
    }
    const qty = Math.max(1, Math.floor(parseFloat(manualItemQty) || 1));
    setManualLines(prev => {
      const existing = prev.find(l => l.productId === prod.id);
      if (existing) {
        const nextQty = Math.min(prod.quantity, existing.quantity + qty);
        return prev.map(l => (l.productId === prod.id ? { ...l, quantity: nextQty } : l));
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          price: prod.sellingPrice,
          quantity: Math.min(prod.quantity, qty),
          maxQty: prod.quantity
        }
      ];
    });
    setManualItemQty('1');
  };

  const handleSubmitManualSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualLines.length === 0) {
      addToast('Add at least one item to record a manual sale.', 'warning');
      return;
    }
    if (manualPaymentMethod === 'Credit' && !manualCustomerId) {
      addToast('Select a customer for Credit sales.', 'warning');
      return;
    }
    if (isMobileMoneyMethod(manualPaymentMethod) && manualConfirmMobileNow && !manualTxRef.trim()) {
      addToast('Enter Mobile Money transaction reference before confirming received.', 'warning');
      return;
    }

    try {
      const order = checkoutPOS(
        manualLines.map(l => ({
          productId: l.productId,
          quantity: l.quantity,
          price: l.price,
          name: l.name
        })),
        manualCustomerId || null,
        manualDiscountNum,
        manualPaymentMethod,
        0,
        {
          saleSource: 'Manual Sale',
          idempotencyKey: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          transactionReference: manualTxRef.trim() || undefined,
          confirmMobileMoneyNow: manualConfirmMobileNow,
          notes: manualNotes.trim() || undefined
        }
      );

      setManualSaleOpen(false);
      setManualLines([]);
      setManualCustomerId('');
      setManualDiscount('0');
      setManualTxRef('');
      setManualConfirmMobileNow(false);
      setManualNotes('');
      setThermalOrder(order);
    } catch (err: any) {
      addToast(err?.message || 'Could not save manual sale.', 'error');
    }
  };

  const handleExport = () => {
    const rows = filteredOrders.map(o => {
      const cust = db.customers.find(c => c.id === o.customerId)?.name || 'Walk-in Customer';
      return {
        OrderNumber: o.number,
        Channel: o.saleSource || 'POS',
        Customer: cust,
        Cashier: o.cashierName || '',
        Date: o.createdAt,
        ItemsCount: o.items.reduce((s, it) => s + it.quantity, 0),
        Subtotal: o.subtotal,
        Discount: o.discount,
        Tax: o.tax,
        Total: o.total,
        Status: o.status,
        PaymentStatus: o.paymentStatus,
        PaymentMethod: o.paymentMethod || ''
      };
    });
    exportToCsv('orders-report', rows);
    addToast('CSV export downloaded', 'success');
  };

  const handleExportPdf = () => {
    try {
      const activeBranch = db.branches.find(b => b.id === activeBranchId);
      const branchName = activeBranch ? activeBranch.name : 'All Consolidated Branches (HQ)';

      const validForTotal = filteredOrders.filter(o => o.status !== 'Cancelled' && o.status !== 'Refunded');
      const totalRevenue = validForTotal.reduce((sum, o) => sum + o.total, 0);
      const paidOrders = validForTotal.filter(o => o.paymentStatus === 'Paid');
      const paidAmount = paidOrders.reduce((sum, o) => sum + o.total, 0);

      const summaryCards: PdfSummaryCard[] = [
        { label: 'Total Orders', value: `${filteredOrders.length} Invoices`, subtext: `${validForTotal.length} active` },
        { label: 'Net Sales Volume', value: `TZS ${Math.round(totalRevenue).toLocaleString()}`, subtext: 'Excludes cancelled/refunded' },
        { label: 'Paid Settlements', value: `TZS ${Math.round(paidAmount).toLocaleString()}`, subtext: `${paidOrders.length} settled orders` },
        { label: 'Pending / Verify', value: `TZS ${Math.round(Math.max(0, totalRevenue - paidAmount)).toLocaleString()}`, subtext: 'Credit & unverified mobile' }
      ];

      const columns = [
        { header: 'Order #', dataKey: 'number', align: 'left' as const, width: 28 },
        { header: 'Source', dataKey: 'source', align: 'center' as const, width: 22 },
        { header: 'Date', dataKey: 'date', align: 'center' as const, width: 22 },
        { header: 'Customer', dataKey: 'customer', align: 'left' as const },
        { header: 'Method', dataKey: 'method', align: 'center' as const, width: 26 },
        { header: 'Status', dataKey: 'status', align: 'center' as const, width: 22 },
        { header: 'Total (TZS)', dataKey: 'total', align: 'right' as const, width: 32 }
      ];

      const data = filteredOrders.map(o => {
        const cust = db.customers.find(c => c.id === o.customerId)?.name || 'Walk-in Customer';
        return {
          number: o.number,
          source: o.saleSource || 'POS',
          date: new Date(o.createdAt).toLocaleDateString('en-GB'),
          customer: cust,
          method: o.paymentMethod || 'Cash',
          status: o.status,
          total: Math.round(o.total).toLocaleString()
        };
      });

      exportTableToPdf({
        title: 'Sales Orders & Invoices Master Ledger',
        subtitle: `Branch: ${branchName} · Source: ${sourceFilter || 'All'} · Status: ${statusFilter || 'All'} · ${filteredOrders.length} Records`,
        filename: `orders_report_${new Date().toISOString().slice(0, 10)}.pdf`,
        branchName,
        userName: currentUser?.name || 'Administrator',
        summaryCards,
        columns,
        data,
        footerNote: 'milemarket · Smart Business · Official Sales Ledger & Invoices Record'
      });

      addToast(
        language === 'sw' ? 'Ripoti ya Mauzo ya PDF imepakuliwa!' : 'Orders PDF Report downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Failed to export orders PDF', 'error');
    }
  };

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'Completed':
        return 'bg-emerald-100 text-emerald-800';
      case 'Processing':
        return 'bg-emerald-100 text-emerald-800';
      case 'Pending':
        return 'bg-amber-100 text-amber-800';
      case 'Refunded':
        return 'bg-rose-100 text-rose-800';
      case 'Cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  };

  const getPaymentBadgeClass = (paymentStatus: string) => {
    if (paymentStatus === 'Paid') return 'bg-emerald-100 text-emerald-800';
    if (paymentStatus === 'Refunded') return 'bg-rose-100 text-rose-800';
    if (paymentStatus === 'Pending Verification' || paymentStatus === 'Partial') return 'bg-amber-100 text-amber-900';
    return 'bg-slate-100 text-slate-700';
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search order #, customer, or cashier..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#005B3A] focus:bg-white transition-all"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={e => {
              setSourceFilter(e.target.value as '' | SaleSource);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-[#005B3A]"
          >
            <option value="">All Channels (POS & Manual)</option>
            <option value="POS">Smart POS Only</option>
            <option value="Manual Sale">Manual Sales Only</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-[#005B3A]"
          >
            <option value="">All Fulfillment Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Pending">Pending</option>
            <option value="Processing">Processing</option>
            <option value="Completed">Completed</option>
            <option value="Refunded">Refunded</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setManualSaleOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#005B3A] hover:bg-[#004D2E] text-white rounded-xl text-xs font-black shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{language === 'sw' ? 'Mauzo ya Kawaida' : 'New Manual Sale'}</span>
          </button>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            title="Scan Invoice QR Code"
          >
            <Camera className="w-4 h-4 text-emerald-700" />
            <span>Scan Invoice</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>{language === 'sw' ? 'Pakua PDF' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Mobile-First Order Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {pagedOrders.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <FileText className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
            <div className="text-base font-bold text-slate-700">No orders found</div>
            <div className="text-xs text-slate-400 mt-1">Record sales via Smart POS or New Manual Sale</div>
          </div>
        ) : (
          pagedOrders.map(o => {
            const cust = db.customers.find(c => c.id === o.customerId);
            const itemCount = o.items.reduce((s, it) => s + it.quantity, 0);
            const needsVerification =
              o.status !== 'Refunded' &&
              o.status !== 'Cancelled' &&
              (o.paymentStatus === 'Pending Verification' || o.paymentStatus === 'Partial');

            return (
              <div
                key={o.id}
                className="bg-white rounded-3xl border border-slate-200/90 p-4.5 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-black text-slate-800">{o.number}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold">{o.saleSource || 'POS'}</span>
                    </div>
                    <div className="font-black text-slate-900 text-lg leading-tight mt-1 truncate">
                      {cust?.name || 'Walk-in Retail Customer'}
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                      {formatDate(o.createdAt)} · {itemCount} pcs{o.cashierName ? ` · ${o.cashierName}` : ''}
                    </div>
                  </div>

                  <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-black flex-shrink-0 ${getStatusBadge(o.status)}`}>
                    {o.status}
                  </span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Payment Status
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-black mt-0.5 ${getPaymentBadgeClass(
                        o.paymentStatus
                      )}`}
                    >
                      {o.paymentStatus} {o.paymentMethod ? `· ${o.paymentMethod}` : ''}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Order Total
                    </span>
                    <div className="text-xl font-black font-mono text-[#005B3A] mt-0.5 tabular-nums">
                      {formatCurrency(o.total)}
                    </div>
                  </div>
                </div>

                {/* Mobile Actions */}
                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setThermalOrder(o)}
                    className="py-2.5 px-2 bg-[#005B3A] text-white hover:bg-[#004D2E] rounded-xl font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Receipt className="w-4 h-4" />
                    <span>Thermal</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const branchObj = db.branches.find(b => b.id === (o.branchId || activeBranchId));
                      exportInvoicePdf(o, db.settings, branchObj ? branchObj.name : 'Main Store', cust?.name);
                      addToast(`Invoice ${o.number} PDF downloaded!`, 'success');
                    }}
                    className="py-2.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] rounded-xl font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <FileText className="w-4 h-4" />
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedOrderForInvoice(o)}
                    className="py-2.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Invoice</span>
                  </button>

                  {needsVerification && (
                    <button
                      type="button"
                      onClick={() => handleOpenVerifyModal(o)}
                      className="col-span-2 py-2.5 px-2 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer min-h-[44px]"
                    >
                      <Smartphone className="w-4 h-4" />
                      <span>Verify Mobile Pay</span>
                    </button>
                  )}

                  {canRefund && o.status !== 'Refunded' && o.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRefundModalOrder(o);
                        setRefundReason('');
                      }}
                      className="py-2.5 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer min-h-[44px]"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Refund</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Orders Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-4">Customer & Source</th>
                <th className="py-3 px-4 hidden md:table-cell">Date</th>
                <th className="py-3 px-4 hidden sm:table-cell text-right">Items</th>
                <th className="py-3 px-4 text-right">Order Total</th>
                <th className="py-3 px-4">Fulfillment</th>
                <th className="py-3 px-4 hidden lg:table-cell">Payment</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <FileText className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
                    <div className="text-sm font-semibold text-slate-600">No orders found</div>
                    <div className="text-xs text-slate-400 mt-0.5">Use Smart POS or New Manual Sale to record transactions</div>
                  </td>
                </tr>
              ) : (
                pagedOrders.map(o => {
                  const cust = db.customers.find(c => c.id === o.customerId);
                  const itemCount = o.items.reduce((s, it) => s + it.quantity, 0);
                  const needsVerification =
                    o.status !== 'Refunded' &&
                    o.status !== 'Cancelled' &&
                    (o.paymentStatus === 'Pending Verification' || o.paymentStatus === 'Partial');

                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-800 tabular-nums">
                        {o.number}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{cust?.name || 'Walk-in Retail Customer'}</div>
                        <div className="text-[11px] text-slate-500">
                          {o.saleSource || 'POS'}
                          {o.cashierName ? ` · ${o.cashierName}` : ''}
                          {cust ? ` · ${cust.number}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-slate-500 font-mono text-[11px] tabular-nums">
                        {formatDate(o.createdAt)}
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell text-right font-mono text-slate-600 tabular-nums">
                        {itemCount} pcs
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-slate-900 tabular-nums">
                        {formatCurrency(o.total)}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${getStatusBadge(o.status)}`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 hidden lg:table-cell">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${getPaymentBadgeClass(
                            o.paymentStatus
                          )}`}
                        >
                          {o.paymentStatus}
                          {o.paymentMethod ? ` (${o.paymentMethod})` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {needsVerification && (
                            <button
                              type="button"
                              onClick={() => handleOpenVerifyModal(o)}
                              className="px-2 py-1 text-[10px] font-black text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                              title="Verify / Reconcile Mobile Money Payment"
                            >
                              <Smartphone className="w-3.5 h-3.5" />
                              <span>Verify</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setThermalOrder(o)}
                            className="p-1.5 text-slate-500 hover:text-[#005B3A] hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Reprint 58mm / 80mm Thermal Receipt"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const branchObj = db.branches.find(b => b.id === (o.branchId || activeBranchId));
                              exportInvoicePdf(o, db.settings, branchObj ? branchObj.name : 'Main Store', cust?.name);
                              addToast(`Invoice ${o.number} PDF downloaded!`, 'success');
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Download PDF Invoice"
                          >
                            <FileText className="w-4 h-4 text-emerald-800" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrModalOrder(o)}
                            className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Invoice QR Code"
                          >
                            <QrCode className="w-4 h-4 text-emerald-700" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCrdbModalOrder(o)}
                            className="p-1.5 text-emerald-800 hover:text-emerald-950 hover:bg-emerald-100/80 rounded-lg transition-colors cursor-pointer"
                            title={language === 'sw' ? 'Risiti Halisi ya Benki (CRDB Style)' : 'Official Bank Receipt (CRDB Style)'}
                          >
                            <Sparkles className="w-4 h-4 text-emerald-700" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForInvoice(o)}
                            className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="View / Print A4 Tax Invoice"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canRefund && o.status !== 'Refunded' && o.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundModalOrder(o);
                                setRefundReason('');
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Refund Order & Restore Stock"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenStatusModal(o)}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Update Order Status"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="tabular-nums">
            Showing{' '}
            <span className="font-semibold text-slate-800">
              {filteredOrders.length === 0 ? 0 : (currentPageSafe - 1) * pageSize + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-slate-800">
              {Math.min(currentPageSafe * pageSize, filteredOrders.length)}
            </span>{' '}
            of <span className="font-semibold text-slate-800">{filteredOrders.length}</span> orders
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage(p => Math.max(p - 1, 1))}
              disabled={currentPageSafe <= 1}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-medium cursor-pointer"
            >
              Previous
            </button>
            <span className="px-2 font-semibold text-slate-700 tabular-nums">
              {currentPageSafe} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage(p => Math.min(p + 1, totalPages))}
              disabled={currentPageSafe >= totalPages}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-medium cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* New Manual Sale Modal */}
      {manualSaleOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={e => {
            if (e.target === e.currentTarget) setManualSaleOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
            <div className="px-6 py-4 bg-[#00472D] text-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-base">New Manual Sale Entry</h3>
                <p className="text-[11px] text-emerald-200">
                  Records directly into Sales Orders, Inventory Movements & Receipts (Channel: Manual Sale)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualSaleOpen(false)}
                className="text-emerald-200 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitManualSale} className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Customer</label>
                  <select
                    value={manualCustomerId}
                    onChange={e => setManualCustomerId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold outline-none focus:border-[#005B3A]"
                  >
                    <option value="">Walk-in Customer</option>
                    {db.customers
                      .filter(c => c.status === 'Active')
                      .map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.phone})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={manualPaymentMethod}
                    onChange={e => setManualPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold outline-none focus:border-[#005B3A]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="M-Pesa">M-Pesa</option>
                    <option value="Mixx by Yas">Mixx by Yas</option>
                    <option value="Airtel Money">Airtel Money</option>
                    <option value="Halopesa">Halopesa</option>
                    <option value="Bank">Bank Transfer</option>
                    <option value="Card">Card</option>
                    <option value="Credit">Credit / On Account</option>
                  </select>
                </div>
              </div>

              {isMobileMoneyMethod(manualPaymentMethod) && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <input
                    type="text"
                    value={manualTxRef}
                    onChange={e => setManualTxRef(e.target.value)}
                    placeholder="Mobile Money Transaction Reference (e.g. QK78...)"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs"
                  />
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualConfirmMobileNow}
                      onChange={e => setManualConfirmMobileNow(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#005B3A]"
                    />
                    <span>Payment confirmation SMS received (mark Paid now)</span>
                  </label>
                </div>
              )}

              {/* Add Product Row */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="block font-bold text-slate-700">Add Products</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={manualSelectedProductId}
                    onChange={e => setManualSelectedProductId(e.target.value)}
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold"
                  >
                    <option value="">-- Select Product --</option>
                    {availableProducts.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code}) — {formatCurrency(p.sellingPrice)} ({p.quantity} in stock)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={manualItemQty}
                    onChange={e => setManualItemQty(e.target.value)}
                    className="w-24 px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono font-bold tabular-nums"
                    placeholder="Qty"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualLine}
                    className="px-4 py-2 bg-[#005B3A] hover:bg-[#00472D] text-white font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    + Add Item
                  </button>
                </div>

                {manualLines.length > 0 && (
                  <div className="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200">
                    {manualLines.map(line => (
                      <div key={line.productId} className="flex items-center justify-between px-3 py-2 gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 truncate">{line.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {line.quantity} × {formatCurrency(line.price)} (max {line.maxQty})
                          </div>
                        </div>
                        <div className="font-mono font-bold text-[#005B3A] tabular-nums">
                          {formatCurrency(line.price * line.quantity)}
                        </div>
                        <button
                          type="button"
                          onClick={() => setManualLines(prev => prev.filter(l => l.productId !== line.productId))}
                          className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Order Discount (TZS)</label>
                  <input
                    type="number"
                    min="0"
                    value={manualDiscount}
                    onChange={e => setManualDiscount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Notes (optional)</label>
                  <input
                    type="text"
                    value={manualNotes}
                    onChange={e => setManualNotes(e.target.value)}
                    placeholder="LPO #, delivery note, etc."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#E8F5EF] border border-emerald-200 flex items-center justify-between tabular-nums">
                <div className="text-[11px] text-emerald-900 space-y-0.5">
                  <div>Subtotal: {formatCurrency(manualSubtotal)}</div>
                  {manualTax > 0 && <div>VAT: {formatCurrency(manualTax)}</div>}
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-black uppercase text-emerald-800">Grand Total</div>
                  <div className="text-xl font-black font-mono text-[#005B3A]">
                    {formatCurrency(manualGrandTotal)}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setManualSaleOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualLines.length === 0}
                  className="px-5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472D] disabled:opacity-40 text-white font-black cursor-pointer"
                >
                  Save Manual Sale & Print Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Money Payment Verification Modal */}
      {verifyModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setVerifyModalOrder(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#005B3A]" />
                <h3 className="font-bold text-slate-900 text-sm">
                  Verify Payment — {verifyModalOrder.number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModalOrder(null)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitVerify} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between tabular-nums">
                <span className="text-slate-600 font-semibold">Order Total ({verifyModalOrder.paymentMethod}):</span>
                <span className="font-mono font-black text-slate-900">{formatCurrency(verifyModalOrder.total)}</span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Verification Outcome</label>
                <select
                  value={verifyStatus}
                  onChange={e => setVerifyStatus(e.target.value as 'Confirmed' | 'Reconciled' | 'Failed')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#005B3A] outline-none font-semibold"
                >
                  <option value="Confirmed">Confirmed — Payment Received</option>
                  <option value="Reconciled">Reconciled — Statement Matched</option>
                  <option value="Failed">Failed — Not Received</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Transaction Reference / SMS Code</label>
                <input
                  type="text"
                  value={verifyRef}
                  onChange={e => setVerifyRef(e.target.value)}
                  placeholder="e.g. QK78ABC12"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono focus:border-[#005B3A] outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Audit Notes (optional)</label>
                <input
                  type="text"
                  value={verifyNotes}
                  onChange={e => setVerifyNotes(e.target.value)}
                  placeholder="Verified against M-Pesa statement"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#005B3A] outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyModalOrder(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white font-bold cursor-pointer"
                >
                  Save Verification
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund Order Modal */}
      {refundModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setRefundModalOrder(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-rose-700" />
                <h3 className="font-bold text-rose-950 text-sm">
                  Refund Order #{refundModalOrder.number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRefundModalOrder(null)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRefund} className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Refunding this order restores all sold item quantities to inventory (<span className="font-mono font-semibold">RETURN_IN</span>) and marks the order total (<span className="font-mono font-bold tabular-nums">{formatCurrency(refundModalOrder.total)}</span>) as Refunded.
              </p>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Refund Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={refundReason}
                  onChange={e => setRefundReason(e.target.value)}
                  placeholder="e.g. Damaged packaging, customer returned within 48h, wrong item..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-rose-600 outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundModalOrder(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Confirm Refund & Restore Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Status Modal */}
      {statusModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setStatusModalOrder(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-sm">
                Update Order #{statusModalOrder.number}
              </h3>
              <button
                type="button"
                onClick={() => setStatusModalOrder(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStatus} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fulfillment Status</label>
                <select
                  value={newStatus}
                  onChange={e => setNewStatus(e.target.value as OrderStatus)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#005B3A] outline-none"
                >
                  <option value="Draft">Draft</option>
                  <option value="Pending">Pending</option>
                  <option value="Processing">Processing</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Status</label>
                <select
                  value={newPaymentStatus}
                  onChange={e => setNewPaymentStatus(e.target.value as 'Paid' | 'Pending')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#005B3A] outline-none"
                >
                  <option value="Paid">Paid in Full</option>
                  <option value="Pending">Payment Pending</option>
                </select>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusModalOrder(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-md shadow-emerald-700/20 cursor-pointer"
                >
                  Save Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice QR Code Modal */}
      <InvoiceQrModal
        order={qrModalOrder}
        isOpen={Boolean(qrModalOrder)}
        onClose={() => setQrModalOrder(null)}
      />

      {/* Quick Scanner Modal for Invoices & Orders */}
      <QuickScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        mode="general"
        onOrderScanned={o => {
          setSelectedOrderForInvoice(o);
          setScannerOpen(false);
        }}
      />

      {/* Official CRDB / Bank Style Receipt Modal */}
      <CrdbReceiptModal
        order={crdbModalOrder}
        isOpen={Boolean(crdbModalOrder)}
        onClose={() => setCrdbModalOrder(null)}
      />

      {/* Thermal Receipt Reprint Modal (58mm / 80mm) */}
      <ThermalReceiptModal
        order={thermalOrder}
        isOpen={Boolean(thermalOrder)}
        onClose={() => setThermalOrder(null)}
        autoPrint={false}
      />
    </div>
  );
};
