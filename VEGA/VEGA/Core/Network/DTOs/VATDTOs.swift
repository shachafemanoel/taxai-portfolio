import Foundation

// MARK: - 1. VAT Config
// Matches GET /api/vat/config (raw JSON, no mobile envelope)

struct VATConfigDTO: Codable, Sendable {
    let businessType: String        // osek_morsheh | osek_patur | amuta | chevra
    let reportingPeriod: String     // monthly | bimonthly | annual
    let annualTurnover: Double
    let taxId: String
    let businessName: String
    let businessDescription: String?
    let vatRate: Double
    let driveFolderId: String?
    let spreadsheetId: String?
    let expectedDocumentRules: [AnyCodable]?

    enum CodingKeys: String, CodingKey {
        case businessType
        case reportingPeriod
        case annualTurnover
        case taxId
        case businessName
        case businessDescription
        case vatRate
        case driveFolderId
        case spreadsheetId
        case expectedDocumentRules
    }
}

struct VATConfigUpdateRequest: Encodable, Sendable {
    let businessType: String
    let reportingPeriod: String
    let annualTurnover: Double
    let taxId: String
    let businessName: String
    let businessDescription: String?
    let vatRate: Double?
    let driveFolderId: String?
    let spreadsheetId: String?

    enum CodingKeys: String, CodingKey {
        case businessType
        case reportingPeriod
        case annualTurnover
        case taxId
        case businessName
        case businessDescription
        case vatRate
        case driveFolderId
        case spreadsheetId
    }
}

/// Minimal pass-through container for unknown JSON shapes (e.g. expectedDocumentRules).
/// Decoded as a raw JSON string for Sendable compliance; the iOS app does not use this field.
struct AnyCodable: Codable, Sendable {
    /// Raw JSON representation of the value (for debugging; not actively used by the app).
    let rawJSON: String

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let v = try? container.decode(Bool.self) { rawJSON = String(v); return }
        if let v = try? container.decode(Int.self) { rawJSON = String(v); return }
        if let v = try? container.decode(Double.self) { rawJSON = String(v); return }
        if let v = try? container.decode(String.self) { rawJSON = v; return }
        rawJSON = ""
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(rawJSON)
    }
}

// MARK: - 2. VAT Report Response
// Matches GET /api/vat/report?period=X (raw JSON, no mobile envelope)

struct VATReportResponseDTO: Codable, Sendable {
    let report: CanonicalVATReportDTO
    let validation: VATValidationResponseDTO
    let readiness: VATReadinessDTO
    let checklist: [String]
    let formatted: String?

    enum CodingKeys: String, CodingKey {
        case report
        case validation
        case readiness
        case checklist
        case formatted
    }
}

// MARK: - 3. Canonical VAT Report
// Matches VATReport in src/lib/vat/types.ts (Form 874 fields)

struct CanonicalVATReportDTO: Codable, Sendable {
    let period: String
    let totalSalesInclVat: Double    // Field 1
    let zeroRatedSales: Double       // Field 2
    let exemptSales: Double          // Field 3
    let outputVat: Double            // Field 4
    let totalPurchasesInclVat: Double // Field 5
    let inputVatClaimed: Double      // Field 6
    let netVat: Double               // Field 7
    let adjustments: Double          // Field 8
    let amountDue: Double            // Field 9
    let deadline: String?
    let filingStatus: String?        // draft | ready | submitted | paid

    enum CodingKeys: String, CodingKey {
        case period
        case totalSalesInclVat
        case zeroRatedSales
        case exemptSales
        case outputVat
        case totalPurchasesInclVat
        case inputVatClaimed
        case netVat
        case adjustments
        case amountDue
        case deadline
        case filingStatus
    }

    // Computed compatibility shims matching Form 874 field numbers
    var field1: Double { totalSalesInclVat }
    var field2: Double { zeroRatedSales }
    var field3: Double { exemptSales }
    var field4: Double { outputVat }
    var field5: Double { totalPurchasesInclVat }
    var field6: Double { inputVatClaimed }
    var field7: Double { netVat }
    var field8: Double { adjustments }
    var field9: Double { amountDue }
}

// MARK: - 4. VAT Validation Response
// Matches POST /api/vat/report {action:"validate"} and inline in GET report

