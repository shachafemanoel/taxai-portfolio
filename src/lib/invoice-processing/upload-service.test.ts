import test from 'node:test';
import assert from 'node:assert/strict';
import { UploadService } from '@/lib/invoice-processing/upload-service';
import { UploadValidationError } from '@/lib/invoice-processing/errors';

test('UploadService accepts supported PDF uploads and normalizes file metadata', async () => {
  const service = new UploadService();
  const file = new File([Buffer.from('invoice-pdf')], 'My Invoice 2026.PDF', {
    type: 'application/pdf',
  });

  const prepared = await service.validateAndPrepare(file);

  assert.equal(prepared.mimeType, 'application/pdf');
  assert.equal(prepared.originalFileName, 'My Invoice 2026.PDF');
  assert.equal(prepared.extension, 'pdf');
  assert.match(prepared.normalizedFileName, /^my-invoice-2026-[a-f0-9]{12}\.pdf$/);
  assert.equal(prepared.size, file.size);
  assert.equal(prepared.checksum.length, 64);
});

test('UploadService rejects unsupported mime types', async () => {
  const service = new UploadService();
  const file = new File([Buffer.from('not-supported')], 'notes.txt', {
    type: 'text/plain',
  });

  await assert.rejects(
    service.validateAndPrepare(file),
    (error: unknown) =>
      error instanceof UploadValidationError &&
      error.message === 'Only PDF, JPEG, and PNG files are supported',
  );
});

test('UploadService rejects files larger than 10 MB', async () => {
  const service = new UploadService();
  const file = new File([Buffer.alloc(10 * 1024 * 1024 + 1)], 'large.pdf', {
    type: 'application/pdf',
  });

  await assert.rejects(
    service.validateAndPrepare(file),
    (error: unknown) =>
      error instanceof UploadValidationError &&
      error.message === 'The uploaded file exceeds the 10 MB limit',
  );
});
