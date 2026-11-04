import Foundation

/// Presentation helpers shared between the document list, review queue, and detail views —
/// a single source of truth for resolving a local document's source preview and type label.
extension DocumentEntity {
    /// Local source-document preview descriptor (image or PDF file location).
    var sourceThumbnail: SourceThumbnail {
        let docsDir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        if let path = imageLocalPath, let dir = docsDir {
            return .image(dir.appendingPathComponent(path))
        }
        if let path = attachmentLocalPath, let dir = docsDir {
            let url = dir.appendingPathComponent(path)
            return path.lowercased().hasSuffix(".pdf") ? .pdf(url) : .image(url)
        }
        return .none
    }

    /// Hebrew document-type label (e.g. "חשבונית מס", "קבלה").
    var typeLabelHe: String {
        switch documentType {
        case "tax_invoice":         return "חשבונית מס"
        case "receipt":             return "קבלה"
        case "tax_invoice_receipt": return "חשבונית קבלה"
        case "credit_note":         return "זיכוי"
        case "proforma":            return "חשבון עסקה"
        default:                    return isIncome ? "הכנסה" : "הוצאה"
        }
    }
}
