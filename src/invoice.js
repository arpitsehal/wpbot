// Columns of the Invoices spreadsheet and how one extracted invoice becomes a row.

export const INVOICE_HEADERS = [
  'Logged At', 'Sent By', 'WhatsApp Number', // A-C
  'Vendor', 'Vendor GSTIN / Tax ID', 'Invoice No.', 'Invoice Date', 'Due Date', 'Bill To', // D-I
  'Items / Description', 'Subtotal', 'Tax', 'Total Amount', 'Currency', // J-N
  'Payment Method', 'Payment Status', 'Expense Category', // O-Q
  'File Name', 'File Link', 'Read By', 'Needs Review', // R-U
];

export const EXPENSE_CATEGORIES = [
  'travel', 'food', 'fuel', 'office_supplies', 'utilities', 'rent', 'software',
  'equipment', 'professional_services', 'repairs', 'other',
];

/** Why a person should check this row, or '' if the AI read everything important. */
export function reviewReason(result, inv = result.invoice ?? {}) {
  const reasons = [];
  if (result.source !== 'ai') reasons.push('AI unavailable');
  else if (result.unreadable) reasons.push('file content not readable');
  if (inv.total == null) reasons.push('no total');
  if (!inv.vendor) reasons.push('no vendor');
  if (!inv.invoice_date) reasons.push('no date');
  return reasons.join(', ');
}

/** Build the row for the Invoices sheet (values are not yet cell-escaped). */
export function invoiceRow({ loggedAt, senderName, from, result, fileName, fileLink }) {
  const inv = result.invoice ?? {};
  const review = reviewReason(result, inv);
  return [
    loggedAt, senderName, from,
    inv.vendor, inv.vendor_tax_id, inv.invoice_number, inv.invoice_date, inv.due_date, inv.bill_to,
    inv.items, inv.subtotal, inv.tax, inv.total, inv.currency,
    inv.payment_method, inv.payment_status, inv.expense_category,
    fileName, fileLink, result.source === 'ai' ? 'AI' : 'Keywords', review ? `Yes: ${review}` : 'No',
  ];
}
