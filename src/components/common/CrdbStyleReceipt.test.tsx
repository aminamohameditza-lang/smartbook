import { render } from '@testing-library/react';
import { screen, fireEvent } from '@testing-library/dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CrdbStyleReceipt } from './CrdbStyleReceipt';
import { CrdbReceiptModal } from './CrdbReceiptModal';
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

// Mock html-to-image
vi.mock('html-to-image', () => ({
  toPng: vi.fn().mockResolvedValue('data:image/png;base64,mockedPngData')
}));

describe('CRDB Style Receipt & Copy-Paste UI/UX Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
  });

  const sampleOrder: Order = {
    id: '1a1260e80fb13b75c829e01',
    number: 'ORD-2026-1010',
    branchId: 'br-hq-primary',
    customerId: 'cust-001',
    status: 'Completed',
    paymentStatus: 'Paid',
    paymentMethod: 'Halotel',
    subtotal: 12711.86,
    discount: 0,
    tax: 2288.14,
    total: 15000.00,
    notes: 'Internet October Second Session',
    createdAt: '2026-10-10T16:44:00.000Z',
    items: [
      {
        productId: 'p1',
        name: 'Internet October Second Session',
        price: 15000,
        quantity: 1
      }
    ]
  };

  it('renders authentic CRDB ticket layout, amounts, details, and security texture', () => {
    render(
      <CrdbStyleReceipt
        order={sampleOrder}
        customer={{ id: 'cust-001', number: 'CUS-0001', name: 'Mohamedi Issa Omari', phone: '+255 754 111 222', email: 'mo@example.com', status: 'Active', createdAt: '' }}
        branch={{ id: 'br-hq-primary', name: 'Haji Juma Kidunda', code: 'HQ', isHeadquarters: true, address: 'Kariakoo', city: 'Dar es Salaam', phone: '0620239154', managerName: 'Haji', status: 'Active' }}
        brand="crdb"
        language="sw"
      />
    );

    // Title & Bank Header
    expect(screen.getByText('RISITI')).toBeDefined();
    expect(screen.getByText(/The bank that listens/i)).toBeDefined();

    // Massive Amount
    expect(screen.getByText('TZS 15,000.00')).toBeDefined();

    // Exact fields matching user photo
    expect(screen.getByText('Aina ya muamala')).toBeDefined();
    expect(screen.getByText('Halotel')).toBeDefined();

    expect(screen.getByText('Akaunti ya Kutoa')).toBeDefined();
    expect(screen.getByText('Mohamedi Issa Omari')).toBeDefined();

    expect(screen.getByText('Mpokeaji')).toBeDefined();
    expect(screen.getByText('Haji Juma Kidunda')).toBeDefined();
    expect(screen.getByText('0620239154')).toBeDefined();

    expect(screen.getByText('Maelezo')).toBeDefined();
    expect(screen.getByText('Internet October Second Session')).toBeDefined();

    expect(screen.getByText('Tarehe ya muamala')).toBeDefined();
    expect(screen.getByText('Hali ya muamala')).toBeDefined();
    expect(screen.getByText('Imekamilika Kwa Mafanikio')).toBeDefined();

    // Verification caption
    expect(screen.getByText('Skani kuthibitisha uhalisia wa risiti')).toBeDefined();
  });

  it('copies transaction reference number when copy button is clicked', async () => {
    const handleCopyRef = vi.fn();
    render(
      <CrdbStyleReceipt
        order={sampleOrder}
        brand="crdb"
        language="sw"
        onCopyReference={handleCopyRef}
      />
    );

    const copyBtn = screen.getByTitle('Nakili namba ya kumbukumbu');
    fireEvent.click(copyBtn);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('1a1260e80fb13b75');
    expect(handleCopyRef).toHaveBeenCalled();
  });

  it('provides copy-and-paste formatted text toolbar in CrdbReceiptModal', async () => {
    render(
      <ErpProvider>
        <CrdbReceiptModal
          order={sampleOrder}
          isOpen={true}
          onClose={vi.fn()}
          isSaleCompletion={true}
        />
      </ErpProvider>
    );

    // Copy receipt text button is present
    const copyTextBtn = screen.getByText(/COPY RECEIPT TEXT|NAKILI MAANDISHI/i);
    expect(copyTextBtn).toBeDefined();

    fireEvent.click(copyTextBtn);

    expect(navigator.clipboard.writeText).toHaveBeenCalled();
    const copiedText = (navigator.clipboard.writeText as any).mock.calls[0][0];

    // Verify formatted copy-and-paste text content
    expect(copiedText).toContain('TZS 15,000');
    expect(copiedText).toContain('1a1260e80fb13b75');
    expect(copiedText).toContain('Halotel');

    // WhatsApp and Image download buttons exist
    expect(screen.getByText('WhatsApp')).toBeDefined();
    expect(screen.getByText(/Save Image|Pakua Picha/i)).toBeDefined();

    // POS next customer button exists
    expect(screen.getByText(/START NEW SALE|ANZA MAUZO MAPYA/i)).toBeDefined();
  });
});
