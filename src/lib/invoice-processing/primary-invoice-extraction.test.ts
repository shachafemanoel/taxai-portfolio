import test from 'node:test';
import assert from 'node:assert/strict';
import { InvoiceDataExtractionError } from '@/lib/invoice-data-extraction/client';
import { OcrProviderError } from '@/lib/invoice-processing/errors';
import { PrimaryInvoiceExtractionService } from '@/lib/invoice-processing/primary-invoice-extraction';

test('PrimaryInvoiceExtractionService returns genkit payload in canonical raw result shape', async () => {
  const mockFlow = async () => ({
    documentType: 'invoice',
    senderName: 'Genkit Supplier',
    totalAmount: 118,
    vat: 18,
    amount: 100,
    currency: 'ILS',
    date: '2025-01-01',
    isIncome: false,
  });

  const service = new PrimaryInvoiceExtractionService(mockFlow as any);

  const result = await service.extract({
    buffer: Buffer.from('invoice'),
    mimeType: 'application/pdf',
    fileName: 'invoice.pdf',
    sourceFileUrl: 'https://storage.example/invoice.pdf',
  });

  assert.equal(result.provider, 'genkit_multimodal');
  assert.equal(result.detectedDocumentType, 'invoice');
  assert.equal(result.extractedFields?.senderName, 'Genkit Supplier');
  assert.equal(result.extractedFields?.totalAmount, 118);
  assert.equal(result.sourceFileUrl, 'https://storage.example/invoice.pdf');
});

test('PrimaryInvoiceExtractionService handles flow failures', async () => {
  const mockFlow = async () => {
    throw new Error('Genkit temporary failure');
  };

  const service = new PrimaryInvoiceExtractionService(mockFlow as any);

  await assert.rejects(
    async () => {
      await service.extract({
        buffer: Buffer.from('receipt'),
        mimeType: 'image/jpeg',
        fileName: 'receipt.jpg',
      });
    },
    {
      name: 'OcrProviderError',
      message: 'Genkit temporary failure',
    }
  );
});

test('PrimaryInvoiceExtractionService uses InvoiceDataExtraction when requested and configured', async () => {
  let flowCalled = false;
  const mockFlow = async () => {
    flowCalled = true;
    return {};
  };
  const output = [{ 'Total Amount': '1,180.00', 'Withholding Tax Amount': '50.00' }];
  const mockClient = {
    async extractFiles() {
      return {
        uploadSessionId: 'sess_1',
        extractionId: 'ext_1',
        pollResult: { success: true, status: 'completed' as const, extraction_id: 'ext_1' },
        output,
      };
    },
  };

  const service = new PrimaryInvoiceExtractionService(mockFlow as any, {
    invoiceDataExtractionClient: mockClient,
    config: {
      invoiceDataExtractionApiKey: 'secret',
      invoiceDataExtractionApiBaseUrl: 'https://api.invoicedataextraction.com/v1',
      invoiceDataExtractionPollIntervalMs: 5000,
      invoiceExtractionProvider: 'invoice_data_extraction',
      ocrProviderStrategy: 'gemini',
    } as any,
  });

  const result = await service.extract({
    buffer: Buffer.from('invoice'),
    mimeType: 'application/pdf',
    fileName: 'invoice.pdf',
    ownerTaxId: '123456789',
  });

  assert.equal(flowCalled, false);
  assert.equal(result.provider, 'invoice_data_extraction');
  assert.equal(result.rawJson, output);
  assert.equal(result.extractedFields?.total_amount, 1180);
  assert.equal(result.extractedFields?.withholding_tax, 50);
});

test('PrimaryInvoiceExtractionService falls back to Genkit when InvoiceDataExtraction key is missing', async () => {
  let flowCalled = false;
  const mockFlow = async () => {
    flowCalled = true;
    return {
      documentType: 'receipt',
      senderName: 'Fallback Supplier',
      totalAmount: 25,
    };
  };

  const service = new PrimaryInvoiceExtractionService(mockFlow as any, {
    config: {
      invoiceDataExtractionApiBaseUrl: 'https://api.invoicedataextraction.com/v1',
      invoiceDataExtractionPollIntervalMs: 5000,
      invoiceExtractionProvider: 'invoice_data_extraction',
      ocrProviderStrategy: 'gemini',
    } as any,
  });

  const result = await service.extract({
    buffer: Buffer.from('receipt'),
    mimeType: 'image/png',
    fileName: 'receipt.png',
  });

  assert.equal(flowCalled, true);
  assert.equal(result.provider, 'genkit_multimodal');
  assert.equal(result.extractedFields?.senderName, 'Fallback Supplier');
});

test('PrimaryInvoiceExtractionService falls back to Genkit when InvoiceDataExtraction is unavailable', async () => {
  let flowCalled = false;
  const mockFlow = async () => {
    flowCalled = true;
    return {
      documentType: 'invoice',
      senderName: 'Gemini Fallback Supplier',
      totalAmount: 42,
    };
  };
  const mockClient = {
    async extractFiles() {
      throw new InvoiceDataExtractionError(
        'Not enough credits for this upload session',
        'INSUFFICIENT_CREDITS',
        402,
        false,
      );
    },
  };

  const service = new PrimaryInvoiceExtractionService(mockFlow as any, {
    invoiceDataExtractionClient: mockClient,
    config: {
      invoiceDataExtractionApiKey: 'secret',
      invoiceDataExtractionApiBaseUrl: 'https://api.invoicedataextraction.com/v1',
      invoiceDataExtractionPollIntervalMs: 5000,
      invoiceExtractionProvider: 'invoice_data_extraction',
      ocrProviderStrategy: 'gemini',
    } as any,
  });

  const result = await service.extract({
    buffer: Buffer.from('invoice'),
    mimeType: 'application/pdf',
    fileName: 'invoice.pdf',
  });

  assert.equal(flowCalled, true);
  assert.equal(result.provider, 'genkit_multimodal');
  assert.equal(result.extractedFields?.senderName, 'Gemini Fallback Supplier');
  assert.equal(result.extractedFields?.totalAmount, 42);
});