struct VATValidationResponseDTO: Codable, Sendable {
    let valid: Bool
    let errors: [String]
    let readiness: VATReadinessDTO?

    enum CodingKeys: String, CodingKey {
        case valid
        case errors
        case readiness
    }
}

// MARK: - 5. VAT Submit Response
// Matches POST /api/vat/report {action:"submit"}
// NOTE: SHAAM integration is STUBBED — generates a random confirmation number.
// The submit button is labelled "אישור שרת" (server confirmation), NOT "הגשה לרשם מע"מ".

struct VATSubmitResponseDTO: Codable, Sendable {
    let success: Bool
    let confirmationNumber: String?
    let timestamp: String?
    let error: String?
    let readiness: VATReadinessDTO?

    // Honest stub labeling: shaamStatus is always nil until real SHAAM API is wired
    var shaamStatus: String? { nil }

    enum CodingKeys: String, CodingKey {
        case success
        case confirmationNumber
        case timestamp
        case error
        case readiness
    }
}

// MARK: - 6. VAT Summary DTO
// Matches GET /api/vat/report?action=summary → VATSummary in src/lib/vat/types.ts

struct VATSummaryDTO: Codable, Sendable {
    let period: String
    let totalIncome: Double
    let totalExpenses: Double
    let outputVat: Double
    let inputVat: Double
    let netVat: Double
    let withholdingTax: Double
    let nextDeadline: String?
    let reportingPeriod: String?
    let isDue: Bool
    let blockedInputVat: Double?
    let blockedExpenseCount: Int?
    let claimReadyInputVat: Double?

    enum CodingKeys: String, CodingKey {
        case period
        case totalIncome
        case totalExpenses
        case outputVat
        case inputVat
        case netVat
        case withholdingTax
        case nextDeadline
        case reportingPeriod
        case isDue
        case blockedInputVat
        case blockedExpenseCount
        case claimReadyInputVat
    }
}

// MARK: - 7. VAT Pending Periods DTO
// Matches GET /api/vat/report?action=pending

struct VATPendingPeriodsDTO: Codable, Sendable {
    let periods: [String]

    enum CodingKeys: String, CodingKey {
        case periods
    }
}

// MARK: - 8. VAT Readiness DTO
// Matches VatFilingReadiness in src/lib/vat/types.ts

struct VATReadinessDTO: Codable, Sendable {
    let ready: Bool
    let claimReadyInputVat: Double
    let blockedInputVat: Double
    let blockedExpenseCount: Int
    let complianceIssues: [String]
    let readinessNotes: [String]
    let riskFlags: [String]
    let blockedExpenses: [BlockedExpenseDTO]
    let manualDeadline: String?
    let onlineDeadline: String?
    let detailedPaymentDeadline: String?

    enum CodingKeys: String, CodingKey {
        case ready
        case claimReadyInputVat
        case blockedInputVat
        case blockedExpenseCount
        case complianceIssues
        case readinessNotes
        case riskFlags
        case blockedExpenses
        case manualDeadline
        case onlineDeadline
        case detailedPaymentDeadline
    }
}

// MARK: - 9. Blocked Expense DTO
// Matches VatBlockedExpenseSummary in src/lib/vat/types.ts

struct BlockedExpenseDTO: Codable, Sendable {
    let expenseId: String
    let description: String
    let vat: Double
    /// claimable | needs_review | not_claimable
    let claimEligibility: String
    let reviewReasons: [String]
    let allocationNumberRequired: Bool
    let allocationNumberPresent: Bool

    enum CodingKeys: String, CodingKey {
        case expenseId
        case description
        case vat
        case claimEligibility
        case reviewReasons
        case allocationNumberRequired
        case allocationNumberPresent
    }
}

// MARK: - 10. VAT Insight DTO
// Matches VATInsight in src/lib/vat/types.ts
// Backend returns `message` field, NOT `body`.

struct VATInsightDTO: Codable, Sendable {
    let title: String
    let message: String
    let severity: String?   // info | warning | error
    let category: String?
    let suggestedAction: String?
    let action: String?

    enum CodingKeys: String, CodingKey {
        case title
        case message
        case severity
        case category
        case suggestedAction
        case action
    }
}

// MARK: - POST /api/vat/insights request bodies

