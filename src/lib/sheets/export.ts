import type { sheets_v4 } from 'googleapis';
import {
  createSheetsClient,
  getSheetsClientForUser as getSheetsClientForResolvedUser,
} from '@/lib/google/workspace';

export interface VATReportSummary {
  period: string; // e.g., "2026-01-02" (Jan-Feb)
  totalSales: number;
  zeroRatedSales: number;
  exemptSales: number;
  outputVAT: number;
  totalPurchases: number;
  inputVAT: number;
  netVAT: number;
  status: 'Owed' | 'Refund';
}

export const getSheetsClient = (accessToken: string) => {
  return createSheetsClient(accessToken);
};

/**
 * Creates a Google Sheets client by resolving the access token from Firebase for a given user.
 */
export const getSheetsClientForUser = async (userId: string) => {
  return getSheetsClientForResolvedUser(userId);
};

/**
 * Exports a VAT report to a Google Sheet.
 * If the sheet doesn't exist, it creates one.
 */
export const exportVATToSheet = async (
  accessToken: string,
  report: VATReportSummary,
  spreadsheetId?: string
) => {
  const sheets: sheets_v4.Sheets = getSheetsClient(accessToken);
  
  let targetId = spreadsheetId;

  // 1. Create spreadsheet if it doesn't exist
  if (!targetId) {
    const resource = {
      properties: {
        title: `Auto-Invoice VAT Reports - ${new Date().getFullYear()}`,
      },
    };
    try {
      const spreadsheet = await sheets.spreadsheets.create({
        requestBody: resource,
        fields: 'spreadsheetId',
      });
      targetId = spreadsheet.data.spreadsheetId!;
      
      // Add Headers
      await sheets.spreadsheets.values.update({
        spreadsheetId: targetId,
        range: 'A1:I1',
        valueInputOption: 'RAW',
        requestBody: {
          values: [[
            'Period', 
            'Total Sales (Incl. VAT)', 
            'Zero-Rated Sales', 
            'Exempt Sales', 
            'Output VAT', 
            'Total Purchases (Incl. VAT)', 
            'Input VAT Claimed', 
            'Net VAT liability', 
            'Status'
          ]],
        },
      });
    } catch (err) {
      console.error('Error creating spreadsheet:', err);
      throw new Error('Failed to create Google Sheet');
    }
  }

  // 2. Append the report data
  const values = [[
    report.period,
    report.totalSales,
    report.zeroRatedSales,
    report.exemptSales,
    report.outputVAT,
    report.totalPurchases,
    report.inputVAT,
    report.netVAT,
    report.status,
  ]];

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: targetId,
      range: 'A2',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values,
      },
    });
  } catch (err) {
    console.error('Error appending to spreadsheet:', err);
    throw new Error('Failed to export to Google Sheet');
  }

  return targetId;
};
