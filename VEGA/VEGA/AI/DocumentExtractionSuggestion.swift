import Foundation

// MARK: - Suggestion Model

/// All accounting fields that the AI extraction step can suggest from OCR text.
/// This is a *suggestion only* — it must pass `DocumentExtractionValidator` before
/// any field is written to `DocumentEntity`.
struct DocumentExtractionSuggestion: Codable, Equatable, Sendable {
    var documentType: String?
    var supplierName: String?
    var supplierTaxId: String?
    var customerName: String?
    var customerTaxId: String?
    var invoiceNumber: String?
    var issueDate: Date?
    var subtotalAmountMinor: Int64?
    var vatAmountMinor: Int64?
    var totalAmountMinor: Int64?
    var withholdingTaxAmountMinor: Int64?
    var currency: String?
    var category: String?
    var allocationNumber: String?
    var confidence: Double
    /// Raw JSON string preserved from the AI response — written to `rawLLMJSON`.
    var rawJSON: String?
    /// AI hint for income/expense classification. `nil` means the provider did not opine.
    var isIncomeHint: Bool?
    /// Non-blocking warnings surfaced during extraction (not validation reasons).
    var warnings: [String]

    init(
        documentType: String? = nil,
        supplierName: String? = nil,
        supplierTaxId: String? = nil,
        customerName: String? = nil,
        customerTaxId: String? = nil,
        invoiceNumber: String? = nil,
        issueDate: Date? = nil,
        subtotalAmountMinor: Int64? = nil,
        vatAmountMinor: Int64? = nil,
        totalAmountMinor: Int64? = nil,
        withholdingTaxAmountMinor: Int64? = nil,
        currency: String? = nil,
        category: String? = nil,
        allocationNumber: String? = nil,
        confidence: Double = 0,
        rawJSON: String? = nil,
        isIncomeHint: Bool? = nil,
        warnings: [String] = []
    ) {
        self.documentType = documentType
        self.supplierName = supplierName
        self.supplierTaxId = supplierTaxId
        self.customerName = customerName
        self.customerTaxId = customerTaxId
        self.invoiceNumber = invoiceNumber
        self.issueDate = issueDate
        self.subtotalAmountMinor = subtotalAmountMinor
        self.vatAmountMinor = vatAmountMinor
        self.totalAmountMinor = totalAmountMinor
        self.withholdingTaxAmountMinor = withholdingTaxAmountMinor
        self.currency = currency
        self.category = category
        self.allocationNumber = allocationNumber
        self.confidence = confidence
        self.rawJSON = rawJSON
        self.isIncomeHint = isIncomeHint
        self.warnings = warnings
    }
}

// MARK: - Context passed to providers

/// Lightweight context about the source document — no raw bytes.
struct DocumentFileContext: Sendable {
    var isIncomeHint: Bool?
    var sourceType: String?

    static let unknown = DocumentFileContext()
}

// MARK: - Provider Protocol

/// Abstraction for the AI/rule-based extraction step.
/// Output is a *suggestion* — never written directly to `DocumentEntity`.
///
/// Rule: AI suggests. Deterministic code validates. User confirms.
protocol DocumentFieldExtractionProvider: Sendable {
    func extractFields(
        from ocrText: String,
        fileContext: DocumentFileContext
    ) async throws -> DocumentExtractionSuggestion
}

// MARK: - Rule-based (fallback) implementation

/// Regex-only extraction with no AI call. Always available regardless of iOS version.
struct FallbackRuleBasedExtractionProvider: DocumentFieldExtractionProvider {
    func extractFields(
        from ocrText: String,
        fileContext: DocumentFileContext
    ) async throws -> DocumentExtractionSuggestion {
        let fields = InvoiceFieldExtractor.parseFields(from: ocrText)
        let issueDate = Self.parseDate(fields.issuedAt)

        return DocumentExtractionSuggestion(
            documentType: fields.documentType == "unknown" ? nil : fields.documentType,
            supplierName: fields.issuerName,
            supplierTaxId: fields.issuerTaxId,
            customerName: fields.receiverName,
            customerTaxId: fields.receiverTaxId,
            invoiceNumber: fields.documentNumber,
            issueDate: issueDate,
            subtotalAmountMinor: fields.subtotal.map { Int64($0 * 100) },
            vatAmountMinor: fields.vatAmount.map { Int64($0 * 100) },
            totalAmountMinor: fields.total.map { Int64($0 * 100) },
            withholdingTaxAmountMinor: fields.withholdingTaxAmount.map { Int64($0 * 100) },
            currency: "ILS",
            category: nil,
            allocationNumber: nil,
            confidence: fields.confidence,
            rawJSON: nil,
            warnings: []
        )
    }

