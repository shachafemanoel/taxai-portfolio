import Foundation
import PDFKit
import UIKit
import Vision

// MARK: - Extracted Fields

/// All invoice fields that can be detected on-device from a scanned document.
struct ExtractedInvoiceFields: Sendable {
    var issuerName: String?
    var issuerTaxId: String?
    var receiverName: String?
    var receiverTaxId: String?
    var documentNumber: String?
    var relatedDocumentNumber: String?
    var issuedAt: String?           // ISO-8601 date string YYYY-MM-DD
    var subtotal: Double?
    var vatRate: Double?
    var vatAmount: Double?
    var total: Double?
    var currency: String = "ILS"
    var withholdingTaxRate: Double?
    var withholdingTaxAmount: Double?
    var netPayment: Double?
    var documentType: String        // income_invoice / expense_invoice / payment_report / receipt / unknown
    var confidence: Double
    var rawText: String

    static let empty = ExtractedInvoiceFields(documentType: "unknown", confidence: 0, rawText: "")
}

// MARK: - Extractor

/// On-device invoice field extraction using Vision OCR + regex.
/// Supports both PDF data and UIImage arrays. Runs fully off the main thread.
actor InvoiceFieldExtractor {

    private let ocr: OCRService

    init(ocr: OCRService = OCRService()) {
        self.ocr = ocr
    }

    // MARK: - Public API

    /// Extract fields from a raw PDF Data object (e.g. a Gmail attachment).
    func extract(from pdfData: Data) async throws -> ExtractedInvoiceFields {
        let images = try Self.renderPDFPages(pdfData)
        guard !images.isEmpty else { throw FieldExtractorError.emptyDocument }
        return try await extract(from: images)
    }

    /// Extract fields from pre-rendered page images.
    func extract(from images: [UIImage]) async throws -> ExtractedInvoiceFields {
        let ocrResults = try await ocr.recognizePages(images)
        let rawText = OCRService.joinPages(ocrResults)
        return Self.parseFields(from: rawText)
    }

    // MARK: - PDF Rendering

    static func renderPDFPages(_ data: Data) throws -> [UIImage] {
        guard let document = PDFDocument(data: data) else {
            throw FieldExtractorError.invalidPDF
        }
        let scale: CGFloat = 2.0   // 2× for higher OCR accuracy
        return (0..<document.pageCount).compactMap { index in
            guard let page = document.page(at: index) else { return nil }
            let bounds = page.bounds(for: .mediaBox)
            let size = CGSize(width: bounds.width * scale, height: bounds.height * scale)
            let renderer = UIGraphicsImageRenderer(size: size)
            return renderer.image { ctx in
                ctx.cgContext.setFillColor(UIColor.white.cgColor)
                ctx.cgContext.fill(CGRect(origin: .zero, size: size))
                ctx.cgContext.scaleBy(x: scale, y: scale)
                page.draw(with: .mediaBox, to: ctx.cgContext)
            }
        }
    }

    // MARK: - Field Parsing

    // swiftlint:disable function_body_length
    static func parseFields(from text: String) -> ExtractedInvoiceFields {
        var fields = ExtractedInvoiceFields(documentType: "unknown", confidence: 0, rawText: text)

        // --- Document type ---
        fields.documentType = detectDocumentType(text)

        // --- Tax IDs (9 digits, preceded by tax ID labels) ---
        let taxIds = extractTaxIds(from: text)
        if taxIds.count >= 1 { fields.issuerTaxId = taxIds[0] }
        if taxIds.count >= 2 { fields.receiverTaxId = taxIds[1] }

        // --- Document number ---
        fields.documentNumber = firstMatch(in: text, pattern: #"(?:מספר\s+(?:חשבונית|מסמך|קבלה)?|חשבונית\s+מס['"]?\s*(?:מספר)?)[:\s]*(\d{4,12})"#)
            ?? firstMatch(in: text, pattern: #"(?i)(?:invoice|doc(?:ument)?)[\s#:]*(?:no\.?|number)?\s*[#:]?\s*(\d{4,12})"#)

        // --- Related document number (payment report references original invoice) ---
        fields.relatedDocumentNumber = firstMatch(in: text, pattern: #"(?:מסמך\s+קשור|חשבונית\s+מקורית|לחשבונית)[:\s]*(\d{4,12})"#)

        // --- Issued date ---
        fields.issuedAt = extractDate(from: text)

        // --- Amounts ---
        let amounts = extractAmounts(from: text)

        // Subtotal (before VAT)
        fields.subtotal = amounts.subtotal

        // VAT rate + amount
        fields.vatRate  = amounts.vatRate
        fields.vatAmount = amounts.vatAmount

        // Total
        fields.total = amounts.total

        // Withholding
        fields.withholdingTaxRate   = amounts.withholdingRate
        fields.withholdingTaxAmount = amounts.withholdingAmount
        fields.netPayment           = amounts.netPayment

        // --- Derive missing subtotal from total - vatAmount ---
        if fields.subtotal == nil, let t = fields.total, let v = fields.vatAmount {
            fields.subtotal = round((t - v) * 100) / 100
        }

        // --- Issuer / receiver names ---
        fields.issuerName   = extractIssuerName(from: text)
        fields.receiverName = extractReceiverName(from: text)

        // --- Confidence ---
        fields.confidence = computeConfidence(fields)

        return fields
    }
    // swiftlint:enable function_body_length

    // MARK: - Document Type Detection

    private static func detectDocumentType(_ text: String) -> String {
        let paymentPatterns = ["דוח על תשלומים", "ניכוי במקור", "ניכוי מס במקור",
                               "אישור ניכוי מס", "withholding tax", "withholding certificate"]
        if paymentPatterns.contains(where: { text.contains($0) }) { return "payment_report" }

        let receiptKeywords = ["קבלה", "receipt", "תקבול"]
        let invoiceKeywords = ["חשבונית", "invoice"]
        let hasReceipt  = receiptKeywords.contains(where: { text.lowercased().contains($0.lowercased()) })
        let hasInvoice  = invoiceKeywords.contains(where: { text.lowercased().contains($0.lowercased()) })
        if hasReceipt && !hasInvoice { return "receipt" }

        if hasInvoice { return "income_invoice" }   // refined later by tax ID match
        return "unknown"
    }

    // MARK: - Tax ID Extraction

    private static func extractTaxIds(from text: String) -> [String] {
        // Look for 9-digit numbers after known tax ID labels
        let labelPattern = #"(?:מס'?\s*עוסק|עוסק\s*מורשה|ח\.?פ\.?|ע\.?מ\.?|מספר\s*עוסק|VAT\s*(?:No|Number|ID)?)[:\s]*(\d{9})"#
        var found: [String] = []
        allMatches(in: text, pattern: labelPattern, group: 1).forEach { id in
            if !found.contains(id) { found.append(id) }
        }
        // Fallback: any 9-digit standalone number (if we don't have two yet)
        if found.count < 2 {
            let fallback = allMatches(in: text, pattern: #"(?<!\d)(\d{9})(?!\d)"#, group: 1)
            for id in fallback where !found.contains(id) {
                found.append(id)
                if found.count == 2 { break }
            }
        }
        return found
    }

    // MARK: - Date Extraction

    private static func extractDate(from text: String) -> String? {
        // DD/MM/YYYY
        if let match = firstMatch(in: text, pattern: #"(\d{1,2})[/\.\-](\d{1,2})[/\.\-](\d{4})"#,
                                   groups: 3) {
            let (d, m, y) = (match[0], match[1], match[2])
            return "\(y)-\(m.count == 1 ? "0\(m)" : m)-\(d.count == 1 ? "0\(d)" : d)"
        }
        // YYYY-MM-DD
        if let iso = firstMatch(in: text, pattern: #"(\d{4})[/\-](\d{2})[/\-](\d{2})"#) {
            return iso
        }
        return nil
    }

    // MARK: - Amount Extraction

    private struct AmountBundle {
        var subtotal: Double?
        var vatRate: Double?
        var vatAmount: Double?
        var total: Double?
        var withholdingRate: Double?
        var withholdingAmount: Double?
        var netPayment: Double?
    }

    private static func extractAmounts(from text: String) -> AmountBundle {
        var b = AmountBundle()

        // VAT rate: מע"מ 17% or מע"מ (18%)
        if let rateStr = firstMatch(in: text, pattern: #"מע[""\"']?מ\s*\(?(\d+(?:\.\d+)?)\s*%"#) {
            b.vatRate = Double(rateStr)
        }

        // Subtotal before VAT: "לפני מע"מ" or "סכום לפני" followed by amount
        b.subtotal = amount(after: #"(?:לפני\s+מע[""\"']?מ|סכום\s+לפני\s+מע[""\"']?מ)[:\s]*"#, in: text)

        // VAT amount: מע"מ ... {amount}  (the number after the rate if both on same line)
        b.vatAmount = amount(after: #"(?:סכום\s+)?מע[""\"']?מ\s*(?:\d+\s*%)?\s*:?\s*"#, in: text)

        // Total: "סה"כ לתשלום" / "סה"כ" / "total"
        b.total = amount(after: #"(?:סה[""\"']?כ\s*(?:לתשלום|כולל\s+מע[""\"']?מ)?|total)[:\s]*"#,
                         in: text)

        // Withholding rate
        if let r = firstMatch(in: text, pattern: #"ניכוי(?:\s+מס)?\s+במקור\s*\(?(\d+(?:\.\d+)?)\s*%"#) {
            b.withholdingRate = Double(r)
        }

        // Withholding amount
        b.withholdingAmount = amount(after: #"(?:סכום\s+)?ניכוי(?:\s+מס)?\s+במקור[^:]*:\s*"#, in: text)

        // Net payment
        b.netPayment = amount(after: #"(?:לתשלום\s+נטו|סכום\s+לתשלום\s+נטו|net\s+payment)[:\s]*"#,
                              in: text)

        return b
    }

    // MARK: - Name Extraction

    private static func extractIssuerName(from text: String) -> String? {
        // "מוציא החשבונית" / first non-empty line before a tax ID label
        firstMatch(in: text, pattern: #"^(.{3,40})\n.*(?:מס'?\s*עוסק|עוסק\s*מורשה)"#)
        ?? firstMatch(in: text, pattern: #"(?:מוציא|ספק|issuer)[:\s]+(.{3,50})"#)
    }

    private static func extractReceiverName(from text: String) -> String? {
        firstMatch(in: text, pattern: #"(?:לכבוד|לפקודת|נמען)[:\s]+(.{3,50})"#)
        ?? firstMatch(in: text, pattern: #"(?:recipient|bill\s+to)[:\s]+(.{3,50})"#, options: .caseInsensitive)
    }

    // MARK: - Confidence Score

    private static func computeConfidence(_ f: ExtractedInvoiceFields) -> Double {
        var score = 0.0
        if f.documentType != "unknown"       { score += 0.15 }
        if f.documentNumber != nil           { score += 0.15 }
        if f.issuerTaxId != nil              { score += 0.20 }
        if f.total != nil                    { score += 0.20 }
        if f.issuedAt != nil                 { score += 0.10 }
        if f.issuerName != nil               { score += 0.10 }
        if f.vatAmount != nil || f.vatRate != nil { score += 0.10 }
        return min(score, 1.0)
    }

    // MARK: - Regex Helpers

    private static func firstMatch(in text: String, pattern: String,
                                    options: NSRegularExpression.Options = []) -> String? {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: options),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              match.numberOfRanges > 1,
              let range = Range(match.range(at: 1), in: text) else { return nil }
        return String(text[range]).trimmingCharacters(in: .whitespaces)
    }

    /// Returns the last capture group from a pattern with `groups` capture groups.
    private static func firstMatch(in text: String, pattern: String, groups: Int) -> [String]? {
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              match.numberOfRanges > groups else { return nil }
        return (1...groups).compactMap { i -> String? in
            guard let r = Range(match.range(at: i), in: text) else { return nil }
            return String(text[r])
        }
    }

    private static func allMatches(in text: String, pattern: String, group: Int) -> [String] {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let range = NSRange(text.startIndex..., in: text)
        return regex.matches(in: text, range: range).compactMap { match -> String? in
            guard match.numberOfRanges > group,
                  let r = Range(match.range(at: group), in: text) else { return nil }
            return String(text[r])
        }
    }

    /// Extracts the first decimal number following a regex prefix.
    private static func amount(after prefix: String, in text: String) -> Double? {
        let pattern = prefix + #"([\d,]+(?:\.\d{1,2})?)"#
        guard let str = firstMatch(in: text, pattern: pattern) else { return nil }
        let cleaned = str.replacingOccurrences(of: ",", with: "")
        return Double(cleaned)
    }
}

// MARK: - Errors

enum FieldExtractorError: LocalizedError {
    case invalidPDF
    case emptyDocument

    var errorDescription: String? {
        switch self {
        case .invalidPDF:       return "Cannot open PDF — file may be corrupt."
        case .emptyDocument:    return "Document has no renderable pages."
        }
    }
}