struct VATInsightsAnalyzeRequest: Encodable, Sendable {
    let action: String
    let report: CanonicalVATReportDTO

    enum CodingKeys: String, CodingKey {
        case action
        case report
    }
}

struct VATInsightsAskRequest: Encodable, Sendable {
    let action: String
    let question: String
    let context: VATInsightsAskContext?

    enum CodingKeys: String, CodingKey {
        case action
        case question
        case context
    }
}

struct VATInsightsAskContext: Encodable, Sendable {
    let report: CanonicalVATReportDTO?
    let summary: VATSummaryDTO?

    enum CodingKeys: String, CodingKey {
        case report
        case summary
    }
}

struct VATInsightsResponse: Codable, Sendable {
    let insights: [VATInsightDTO]?
    let checklist: [String]?
    let readiness: VATReadinessDTO?
    let answer: String?

    enum CodingKeys: String, CodingKey {
        case insights
        case checklist
        case readiness
        case answer
    }
}

// MARK: - 11. VAT Agent Answer DTO
// Matches POST /api/vat/insights {action:"ask"} → { answer }

struct VATAgentAnswerDTO: Codable, Sendable {
    let answer: String

    enum CodingKeys: String, CodingKey {
        case answer
    }
}

// MARK: - 12. VAT Export Response DTO
// Matches POST /api/vat/export-to-sheet → { success, spreadsheetId }

struct VATExportResponseDTO: Codable, Sendable {
    let success: Bool
    let spreadsheetId: String?
    let error: String?

    enum CodingKeys: String, CodingKey {
        case success
        case spreadsheetId
        case error
    }
}

// MARK: - POST /api/vat/report action request

struct VATReportActionRequest: Encodable, Sendable {
    let period: String
    let adjustments: Double
    let action: String

    enum CodingKeys: String, CodingKey {
        case period
        case adjustments
        case action
    }
}

// MARK: - POST /api/vat/export-to-sheet request

struct VATExportToSheetRequest: Encodable, Sendable {
    let period: String

    enum CodingKeys: String, CodingKey {
        case period
    }
}

// MARK: - Legacy type aliases (for backward compatibility with VATReportView)

/// Legacy name — use VATReportResponseDTO in new code.
typealias VATReportResponse = VATReportResponseDTO
/// Legacy name — use CanonicalVATReportDTO in new code.
typealias VATReportData = CanonicalVATReportDTO
/// Legacy name — use VATReadinessDTO in new code.
typealias VATFilingReadiness = VATReadinessDTO
/// Legacy name — use VATValidationResponseDTO in new code.
typealias VATValidationResult = VATValidationResponseDTO
/// Legacy name — use BlockedExpenseDTO in new code.
typealias VATBlockedExpense = BlockedExpenseDTO
/// Legacy name — use VATPendingPeriodsDTO in new code.
typealias VATPendingPeriodsResponse = VATPendingPeriodsDTO
/// Legacy name — use VATSubmitResponseDTO in new code.
typealias VATSubmitResponse = VATSubmitResponseDTO
/// Legacy name — use VATValidationResponseDTO in new code.
typealias VATValidateResponse = VATValidationResponseDTO
/// Legacy name — use VATInsightDTO in new code.
typealias VATInsightItem = VATInsightDTO

// MARK: - 13. VAT Session DTOs (mobile bi-monthly session endpoints)
// Matches GET /api/mobile/vat/session?period=YYYY-MM/YYYY-MM

struct VatSessionDTO: Decodable, Sendable {
    let period: String
    let periodStart: String?
    let periodEnd: String?
    let incomeTotalIls: Double?
    let expenseTotalIls: Double?
    let outputVatIls: Double?
    let inputVatIls: Double?
    let netVatPayableIls: Double?
    let withholdingTaxIls: Double?
    let transactionCount: Int?
    let reviewCount: Int?
    let lastCalculatedAt: String?
    let transactions: [VatSessionTransactionDTO]?
    let warnings: [VatSessionWarningDTO]?

    enum CodingKeys: String, CodingKey {
        case period
        case periodStart = "period_start"
        case periodEnd = "period_end"
        case incomeTotalIls = "income_total_ils"
        case expenseTotalIls = "expense_total_ils"
        case outputVatIls = "output_vat_ils"
        case inputVatIls = "input_vat_ils"
        case netVatPayableIls = "net_vat_payable_ils"
        case withholdingTaxIls = "withholding_tax_ils"
        case transactionCount = "transaction_count"
        case reviewCount = "review_count"
        case lastCalculatedAt = "last_calculated_at"
        case transactions
        case warnings
    }
}

