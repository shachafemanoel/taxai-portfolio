import { InvoicePersistenceService } from '@/lib/invoice-processing/invoice-persistence-service';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  PersistedRecordInfo,
  StoredFileReference,
  ValidationResult,
  PersistUploadedRecordParams,
} from '@/lib/invoice-processing/types';

export type InvoicePersistenceLike = Pick<InvoicePersistenceService, 'persist'>;

/**
 * יוצר רשומת **Invoice** (הכנסה) או **Expense** (הוצאה) בדאטהבייס (Prisma או Firebase לפי `APP_DATA_SOURCE`).
 * זו נקודת הכניסה המרכזית לרישום עסקה אחרי סריקת מסמך.
 *
 * ## שרשרת מלאה — ייבוא קובץ (PDF / תמונה)
 *
 * 1. **לקוח** — `UploadInvoice` → `POST /api/upload` עם `file` + `type`, או עם `scanJobId` + שדות ידניים / `forceSave`.
 * 2. **אימות** — `buildUploadRequest` (משתמש, קובץ או המשך job).
 * 3. **רקע** — `UploadScanOrchestrator.start` + `after()` מפעילים `processInitializedUpload`.
 * 4. **הכנת קובץ** — `UploadService.validateAndPrepare` (סוג MIME, buffer, checksum).
 * 5. **מניעת race** — חיפוש `scanJob` לפי checksum פעיל.
 * 6. **אחסון קובץ** — `StorageService.storeUpload` (Google Drive אם יש `accessToken`, אחרת אחסון חלופי).
 * 7. **חילוץ טקסט/שדות** — `PrimaryInvoiceExtractionService` (+ Gemini / OpenAI fallback לפי איכות).
 * 8. **נרמול** — `InvoiceNormalizationService.normalize` → `NormalizedInvoice` (המבנה שהמודלים “מזינים” לשכבה העסקית).
 * 9. **סיווג** — `resolveRecordKind` (invoice מול expense לפי בחירת UI והקשר בעלים).
 * 10. **ולידציה** — `InvoiceValidationService.validate`.
 * 11. **שערים לפני DB** — אם חסרים שדות → `needs_input`; אם כפילות וללא `forceSave` → `duplicate`; אם נדחה → `rejected` — **במקרים אלה לא קוראים ל-`persistUploadedRecord`**.
 * 12. **רישום** — קריאה לפונקציה זו; אחריה עדכון `scanJob` עם `linkedRecordId` וסטטוס סופי.
 *
 * @param persistence הזרקה לבדיקות — ברירת מחדל `InvoicePersistenceService` חדש.
 */
export async function persistUploadedRecord(
  params: PersistUploadedRecordParams,
  persistence: InvoicePersistenceLike = new InvoicePersistenceService(),
): Promise<PersistedRecordInfo> {
  return persistence.persist(params);
}
