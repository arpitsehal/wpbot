import test from 'node:test';
import assert from 'node:assert/strict';
import { INVOICE_HEADERS, invoiceRow, reviewReason } from '../src/invoice.js';
import { convertibleKind } from '../src/google.js';

const full = {
  source: 'ai',
  invoice: {
    vendor: 'Reliance Digital', vendor_tax_id: '27AAACR5055K1Z5', invoice_number: 'INV-1042',
    invoice_date: '2026-12-10', due_date: null, bill_to: 'Acme Pvt Ltd', items: '1x Router',
    subtotal: 2000, tax: 360, total: 2360, currency: 'INR', payment_method: 'UPI',
    payment_status: 'paid', expense_category: 'equipment',
  },
};

test('invoice row lines up with the sheet headers', () => {
  const row = invoiceRow({
    loggedAt: '2026-12-17 10:00', senderName: 'Ravi', from: '919800000000',
    result: full, fileName: 'bill.jpg', fileLink: 'https://drive/x',
  });
  assert.equal(row.length, INVOICE_HEADERS.length);
  const byHeader = Object.fromEntries(INVOICE_HEADERS.map((h, i) => [h, row[i]]));
  assert.equal(byHeader.Vendor, 'Reliance Digital');
  assert.equal(byHeader['Total Amount'], 2360);
  assert.equal(byHeader.Tax, 360);
  assert.equal(byHeader['File Link'], 'https://drive/x');
  assert.equal(byHeader['Read By'], 'AI');
  assert.equal(byHeader['Needs Review'], 'No');
});

test('rows missing key details are flagged for review', () => {
  assert.equal(reviewReason(full), '');
  assert.match(reviewReason({ source: 'ai', invoice: { vendor: 'X', invoice_date: '2026-01-01' } }), /no total/);
  assert.match(reviewReason({ source: 'keywords', invoice: null }), /AI unavailable/);
  assert.match(reviewReason({ ...full, source: 'ai', unreadable: true }), /not readable/);
});

test('Word and Excel files are sent to Drive for text extraction', () => {
  assert.equal(convertibleKind('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'doc');
  assert.equal(convertibleKind('application/msword'), 'doc');
  assert.equal(convertibleKind('application/octet-stream', 'Bill March.DOCX'), 'doc');
  assert.equal(convertibleKind('application/vnd.ms-excel'), 'sheet');
  assert.equal(convertibleKind('application/octet-stream', 'expenses.xlsx'), 'sheet');
  assert.equal(convertibleKind('application/pdf', 'bill.pdf'), null);
  assert.equal(convertibleKind('image/jpeg'), null);
});
