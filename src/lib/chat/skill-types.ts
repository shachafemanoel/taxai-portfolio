export type SkillId =
  | 'upload_document'
  | 'gmail_import'
  | 'vat_report'
  | 'review_queue'
  | 'financial_insights'
  | 'tax_estimate'
  | 'tax_documents'
  | 'open_settings';

export interface SkillChip {
  id: SkillId;
  label: string;
  icon: string;
  description: string;
}
