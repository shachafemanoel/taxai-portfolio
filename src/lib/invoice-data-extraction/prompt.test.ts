import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoiceDataExtractionPrompt } from '@/lib/invoice-data-extraction/prompt';

test('buildInvoiceDataExtractionPrompt includes required fields and owner context', () => {
  const prompt = buildInvoiceDataExtractionPrompt({
    ownerTaxId: '123-456-789',
    businessNames: ['Auto Invoice Ltd'],
  });

  const fields = prompt.fields.map((field) => field.name);
  assert.ok(fields.includes('Document Type'));
  assert.ok(fields.includes('Income Or Expense'));
  assert.ok(fields.includes('Withholding Tax Amount'));
  assert.ok(fields.includes('Line Items'));
  assert.match(prompt.general_prompt, /123456789/);
  assert.match(prompt.general_prompt, /Auto Invoice Ltd/);
  assert.match(prompt.general_prompt, /Do not invent values/);
  assert.match(prompt.general_prompt, /Marketplace pairing rule/);
  assert.match(prompt.general_prompt, /Payment notifications/);
  assert.match(prompt.general_prompt, /prefer תאריך החשבונית/);
  assert.match(prompt.general_prompt, /HTML shells/);
});

test('buildInvoiceDataExtractionPrompt marks missing owner tax ID explicitly', () => {
  const prompt = buildInvoiceDataExtractionPrompt();
  assert.match(prompt.general_prompt, /User\/owner tax ID is not configured/);
  assert.match(prompt.general_prompt, /unknown and set Needs Review/);
});
