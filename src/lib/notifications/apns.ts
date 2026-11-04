import * as crypto from 'crypto';
import * as http2 from 'http2';
import { Buffer } from 'node:buffer';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import type { ScanJobRecord, ScanJobStatus } from '@/lib/invoice-processing/types';

type PushDeviceRecord = {
  token: string;
  platform?: string;
  provider?: string;
};

type ApnsPayload = {
  aps: {
    alert: {
      title: string;
      body: string;
    };
    sound: string;
  };
  target: 'review_queue' | 'document';
  scanJobId: string;
  status: ScanJobStatus;
  linkedRecordType?: string;
  linkedRecordId?: string;
};

const PUSHABLE_SCAN_STATUSES = new Set<ScanJobStatus>([
  'approved',
  'needs_review',
  'rejected',
  'failed',
  'transient_failure',
]);

function base64Url(input: Buffer | string) {
  return Buffer.from(input).toString('base64url');
}

function getApnsConfig() {
  const privateKey = process.env.APNS_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APNS_TEAM_ID;
  const bundleId = process.env.APNS_BUNDLE_ID;
  const environment = process.env.APNS_ENV === 'sandbox' ? 'sandbox' : 'production';

  if (!privateKey || !keyId || !teamId || !bundleId) {
    return null;
  }

  return {
    privateKey,
    keyId,
    teamId,
    bundleId,
    host: environment === 'sandbox' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com',
  };
}

function createProviderToken(config: NonNullable<ReturnType<typeof getApnsConfig>>) {
  const header = base64Url(JSON.stringify({ alg: 'ES256', kid: config.keyId }));
  const claims = base64Url(JSON.stringify({ iss: config.teamId, iat: Math.floor(Date.now() / 1000) }));
  const signingInput = `${header}.${claims}`;
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: config.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64Url(signature)}`;
}

function normalizeDevices(value: unknown): PushDeviceRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as Record<string, unknown>;
    const token = typeof record.token === 'string' ? record.token.trim() : '';
    if (!token) return [];
    return [{
      token,
      platform: typeof record.platform === 'string' ? record.platform : undefined,
      provider: typeof record.provider === 'string' ? record.provider : undefined,
    }];
  });
}

function notificationText(job: ScanJobRecord) {
  switch (job.status) {
    case 'approved':
      return {
        title: 'מאזן',
        body: 'המסמך עובד ונשמר.',
        target: 'document' as const,
      };
    case 'needs_review':
      return {
        title: 'מאזן',
        body: 'המסמך עובד וממתין לבדיקה.',
        target: 'review_queue' as const,
      };
    case 'rejected':
      return {
        title: 'מאזן',
        body: 'המסמך נדחה וממתין לבדיקה.',
        target: 'review_queue' as const,
      };
    case 'transient_failure':
      return {
        title: 'מאזן',
        body: 'עיבוד המסמך נכשל זמנית. אפשר לנסות שוב.',
        target: 'review_queue' as const,
      };
    default:
      return {
        title: 'מאזן',
        body: 'עיבוד המסמך נכשל.',
        target: 'review_queue' as const,
      };
  }
}

function sendApnsPush(params: {
  token: string;
  payload: ApnsPayload;
  config: NonNullable<ReturnType<typeof getApnsConfig>>;
}) {
  const providerToken = createProviderToken(params.config);
  const body = JSON.stringify(params.payload);

  return new Promise<void>((resolve, reject) => {
    const client = http2.connect(params.config.host);
    const timeout = setTimeout(() => {
      client.close();
      reject(new Error('APNs request timed out'));
    }, 5000);

    client.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    const request = client.request({
      ':method': 'POST',
      ':path': `/3/device/${params.token}`,
      authorization: `bearer ${providerToken}`,
      'apns-topic': params.config.bundleId,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
    });

    let statusCode = 0;
    let responseBody = '';

    request.setEncoding('utf8');
    request.on('response', (headers) => {
      statusCode = Number(headers[':status'] || 0);
    });
    request.on('data', (chunk) => {
      responseBody += chunk;
    });
    request.on('end', () => {
      clearTimeout(timeout);
      client.close();
      if (statusCode >= 200 && statusCode < 300) {
        resolve();
      } else {
        reject(new Error(`APNs rejected push (${statusCode}): ${responseBody}`));
      }
    });
    request.on('error', (error) => {
      clearTimeout(timeout);
      client.close();
      reject(error);
    });
    request.end(body);
  });
}

export async function notifyScanJobStatus(job: ScanJobRecord) {
  if (!PUSHABLE_SCAN_STATUSES.has(job.status)) {
    return;
  }

  const config = getApnsConfig();
  if (!config) {
    return;
  }

  const settings = (await getSettingsFirebase(job.userId)) as Record<string, unknown> | null;
  const devices = normalizeDevices(settings?.mobilePushDevices).filter(
    (device) => (device.platform || 'ios') === 'ios' && (device.provider || 'apns') === 'apns',
  );

  if (devices.length === 0) {
    return;
  }

  const text = notificationText(job);
  const payload: ApnsPayload = {
    aps: {
      alert: {
        title: text.title,
        body: text.body,
      },
      sound: 'default',
    },
    target: text.target,
    scanJobId: job.id,
    status: job.status,
    linkedRecordType: job.linkedRecordType || undefined,
    linkedRecordId: job.linkedRecordId || undefined,
  };

  const results = await Promise.allSettled(
    devices.map((device) => sendApnsPush({ token: device.token, payload, config })),
  );
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length > 0) {
    console.warn(`[apns] ${failures.length}/${devices.length} scan-job push notifications failed`, {
      userId: job.userId,
      scanJobId: job.id,
    });
  }
}
