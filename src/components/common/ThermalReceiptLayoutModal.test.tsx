import { render } from '@testing-library/react';
import { screen, fireEvent } from '@testing-library/dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThermalReceiptLayoutModal } from './ThermalReceiptLayoutModal';
import { ErpProvider } from '../../context/ErpContext';
import { Order } from '../../types/erp';

// Mock QRCode toCanvas
vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn((canvas, text, opts, cb) => {
      if (cb) cb(null);
    })
  }
}));

// Mock pdfExport
vi.mock('../../utils/pdfExport', () => ({
  exportInvoicePdf: vi.fn()
}));

describe('ThermalReceiptLayoutModal Component Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.print = vi.fn();
  });

  const mockOrder: Order = {
    id: 'ord-test-101',
    number: 'ORD-2026-9901',
    branchId: 'br-main-hq',
    customerId: 'cust-101',
    status: 'Completed',
    paymentStatus: 'Paid',
    paymentMethod: 'Cash',
    subtotal: 45000,
    discount: 5000,
    tax: 7200,
    total: 47200,
    createdAt: '2026-11-06T12:00:00.000Z',
    items: [
      {
        productId: 'prod-1',
        name: 'Mchele Kyela Super 25kg',
        price: 45000,
        quantity: 1,
        itemDiscount: 5000
      }
    ]
  };

  it('1. Renders modal with order details and receipt layouts when open', () => {
    render(
      <ErpProvider>
        <ThermalReceiptLayoutModal
          order={mockOrder}
          isOpen={true}
          onClose={vi.fn()}
        />
      </ErpProvider>
    );

    // Modal title & order number
    expect(screen.getByText(/Select Thermal Receipt Layout|Chagua Muundo wa Risiti/i)).toBeDefined();
    expect(screen.getAllByText(/ORD-2026-9901/i).length).toBeGreaterThan(0);

    // Layout options cards
    expect(screen.getAllByText(/Detailed with Logo & TRA EFD|Ya Kina yenye Nembo/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Standard Paper-Saver|Kawaida ya Kubana Karatasi/i)).toBeDefined();
    expect(screen.getByText(/Compact 58mm Handheld Mini|Mini Ndogo 58mm/i)).toBeDefined();
    expect(screen.getByText(/Payment Terminal Slip|Slipi ya Malipo ya Kibenki/i)).toBeDefined();
  });

  it('2. Switches between different layouts dynamically on user selection', () => {
    render(
      <ErpProvider>
        <ThermalReceiptLayoutModal
          order={mockOrder}
          isOpen={true}
          onClose={vi.fn()}
        />
      </ErpProvider>
    );

    // Default layout is detailed_logo (shows TAX INVOICE or OFFICIAL TAX)
    expect(screen.getByText(/OFFICIAL TAX INVOICE \/ RECEIPT/i)).toBeDefined();

    // Click on Standard Paper-Saver layout card
    const standardBtn = screen.getByRole('button', { name: /Standard Paper-Saver|Kawaida ya Kubana Karatasi/i });
    fireEvent.click(standardBtn);

    // Standard shows SALES RECEIPT
    expect(screen.getByText(/SALES RECEIPT/i)).toBeDefined();

    // Click on Bank / Terminal Slip layout card
    const bankSlipBtn = screen.getByRole('button', { name: /Payment Terminal Slip|Slipi ya Malipo/i });
    fireEvent.click(bankSlipBtn);

    // Bank slip shows ELECTRONIC TRANSACTION SLIP & CUSTOMER COPY
    expect(screen.getByText(/ELECTRONIC TRANSACTION SLIP/i)).toBeDefined();
    expect(screen.getByText(/\*\*\* CUSTOMER COPY \*\*\*/i)).toBeDefined();
  });

  it('3. Toggles layout customization options like TRA Info and Customer Info', () => {
    render(
      <ErpProvider>
        <ThermalReceiptLayoutModal
          order={mockOrder}
          isOpen={true}
          onClose={vi.fn()}
        />
      </ErpProvider>
    );

    // Select standard layout first
    const standardBtn = screen.getByRole('button', { name: /Standard Paper-Saver/i });
    fireEvent.click(standardBtn);

    // Find the Store Logo checkbox toggle and toggle it
    const logoCheckbox = screen.getByRole('checkbox', { name: /Store Logo|Nembo ya Duka/i }) as HTMLInputElement;
    expect(logoCheckbox.checked).toBe(false);

    fireEvent.click(logoCheckbox);
    expect(logoCheckbox.checked).toBe(true);
  });

  it('4. Triggers browser print and custom onPrint handler when Print button is clicked', () => {
    const handlePrintMock = vi.fn();

    render(
      <ErpProvider>
        <ThermalReceiptLayoutModal
          order={mockOrder}
          isOpen={true}
          onClose={vi.fn()}
          onPrint={handlePrintMock}
        />
      </ErpProvider>
    );

    // Click "Print Thermal Receipt" / "Chapa Risiti (Thermal)"
    const printBtns = screen.getAllByRole('button', { name: /Print Thermal Receipt|Chapa Risiti \(Thermal\)|Print Now|Chapa Sasa/i });
    fireEvent.click(printBtns[0]);

    expect(window.print).toHaveBeenCalled();
    expect(handlePrintMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        paperWidth: expect.stringMatching(/80mm|58mm/)
      })
    );
  });

  it('5. Persists layout preferences to localStorage when remember preference is enabled', () => {
    render(
      <ErpProvider>
        <ThermalReceiptLayoutModal
          order={mockOrder}
          isOpen={true}
          onClose={vi.fn()}
        />
      </ErpProvider>
    );

    // Switch to compact 58mm
    const compactBtn = screen.getByRole('button', { name: /Compact 58mm Handheld Mini|Mini Ndogo 58mm/i });
    fireEvent.click(compactBtn);

    // Click Print to save customization
    const printBtn = screen.getByRole('button', { name: /Print Thermal Receipt|Chapa Risiti \(Thermal\)/i });
    fireEvent.click(printBtn);

    expect(localStorage.getItem('pos_preferred_receipt_layout')).toBe('compact_58mm');
  });

  it('6. Does not render when isOpen is false', () => {
    const { container } = render(
      <ErpProvider>
        <ThermalReceiptLayoutModal
          order={mockOrder}
          isOpen={false}
          onClose={vi.fn()}
        />
      </ErpProvider>
    );

    expect(container.firstChild).toBeNull();
  });
});
