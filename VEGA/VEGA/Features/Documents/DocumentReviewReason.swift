import Foundation

/// Maps backend review-reason codes (and client validation codes) to natural Hebrew text.
/// Backend codes originate from `src/lib/review-queue/validation.ts` and
/// `src/lib/invoice-processing/invoice-validation-service.ts`.
enum DocumentReviewReason {
    /// Hebrew explanation for a single reason code. Unknown codes are passed through
    /// (already-Hebrew backend messages render as-is rather than showing a raw key).
    static func hebrew(_ code: String) -> String {
        switch code {
        case "missing_invoice_number":      return "חסר מספר מסמך / אסמכתא"
        case "missing_allocation_number":   return "חסר מספר הקצאה (נדרש מעל ₪25,000)"
        case "missing_total_amount", "missing_total":
            return "חסר סכום כולל"
        case "missing_document_date":       return "חסר תאריך מסמך"
        case "missing_counterparty":        return "חסר שם ספק / לקוח"
        case "missing_supplier_tax_id":     return "חסר ח.פ / מספר עוסק של הספק"
        case "negative_amount":             return "סכום שלילי"
        case "totals_mismatch", "vat_total_mismatch":
            return "הסכומים אינם מתאזנים (לפני מע״מ + מע״מ ≠ סה״כ)"
        case "invalid_vat_rate":            return "שיעור המע״מ חריג"
        case "invalid_tax_id":              return "מספר עוסק / ח.פ אינו תקין"
        case "invalid_document_date":       return "תאריך המסמך אינו תקין"
        case "date_in_future":              return "תאריך המסמך עתידי"
        case "date_too_old":                return "תאריך המסמך ישן מאוד"
        case "unsupported_currency":        return "מטבע לא נתמך"
        case "unsupported_document_type":   return "סוג מסמך לא נתמך"
        case "low_ocr_confidence", "low_post_process_confidence":
            return "רמת ודאות נמוכה בזיהוי — מומלץ לבדוק"
        case "low_confidence":              return "רמת ודאות נמוכה — מומלץ לבדוק"
        case "unrealistic_amount":          return "סכום חריג — מומלץ לבדוק"
        // VAT-session / reconciliation codes (formerly VATSessionView.localizedReason)
        case "missing_tax_id":              return "חסר ח.פ / מספר עוסק"
        case "vat_mismatch":                return "אי-התאמה בחישוב המע״מ"
        case "duplicate_suspected":         return "חשד לכפילות"
        case "missing_exchange_rate":       return "מטבע חוץ ללא שער המרה"
        case "missing_source_file":         return "קובץ המקור חסר"
        case "unlinked_credit_note":        return "חשבונית זיכוי שאינה מקושרת"
        case "foreign_currency":            return "עסקה במטבע חוץ"
        case "osek_patur":                  return "עוסק פטור — ללא מע״מ"
        case "not_accounting_document":     return "אינו מסמך חשבונאי"
        case "personal_expense":            return "סומן כהוצאה אישית / לא עסקית"
        case "uncertain_classification":    return "סיווג הכנסה/הוצאה לא ודאי"
        case "needs_review":                return "ממתין לבדיקה"
        default:
            // Backend sometimes sends a pre-translated Hebrew sentence; show it as-is.
            return code
        }
    }

    /// Convenience for mapping a list of codes.
    static func hebrew(_ codes: [String]) -> [String] {
        codes.map(hebrew)
    }
}