struct VatSessionTransactionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let transactionType: String?     // "incoming" | "outgoing"
    let documentType: String?        // "tax_invoice" | "receipt" | "tax_invoice_receipt" | "credit_note"
    let supplierName: String?
    let issueDate: String?
    let totalAmountIls: Double?
    let vatAmountIls: Double?
    let allocationNumber: String?
    let storageUrl: String?
    let storagePath: String?
    let currency: String?
    let exchangeRate: Double?
    let originalAmount: Double?
    let vatExemptSupplier: Bool?
    let withholdingTax: Double?
    let needsReview: Bool?
    let reviewReasons: [String]?
    let status: String?
    /// Actual deductible VAT in ILS after applying per-business deduction ratios (expenses only; nil for invoices).
    let deductibleVatIls: Double?
    /// VAT claim eligibility per expense-vat-assessment (expenses only; nil for invoices).
    let claimEligibility: String?
    /// Deduction category (vehicle/meals/office/...) used to group expenses by VAT category.
    let category: String?

    enum CodingKeys: String, CodingKey {
        case id
        case transactionType = "transaction_type"
        case documentType = "document_type"
        case supplierName = "supplier_name"
        case issueDate = "issue_date"
        case totalAmountIls = "total_amount_ils"
        case vatAmountIls = "vat_amount_ils"
        case allocationNumber = "allocation_number"
        case storageUrl = "storage_url"
        case storagePath = "storage_path"
        case currency
        case exchangeRate = "exchange_rate"
        case originalAmount = "original_amount"
        case vatExemptSupplier = "vat_exempt_supplier"
        case withholdingTax = "withholding_tax"
        case needsReview = "needs_review"
        case reviewReasons = "review_reasons"
        case status
        case deductibleVatIls = "deductible_vat_ils"
        case claimEligibility = "claim_eligibility"
        case category
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        transactionType = try c.decodeIfPresent(String.self, forKey: .transactionType)
        documentType = try c.decodeIfPresent(String.self, forKey: .documentType)
        supplierName = try c.decodeIfPresent(String.self, forKey: .supplierName)
        issueDate = try c.decodeIfPresent(String.self, forKey: .issueDate)
        totalAmountIls = try c.decodeIfPresent(Double.self, forKey: .totalAmountIls)
        vatAmountIls = try c.decodeIfPresent(Double.self, forKey: .vatAmountIls)
        allocationNumber = try c.decodeIfPresent(String.self, forKey: .allocationNumber)
        storageUrl = try c.decodeIfPresent(String.self, forKey: .storageUrl)
        storagePath = try c.decodeIfPresent(String.self, forKey: .storagePath)
        currency = try c.decodeIfPresent(String.self, forKey: .currency)
        exchangeRate = try c.decodeIfPresent(Double.self, forKey: .exchangeRate)
        originalAmount = try c.decodeIfPresent(Double.self, forKey: .originalAmount)
        vatExemptSupplier = try c.decodeIfPresent(Bool.self, forKey: .vatExemptSupplier)
        withholdingTax = try c.decodeIfPresent(Double.self, forKey: .withholdingTax)
        needsReview = try c.decodeIfPresent(Bool.self, forKey: .needsReview)
        reviewReasons = try c.decodeIfPresent([String].self, forKey: .reviewReasons)
        status = try c.decodeIfPresent(String.self, forKey: .status)
        deductibleVatIls = try c.decodeIfPresent(Double.self, forKey: .deductibleVatIls)
        claimEligibility = try c.decodeIfPresent(String.self, forKey: .claimEligibility)
        category = try c.decodeIfPresent(String.self, forKey: .category)
    }
}

struct VatSessionWarningDTO: Decodable, Sendable, Identifiable {
    let id: String
    let documentTitle: String?
    let reason: String
    let amountIls: Double?
    let documentId: String?

    enum CodingKeys: String, CodingKey {
        case id
        case documentTitle = "document_title"
        case reason
        case amountIls = "amount_ils"
        case documentId = "document_id"
    }
}
