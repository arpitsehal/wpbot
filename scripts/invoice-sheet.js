// Creates the "WhatsApp Bot - Invoices" spreadsheet: an Invoices tab the bot fills in and a
// Summary tab with totals by vendor, category and month. Used by setup-drive.js and setup-invoices.js.
import { config } from '../src/config.js';
import { INVOICE_HEADERS } from '../src/invoice.js';

const col = (name) => INVOICE_HEADERS.indexOf(name);
const letter = (name) => String.fromCharCode(65 + col(name));

export async function createInvoiceSpreadsheet({ drive, sheets, parentFolderId }) {
  const created = await sheets.spreadsheets.create({
    requestBody: {
      properties: { title: 'WhatsApp Bot - Invoices', timeZone: config.timezone },
      sheets: [
        { properties: { title: 'Invoices', gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: 'Summary' } },
      ],
    },
  });
  const spreadsheetId = created.data.spreadsheetId;
  const [invoicesTab, summaryTab] = created.data.sheets.map((s) => s.properties.sheetId);

  const last = String.fromCharCode(65 + INVOICE_HEADERS.length - 1);
  const data = `Invoices!A:${last}`;
  const [vendor, date, total, category] =
    ['Vendor', 'Invoice Date', 'Total Amount', 'Expense Category'].map(letter);

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: 'Invoices!A1', values: [INVOICE_HEADERS] },
        {
          range: 'Summary!A1',
          values: [
            // Whole-column references, so they keep working however rows are added.
            ['Invoices', `=MAX(0, COUNTA(Invoices!A:A) - 1)`],
            ['Total amount', `=SUM(Invoices!${total}:${total})`],
            ['Need review', `=COUNTIF(Invoices!${letter('Needs Review')}:${letter('Needs Review')}, "Yes*")`],
            ['Amounts are added up as-is, so check the Currency column if you get bills in more than one currency.'],
          ],
        },
        { range: 'Summary!A6', values: [['By vendor']] },
        {
          range: 'Summary!A7',
          values: [[`=IFERROR(QUERY(${data}, "select ${vendor}, count(${total}), sum(${total}) where ${vendor} <> '' group by ${vendor} order by sum(${total}) desc label count(${total}) 'Invoices', sum(${total}) 'Total'", 1), "No invoices yet")`]],
        },
        { range: 'Summary!E6', values: [['By category']] },
        {
          range: 'Summary!E7',
          values: [[`=IFERROR(QUERY(${data}, "select ${category}, count(${total}), sum(${total}) where ${category} <> '' group by ${category} order by sum(${total}) desc label count(${total}) 'Invoices', sum(${total}) 'Total'", 1), "No invoices yet")`]],
        },
        { range: 'Summary!I6', values: [['By month (invoice date)']] },
        {
          range: 'Summary!I7',
          values: [[`=IFERROR(QUERY(${data}, "select year(${date}), month(${date})+1, count(${total}), sum(${total}) where ${date} is not null group by year(${date}), month(${date})+1 order by year(${date}) desc, month(${date})+1 desc label year(${date}) 'Year', month(${date})+1 'Month', count(${total}) 'Invoices', sum(${total}) 'Total'", 1), "No dated invoices yet")`]],
        },
      ],
    },
  });

  const bold = (sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex) => ({
    repeatCell: {
      range: { sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex },
      cell: { userEnteredFormat: { textFormat: { bold: true } } },
      fields: 'userEnteredFormat.textFormat.bold',
    },
  });
  const format = (name, numberFormat) => ({
    repeatCell: {
      range: { sheetId: invoicesTab, startRowIndex: 1, startColumnIndex: col(name), endColumnIndex: col(name) + 1 },
      cell: { userEnteredFormat: { numberFormat } },
      fields: 'userEnteredFormat.numberFormat',
    },
  });
  const amount = { type: 'NUMBER', pattern: '#,##0.00' };
  const day = { type: 'DATE', pattern: 'yyyy-mm-dd' };

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        bold(invoicesTab, 0, 1),
        {
          repeatCell: {
            range: { sheetId: invoicesTab, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.85, green: 0.92, blue: 0.83 } } },
            fields: 'userEnteredFormat.backgroundColor',
          },
        },
        format('Invoice Date', day),
        format('Due Date', day),
        format('Subtotal', amount),
        format('Tax', amount),
        format('Total Amount', amount),
        // Freeze the vendor column too, so it stays visible while scrolling right.
        {
          updateSheetProperties: {
            properties: { sheetId: invoicesTab, gridProperties: { frozenRowCount: 1, frozenColumnCount: col('Vendor') + 1 } },
            fields: 'gridProperties.frozenRowCount,gridProperties.frozenColumnCount',
          },
        },
        // Highlight rows a person should check.
        {
          addConditionalFormatRule: {
            index: 0,
            rule: {
              ranges: [{ sheetId: invoicesTab, startRowIndex: 1 }],
              booleanRule: {
                condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: `=LEFT($${letter('Needs Review')}2, 3)="Yes"` }] },
                format: { backgroundColor: { red: 1, green: 0.95, blue: 0.8 } },
              },
            },
          },
        },
        {
          autoResizeDimensions: {
            dimensions: { sheetId: invoicesTab, dimension: 'COLUMNS', startIndex: 0, endIndex: INVOICE_HEADERS.length },
          },
        },
        bold(summaryTab, 0, 3, 0, 1),
        bold(summaryTab, 5, 7),
        {
          repeatCell: {
            range: { sheetId: summaryTab, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 1, endColumnIndex: 2 },
            cell: { userEnteredFormat: { numberFormat: amount } },
            fields: 'userEnteredFormat.numberFormat',
          },
        },
      ],
    },
  });

  if (parentFolderId) {
    const meta = await drive.files.get({ fileId: spreadsheetId, fields: 'parents' });
    await drive.files.update({
      fileId: spreadsheetId,
      addParents: parentFolderId,
      removeParents: (meta.data.parents ?? []).join(','),
      fields: 'id',
    });
  }

  return { spreadsheetId, url: created.data.spreadsheetUrl };
}
