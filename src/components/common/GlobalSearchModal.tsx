import React, { useState, useEffect, useRef } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  Search,
  X,
  User,
  Package,
  FileText,
  Truck,
  ArrowRight,
  CornerDownLeft
} from 'lucide-react';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCustomer?: (id: string) => void;
  onSelectProduct?: (id: string) => void;
  onSelectOrder?: (id: string) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectCustomer,
  onSelectProduct,
  onSelectOrder
}) => {
  const { db, setCurrentPage, formatCurrency } = useErp();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const matchedCustomers = q
    ? db.customers
        .filter(c =>
          `${c.name} ${c.email} ${c.phone} ${c.number}`.toLowerCase().includes(q)
        )
        .slice(0, 4)
    : [];

  const matchedProducts = q
    ? db.products
        .filter(p =>
          `${p.name} ${p.code} ${p.sku} ${p.description || ''}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 4)
    : [];

  const matchedOrders = q
    ? db.orders
        .filter(o => {
          const cust = db.customers.find(c => c.id === o.customerId);
          return (
            o.number.toLowerCase().includes(q) ||
            (cust?.name || '').toLowerCase().includes(q)
          );
        })
        .slice(0, 4)
    : [];

  const matchedSuppliers = q
    ? db.suppliers
        .filter(s =>
          `${s.company} ${s.contact || ''} ${s.number}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 4)
    : [];

  const totalResults =
    matchedCustomers.length +
    matchedProducts.length +
    matchedOrders.length +
    matchedSuppliers.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center pt-16 sm:pt-24 px-4 p-4 animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[80vh]">
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200">
          <Search className="w-5 h-5 text-indigo-500 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search customers, products, orders, suppliers..."
            className="flex-1 text-slate-800 placeholder-slate-400 text-sm md:text-base outline-none bg-transparent"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-slate-400 hover:text-slate-600 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block bg-slate-100 border border-slate-300 text-slate-500 text-[10px] font-mono px-2 py-0.5 rounded">
            ESC
          </kbd>
        </div>

        {/* Results Area */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4 scrollbar-thin">
          {!q ? (
            <div className="py-12 text-center text-slate-400">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-30 text-indigo-500" />
              <div className="text-sm font-medium text-slate-600">Type to search records</div>
              <div className="text-xs text-slate-400 mt-1">
                Search through active customers, products, orders, and suppliers
              </div>
            </div>
          ) : totalResults === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <div className="text-sm font-semibold text-slate-700">No results found for "{query}"</div>
              <div className="text-xs text-slate-400 mt-1">Check the spelling or try searching with a different term</div>
            </div>
          ) : (
            <>
              {/* Products */}
              {matchedProducts.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1.5 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-indigo-500" /> Products
                  </div>
                  <div className="space-y-1">
                    {matchedProducts.map(p => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setCurrentPage('products');
                          if (onSelectProduct) onSelectProduct(p.id);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-indigo-50/70 border border-transparent hover:border-indigo-100 text-left transition-colors group"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-slate-900 group-hover:text-indigo-600 flex items-center gap-2">
                            <span>{p.name}</span>
                            <span className="font-mono text-xs text-slate-400 font-normal">({p.code})</span>
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            SKU: {p.sku} · Stock: {p.quantity} {p.unit}
                          </div>
                        </div>
                        <div className="text-right pl-3 flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{formatCurrency(p.sellingPrice)}</span>
                          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Customers */}
              {matchedCustomers.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1.5 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-emerald-500" /> Customers
                  </div>
                  <div className="space-y-1">
                    {matchedCustomers.map(c => (
                      <button
                        key={c.id}
                        onClick={() => {
                          setCurrentPage('customers');
                          if (onSelectCustomer) onSelectCustomer(c.id);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-emerald-50/70 border border-transparent hover:border-emerald-100 text-left transition-colors group"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-slate-900 group-hover:text-emerald-700 flex items-center gap-2">
                            <span>{c.name}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{c.number}</span>
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {c.phone} {c.email ? `· ${c.email}` : ''} {c.city ? `· ${c.city}` : ''}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Orders */}
              {matchedOrders.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-purple-500" /> Orders
                  </div>
                  <div className="space-y-1">
                    {matchedOrders.map(o => {
                      const cust = db.customers.find(c => c.id === o.customerId);
                      return (
                        <button
                          key={o.id}
                          onClick={() => {
                            setCurrentPage('orders');
                            if (onSelectOrder) onSelectOrder(o.id);
                            onClose();
                          }}
                          className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-purple-50/70 border border-transparent hover:border-purple-100 text-left transition-colors group"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 group-hover:text-purple-700 flex items-center gap-2">
                              <span className="font-mono text-xs">{o.number}</span>
                              <span className="text-xs text-slate-600 font-normal">({cust?.name || 'Walk-in'})</span>
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              Status: {o.status} · Payment: {o.paymentStatus}
                            </div>
                          </div>
                          <div className="text-right pl-3 flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">{formatCurrency(o.total)}</span>
                            <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-purple-600" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Suppliers */}
              {matchedSuppliers.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1.5 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-amber-500" /> Suppliers
                  </div>
                  <div className="space-y-1">
                    {matchedSuppliers.map(s => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setCurrentPage('suppliers');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-amber-50/70 border border-transparent hover:border-amber-100 text-left transition-colors group"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-slate-900 group-hover:text-amber-700">
                            {s.company}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {s.contact ? `Contact: ${s.contact} · ` : ''} Phone: {s.phone}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span>Navigation: Click to jump</span>
          </div>
          <div className="flex items-center gap-1 text-[11px]">
            <CornerDownLeft className="w-3.5 h-3.5" /> Quick Select
          </div>
        </div>
      </div>
    </div>
  );
};
