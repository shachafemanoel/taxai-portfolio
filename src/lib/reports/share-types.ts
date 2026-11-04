export interface ReportShare {
  token: string;
  snapshot_id: string;
  period: string;
  created_at: string;
  expires_at: string;
  revoked: boolean;
  accountant_email: string | null;
  access_count: number;
}
