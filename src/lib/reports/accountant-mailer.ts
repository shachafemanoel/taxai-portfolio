import nodemailer from 'nodemailer';
import {
  buildAccountantPackageFiles,
  type AccountantPackageFormat,
} from '@/features/exports/export-service';
import { getPublicAppUrlOrDevDefault } from '@/lib/env/public-firebase-env';
import {
  getSmtpFrom,
  getSmtpHost,
  getSmtpPass,
  getSmtpPort,
  getSmtpSecure,
  getSmtpUser,
} from '@/lib/env/server-app-hosting-env';

export interface SendAccountantPackageInput {
  token: string;
  accountant_email: string;
  period: string;
  formats: AccountantPackageFormat[];
}

export class EmailNotConfiguredError extends Error {
  readonly status = 503;
  readonly code = 'email_not_configured';

  constructor() {
    super('SMTP email is not configured');
    this.name = 'EmailNotConfiguredError';
  }
}

function assertEmailConfigured() {
  const host = getSmtpHost();
  const user = getSmtpUser();
  const pass = getSmtpPass();
  const from = getSmtpFrom();

  if (!host || !user || !pass || !from) {
    throw new EmailNotConfiguredError();
  }

  return { host, user, pass, from };
}

export async function sendAccountantPackage(
  userId: string,
  input: SendAccountantPackageInput,
): Promise<void> {
  const smtp = assertEmailConfigured();
  const files = await buildAccountantPackageFiles(userId, {
    period: input.period,
    formats: input.formats,
  });
  const shareUrl = `${getPublicAppUrlOrDevDefault()}/report/${input.token}`;

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: getSmtpPort(),
    secure: getSmtpSecure(),
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  await transporter.sendMail({
    from: smtp.from,
    to: input.accountant_email,
    subject: `TaxAI VAT package - ${input.period}`,
    text: [
      `VAT report package for ${input.period}`,
      '',
      `Share link: ${shareUrl}`,
      '',
      'CSV, JSON, and PDF package files are attached.',
    ].join('\n'),
    attachments: files.map((file) => ({
      filename: file.filename,
      content: file.content,
      contentType: file.contentType,
    })),
  });
}
