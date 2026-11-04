import { after } from 'next/server';
import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import type { ScanJobSource, UploadRequest } from '@/lib/invoice-processing/types';

export interface ProcessDocumentInput {
  source: 'gmail' | 'upload' | 'camera';
  file: File;
  userId: string;
  sessionId?: string;
  accessToken?: string;
  userName?: string | null;
}

function sourceToScanJobSource(source: ProcessDocumentInput['source']): ScanJobSource {
  if (source === 'camera') return 'telegram';
  return source;
}

export async function processDocument(input: ProcessDocumentInput) {
  const orchestrator = createUploadScanOrchestrator({
    scheduleBackground: (fn) => {
      after(() => fn());
    },
  });

  const request: UploadRequest = {
    type: 'auto',
    file: input.file,
    source: sourceToScanJobSource(input.source),
    taxSessionId: input.sessionId,
    overrides: {},
    context: {
      userId: input.userId,
      accessToken: input.accessToken,
      userName: input.userName,
    },
  };

  return orchestrator.start(request);
}