    private static func parseDate(_ string: String?) -> Date? {
        guard let string else { return nil }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withFullDate]
        if let date = formatter.date(from: string) { return date }
        let parts = string.split(separator: "-")
        guard parts.count == 3,
              let y = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2]) else { return nil }
        return Calendar.gregorian.date(from: DateComponents(year: y, month: m, day: d))
    }
}

// MARK: - Apple Foundation Models implementation

/// Apple Foundation Models (iOS 26+) with automatic fallback to rule-based on older OS.
struct AppleFoundationModelsExtractionProvider: DocumentFieldExtractionProvider {
    private let foundationModels: FoundationModelsService
    private let fallback: FallbackRuleBasedExtractionProvider

    init(foundationModels: FoundationModelsService = FoundationModelsService()) {
        self.foundationModels = foundationModels
        self.fallback = FallbackRuleBasedExtractionProvider()
    }

    func extractFields(
        from ocrText: String,
        fileContext: DocumentFileContext
    ) async throws -> DocumentExtractionSuggestion {
        let base = try await fallback.extractFields(from: ocrText, fileContext: fileContext)

        guard let llmFields = try? await foundationModels.extractFields(from: ocrText) else {
            return base
        }

        // Layer LLM fields over the regex baseline; preserve regex values when LLM is nil.
        var merged = base
        if let name = llmFields.supplierName { merged.supplierName = name }
        if let cat = llmFields.category { merged.category = cat }
        if let isIncome = llmFields.isIncome {
            merged.isIncomeHint = isIncome
        }
        if let subtotal = llmFields.amount {
            merged.subtotalAmountMinor = Int64(subtotal * 100)
        }
        if let vat = llmFields.vatAmount {
            merged.vatAmountMinor = Int64(vat * 100)
        }
        if let dateStr = llmFields.issueDate, let date = Self.parseDate(dateStr) {
            merged.issueDate = date
        }
        merged.confidence = max(base.confidence, llmFields.confidence)

        // Serialize LLM output for audit trail.
        if let data = try? JSONEncoder().encode(llmFields.asDict()),
           let json = String(data: data, encoding: .utf8) {
            merged.rawJSON = json
        }

        return merged
    }

    private static func parseDate(_ string: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withFullDate]
        return formatter.date(from: string)
    }
}

// MARK: - Mock implementation (for unit tests only)

/// Deterministic extraction provider for unit tests.
/// Never calls Apple AI or network.
final class MockDocumentFieldExtractionProvider: DocumentFieldExtractionProvider, @unchecked Sendable {
    var stubbedResult: DocumentExtractionSuggestion
    var shouldThrow: Bool = false
    private(set) var callCount = 0

    init(result: DocumentExtractionSuggestion = DocumentExtractionSuggestion(confidence: 0.9)) {
        self.stubbedResult = result
    }

    func extractFields(
        from ocrText: String,
        fileContext: DocumentFileContext
    ) async throws -> DocumentExtractionSuggestion {
        callCount += 1
        if shouldThrow { throw MockExtractionError.stubbed }
        return stubbedResult
    }
}

enum MockExtractionError: LocalizedError {
    case stubbed
    var errorDescription: String? { "Mock extraction error" }
}

// MARK: - ExtractionFields serialization helper

private extension ExtractionFields {
    func asDict() -> [String: String] {
        var d: [String: String] = [:]
        if let v = supplierName { d["supplierName"] = v }
        if let v = issueDate { d["issueDate"] = v }
        if let v = category { d["category"] = v }
        if let v = amount { d["amount"] = String(v) }
        if let v = vatAmount { d["vatAmount"] = String(v) }
        d["confidence"] = String(confidence)
        return d
    }
}
