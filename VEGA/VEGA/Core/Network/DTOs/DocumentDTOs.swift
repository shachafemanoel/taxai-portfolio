import Foundation

// MARK: - Shared

struct PagedResponse<T: Codable & Sendable>: Codable, Sendable {
    let items: [T]
    let total: Int
    let page: Int
    let limit: Int
}

// MARK: - Invoice

struct InvoiceDTO: Codable, Sendable {
    let id: String
    let senderName: String?
    let senderEmail: String?
    let amount: Double
    let vat: Double
    let totalAmount: Double
    let withholdingTax: Double?
    let date: Date
    let period: String?
    let vatPeriod: String?
    let invoiceNumber: String?
    let category: String?
    let documentType: String?
    let needsReview: Bool
    let isIncome: Bool?
    let isDeleted: Bool
    let serverRevision: Int?
    let updatedAt: Date
    let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id, amount, vat, date, period, category
        case senderName = "sender_name"
        case senderEmail = "sender_email"
        case totalAmount = "total_amount"
        case withholdingTax = "withholding_tax"
        case vatPeriod = "vat_period"
        case invoiceNumber = "invoice_number"
        case documentType = "document_type"
        case needsReview = "needs_review"
        case isIncome = "is_income"
        case isDeleted = "is_deleted"
        case serverRevision = "server_revision"
        case updatedAt = "updated_at"
        case createdAt = "created_at"
    }
}

struct CreateInvoiceRequest: Codable, Sendable {
    let senderName: String?
    let amount: Double
    let vat: Double
    let date: String
    let period: String?
    let category: String?
    let isIncome: Bool

    enum CodingKeys: String, CodingKey {
        case senderName = "sender_name"
        case amount, vat, date, period, category
        case isIncome = "is_income"
    }
}

struct UpdateInvoiceRequest: Codable, Sendable {
    let senderName: String?
    let amount: Double?
    let vat: Double?
    let category: String?

    enum CodingKeys: String, CodingKey {
        case senderName = "sender_name"
        case amount, vat, category
    }
}

// MARK: - Expense

struct ExpenseDTO: Codable, Sendable {
    let id: String
    let supplierName: String?
    let supplierTaxId: String?
    let amount: Double
    let vat: Double
    let totalAmount: Double
    let withholdingTax: Double?
    let date: Date
    let period: String?
    let vatPeriod: String?
    let category: String?
    let documentType: String?
    let needsReview: Bool
    let isDeleted: Bool
    let serverRevision: Int?
    let updatedAt: Date
    let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id, amount, vat, date, period, category
        case supplierName = "supplier_name"
        case supplierTaxId = "supplier_tax_id"
        case totalAmount = "total_amount"
        case withholdingTax = "withholding_tax"
        case vatPeriod = "vat_period"
        case documentType = "document_type"
        case needsReview = "needs_review"
        case isDeleted = "is_deleted"
        case serverRevision = "server_revision"
        case updatedAt = "updated_at"
        case createdAt = "created_at"
    }
}

// MARK: - Scan/Upload

struct ScanResponseDTO: Codable, Sendable {
    let documentType: String?
    let isIncome: Bool?
    let supplierName: String?
    let amount: Double?
    let vatAmount: Double?
    let issueDate: String?
    let category: String?
    let confidence: Double
    let rawText: String
    let scanJobId: String?

    enum CodingKeys: String, CodingKey {
        case documentType = "document_type"
        case isIncome = "is_income"
        case supplierName = "supplier_name"
        case amount
        case vatAmount = "vat_amount"
        case issueDate = "issue_date"
        case category, confidence
        case rawText = "raw_text"
        case scanJobId = "scan_job_id"
    }
}

struct ReceiptScanRequest: Codable, Sendable {
    let base64Image: String
    let mimeType: String
    let saveAsExpense: Bool

    enum CodingKeys: String, CodingKey {
        case base64Image = "base64_image"
        case mimeType = "mime_type"
        case saveAsExpense = "save_as_expense"
    }
}

struct UploadStatusDTO: Codable, Sendable {
    let status: String
    let scanJobId: String
    let extracted: ScanResponseDTO?
    let error: String?

    enum CodingKeys: String, CodingKey {
        case status
        case scanJobId = "scan_job_id"
        case extracted, error
    }
}

// MARK: - Mobile Document Processing

/// Response from POST /api/mobile/documents/process
struct MobileDocumentStartResponse: Codable, Sendable {
    let ok: Bool
    let documentId: String
    let scanJobId: String
    let status: String

    enum CodingKeys: String, CodingKey {
        case ok
        case documentId = "document_id"
        case scanJobId = "scan_job_id"
        case status
    }
}

/// Extracted fields returned by the server (mirrors mobileDocumentExtractedSchema)
struct MobileExtractedFields: Codable, Sendable {
    let supplierName: String?
    let supplierTaxId: String?
    let customerName: String?
    let customerTaxId: String?
    let invoiceNumber: String?
    let documentDate: String?
    let subtotalAmount: Double?
    let vatAmount: Double?
    let totalAmount: Double?
    let withholdingTaxAmount: Double?
    let currency: String?
    let allocationNumber: String?
    let category: String?
    /// "income" | "expense" | "unknown"
    let incomeOrExpense: String?
    /// "tax_invoice" | "receipt" | "tax_invoice_receipt" | "credit_note" | "proforma"
    let documentType: String?
    /// true when the issuing supplier is osek patur — no VAT deduction allowed
    let vatExemptSupplier: Bool?

    var isIncome: Bool { incomeOrExpense == "income" }
    var amount: Double? { subtotalAmount }

    enum CodingKeys: String, CodingKey {
        case supplierName = "supplier_name"
        case supplierTaxId = "supplier_tax_id"
        case customerName = "customer_name"
        case customerTaxId = "customer_tax_id"
        case invoiceNumber = "invoice_number"
        case documentDate = "document_date"
        case subtotalAmount = "subtotal_amount"
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case withholdingTaxAmount = "withholding_tax_amount"
        case currency
        case allocationNumber = "allocation_number"
        case category
        case incomeOrExpense = "income_or_expense"
        case documentType = "document_type"
        case vatExemptSupplier = "vat_exempt_supplier"
    }
}

struct MobileDuplicateCandidate: Codable, Sendable {
    let documentId: String
    let reason: String
    let similarityScore: Double?

    enum CodingKeys: String, CodingKey {
        case documentId = "document_id"
        case reason
        case similarityScore = "similarity_score"
    }
}

/// Response from GET /api/mobile/documents/process/{documentId}
struct MobileDocumentPreviewDTO: Sendable {
    let ok: Bool
    let documentId: String?
    let scanJobId: String?
    /// Raw status string from server — use `processingStatus` for all logic checks.
    let rawStatus: String
    let extracted: MobileExtractedFields
    let confidence: [String: Double]
    let reviewReasons: [String]
    let duplicateCandidates: [MobileDuplicateCandidate]
    let linkedRecordId: String?
    let linkedRecordType: String?

    /// Type-safe canonical status, normalizing any legacy strings from older backends.
    var processingStatus: DocumentProcessingStatus {
        DocumentProcessingStatus(normalizing: rawStatus)
    }

    /// True when document is still being processed by AI (no CTA needed yet).
    var isProcessing: Bool { processingStatus.isProcessing }

    /// True when Approve / Reject CTA should be shown.
    var isReadyToApprove: Bool { processingStatus.isReadyToApprove }

    /// True when document has validation issues the user should review.
    var needsUserReview: Bool { processingStatus == .needsReview }

    var isFailed: Bool { processingStatus == .failed }
    var isDuplicate: Bool { processingStatus == .duplicate || !duplicateCandidates.isEmpty }

    var overallConfidence: Double {
        guard !confidence.isEmpty else { return 0 }
        return confidence.values.reduce(0, +) / Double(confidence.count)
    }
}

extension MobileDocumentPreviewDTO: Codable {
    enum CodingKeys: String, CodingKey {
        case ok
        case documentId = "document_id"
        case scanJobId = "scan_job_id"
        case rawStatus = "status"
        case extracted, confidence
        case reviewReasons = "review_reasons"
        case duplicateCandidates = "duplicate_candidates"
        case linkedRecordId = "linked_record_id"
        case linkedRecordType = "linked_record_type"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)

        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        documentId = try container.decodeIfPresent(String.self, forKey: .documentId)
        scanJobId = try container.decodeIfPresent(String.self, forKey: .scanJobId)
        rawStatus = try container.decodeIfPresent(String.self, forKey: .rawStatus) ?? "needsReview"
        extracted = try container.decodeIfPresent(MobileExtractedFields.self, forKey: .extracted)
            ?? MobileExtractedFields(
                supplierName: nil,
                supplierTaxId: nil,
                customerName: nil,
                customerTaxId: nil,
                invoiceNumber: nil,
                documentDate: nil,
                subtotalAmount: nil,
                vatAmount: nil,
                totalAmount: nil,
                withholdingTaxAmount: nil,
                currency: nil,
                allocationNumber: nil,
                category: nil,
                incomeOrExpense: nil,
                documentType: nil,
                vatExemptSupplier: nil
            )
        confidence = try container.decodeIfPresent([String: Double].self, forKey: .confidence) ?? [:]
        reviewReasons = try container.decodeIfPresent([String].self, forKey: .reviewReasons) ?? []
        duplicateCandidates = try container.decodeIfPresent([MobileDuplicateCandidate].self, forKey: .duplicateCandidates) ?? []
        linkedRecordId = try container.decodeIfPresent(String.self, forKey: .linkedRecordId)
        linkedRecordType = try container.decodeIfPresent(String.self, forKey: .linkedRecordType)
    }
}

/// Fields the user can correct before approving (all optional)
struct MobileExtractedFieldsUpdate: Codable, Sendable {
    var supplierName: String?
    var invoiceNumber: String?
    var documentDate: String?
    var subtotalAmount: Double?
    var vatAmount: Double?
    var totalAmount: Double?
    var category: String?
    var incomeOrExpense: String?

    enum CodingKeys: String, CodingKey {
        case supplierName = "supplier_name"
        case invoiceNumber = "invoice_number"
        case documentDate = "document_date"
        case subtotalAmount = "subtotal_amount"
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case category
        case incomeOrExpense = "income_or_expense"
    }
}

/// Request body for POST /api/mobile/documents/process/{documentId}/approve
struct MobileDocumentApproveRequest: Codable, Sendable {
    let extracted: MobileExtractedFieldsUpdate?
    let markPersonal: Bool?
    let markDuplicate: Bool?

    enum CodingKeys: String, CodingKey {
        case extracted
        case markPersonal = "mark_personal"
        case markDuplicate = "mark_duplicate"
    }
}

// MARK: - Mobile Sync

struct MobileSyncRecord: Codable, Sendable {
    let localId: String
    let remoteId: String?
    let kind: String       // "invoice" | "expense"
    let title: String?
    let counterpartyName: String?
    let invoiceNumber: String?
    let date: String?
    let subtotal: Double
    let vatAmount: Double
    let totalAmount: Double
    let currency: String
    let category: String?
    let taxSessionId: String?
    let checksum: String?
    let supplierTaxId: String?
    let customerTaxId: String?
    let documentType: String?
    let businessRelevance: String?
    let extractionVersion: String?
    let isDeleted: Bool
    let needsReview: Bool?
    let reviewReasons: [String]?
    let validationNotes: String?
    let vatPeriod: String?
    let reportingPeriod: String?
    let updatedAt: String?
    /// Israeli "מספר הקצאה" — required by ITA for invoices ≥ ₪25,000.
    let allocationNumber: String?
    /// Origin platform: "ios" | "ipad" | "mac". Nil for records created before V5.
    let platformSource: String?
    let exclusionReason: String?
    let exclusionNote: String?
    let excludedAt: String?
    let relatedFiles: [MobileDocumentRelatedFileDTO]?

    enum CodingKeys: String, CodingKey {
        case localId = "local_id"
        case remoteId = "remote_id"
        case kind, title
        case counterpartyName = "counterparty_name"
        case invoiceNumber = "invoice_number"
        case date, subtotal
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case currency, category
        case taxSessionId = "tax_session_id"
        case checksum
        case supplierTaxId = "supplier_tax_id"
        case customerTaxId = "customer_tax_id"
        case documentType = "document_type"
        case businessRelevance = "business_relevance"
        case extractionVersion = "extraction_version"
        case isDeleted = "is_deleted"
        case needsReview = "needs_review"
        case reviewReasons = "review_reasons"
        case validationNotes = "validation_notes"
        case vatPeriod = "vat_period"
        case reportingPeriod = "reporting_period"
        case updatedAt = "updated_at"
        case allocationNumber = "allocation_number"
        case platformSource = "platform_source"
        case exclusionReason = "exclusion_reason"
        case exclusionNote = "exclusion_note"
        case excludedAt = "excluded_at"
        case relatedFiles = "related_files"
    }
}

struct MobileSyncPushRequest: Codable, Sendable {
    let schemaVersion: Int
    let records: [MobileSyncRecord]

    enum CodingKeys: String, CodingKey {
        case schemaVersion = "schema_version"
        case records
    }
}

struct MobileSyncPushResult: Codable, Sendable {
    let localId: String
    let kind: String
    let remoteId: String?
    let status: String
    let taxSessionId: String?

    enum CodingKeys: String, CodingKey {
        case localId = "local_id"
        case kind
        case remoteId = "remote_id"
        case status
        case taxSessionId = "tax_session_id"
    }
}

struct MobileSyncPushResponse: Codable, Sendable {
    let syncedAt: String
    let results: [MobileSyncPushResult]

    enum CodingKeys: String, CodingKey {
        case syncedAt = "synced_at"
        case results
    }
}

struct MobileTaxSessionDTO: Codable, Sendable {
    let id: String
    let taxYear: Int?
    let periodStart: String?
    let periodEnd: String?
    let status: String?

    enum CodingKeys: String, CodingKey {
        case id
        case taxYear = "tax_year"
        case periodStart = "period_start"
        case periodEnd = "period_end"
        case status
    }
}

struct MobileSyncPullResponse<T: Codable & Sendable>: Codable, Sendable {
    let entity: String?
    let data: [T]
    let nextCursor: String?
    /// Backend sometimes omits this when there's no more data — treat absent as false.
    let hasMore: Bool?
    let totalCount: Int?
    let pulledAt: String?

    /// Convenience: false when hasMore is nil OR explicitly false.
    var hasMoreOrFalse: Bool { hasMore ?? false }

    enum CodingKeys: String, CodingKey {
        case entity, data
        case nextCursor = "next_cursor"
        case hasMore = "has_more"
        case totalCount = "total_count"
        case pulledAt = "pulled_at"
    }

    enum LegacyCodingKeys: String, CodingKey {
        case nextCursor
        case hasMore
        case totalCount
        case pulledAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let legacyContainer = try decoder.container(keyedBy: LegacyCodingKeys.self)

        entity = try container.decodeIfPresent(String.self, forKey: .entity)
        data = try container.decode([T].self, forKey: .data)
        nextCursor = try container.decodeIfPresent(String.self, forKey: .nextCursor)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .nextCursor)
        hasMore = try container.decodeIfPresent(Bool.self, forKey: .hasMore)
            ?? legacyContainer.decodeIfPresent(Bool.self, forKey: .hasMore)
        totalCount = try container.decodeIfPresent(Int.self, forKey: .totalCount)
            ?? legacyContainer.decodeIfPresent(Int.self, forKey: .totalCount)
        pulledAt = try container.decodeIfPresent(String.self, forKey: .pulledAt)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .pulledAt)
    }
}

// MARK: - Pull-v2 Entity DTOs
// These mirror the shapes returned by toMobileInvoice / toMobileExpense in sync-dto.ts.

struct MobileSyncInvoiceDTO: Codable, Sendable {
    let id: String
    let senderName: String?
    let customerName: String?
    let amount: Double?
    let vat: Double?
    let vatAmount: Double?
    let totalAmount: Double?
    let withholdingTax: Double?
    let date: String?
    let category: String?
    let invoiceNumber: String?
    let currency: String?
    let taxSessionId: String?
    let fileChecksum: String?
    let documentType: String?
    let businessRelevance: String?
    let extractionVersion: String?
    let isDeleted: Bool?
    let needsReview: Bool?
    let reviewReasons: [String]?
    let validationNotes: String?
    let vatPeriod: String?
    let reportingPeriod: String?
    let updatedAt: String?
    let vatExemptSupplier: Bool?
    let allocationNumber: String?
    let supplierTaxId: String?
    let customerTaxId: String?
    let relatedFiles: [MobileDocumentRelatedFileDTO]
    let isExcluded: Bool?
    let exclusionReason: String?
    let exclusionNote: String?
    let excludedAt: String?

    init(
        id: String,
        senderName: String?,
        customerName: String?,
        amount: Double?,
        vat: Double?,
        vatAmount: Double?,
        totalAmount: Double?,
        withholdingTax: Double?,
        date: String?,
        category: String?,
        invoiceNumber: String?,
        currency: String?,
        taxSessionId: String?,
        fileChecksum: String?,
        documentType: String?,
        businessRelevance: String? = nil,
        extractionVersion: String? = nil,
        isDeleted: Bool?,
        needsReview: Bool? = nil,
        reviewReasons: [String]? = nil,
        validationNotes: String? = nil,
        vatPeriod: String?,
        reportingPeriod: String? = nil,
        updatedAt: String? = nil,
        vatExemptSupplier: Bool? = nil,
        allocationNumber: String? = nil,
        supplierTaxId: String? = nil,
        customerTaxId: String? = nil,
        relatedFiles: [MobileDocumentRelatedFileDTO] = [],
        isExcluded: Bool? = nil,
        exclusionReason: String? = nil,
        exclusionNote: String? = nil,
        excludedAt: String? = nil
    ) {
        self.id = id
        self.senderName = senderName
        self.customerName = customerName
        self.amount = amount
        self.vat = vat
        self.vatAmount = vatAmount
        self.totalAmount = totalAmount
        self.withholdingTax = withholdingTax
        self.date = date
        self.category = category
        self.invoiceNumber = invoiceNumber
        self.currency = currency
        self.taxSessionId = taxSessionId
        self.fileChecksum = fileChecksum
        self.documentType = documentType
        self.businessRelevance = businessRelevance
        self.extractionVersion = extractionVersion
        self.isDeleted = isDeleted
        self.needsReview = needsReview
        self.reviewReasons = reviewReasons
        self.validationNotes = validationNotes
        self.vatPeriod = vatPeriod
        self.reportingPeriod = reportingPeriod
        self.updatedAt = updatedAt
        self.vatExemptSupplier = vatExemptSupplier
        self.allocationNumber = allocationNumber
        self.supplierTaxId = supplierTaxId
        self.customerTaxId = customerTaxId
        self.relatedFiles = relatedFiles
        self.isExcluded = isExcluded
        self.exclusionReason = exclusionReason
        self.exclusionNote = exclusionNote
        self.excludedAt = excludedAt
    }

    enum CodingKeys: String, CodingKey {
        case id
        case senderName = "sender_name"
        case customerName = "customer_name"
        case amount, vat
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case withholdingTax = "withholding_tax"
        case date, category
        case invoiceNumber = "invoice_number"
        case currency
        case taxSessionId = "tax_session_id"
        case fileChecksum = "file_checksum"
        case documentType = "document_type"
        case businessRelevance = "business_relevance"
        case extractionVersion = "extraction_version"
        case isDeleted = "is_deleted"
        case needsReview = "needs_review"
        case reviewReasons = "review_reasons"
        case validationNotes = "validation_notes"
        case vatPeriod = "vat_period"
        case reportingPeriod = "reporting_period"
        case updatedAt = "updated_at"
        case vatExemptSupplier = "vat_exempt_supplier"
        case allocationNumber = "allocation_number"
        case supplierTaxId = "supplier_tax_id"
        case customerTaxId = "customer_tax_id"
        case relatedFiles = "related_files"
        case isExcluded = "is_excluded"
        case exclusionReason = "exclusion_reason"
        case exclusionNote = "exclusion_note"
        case excludedAt = "excluded_at"
    }
}

struct MobileSyncExpenseDTO: Codable, Sendable {
    let id: String
    let vendorName: String?
    let description: String?
    let amount: Double?
    let vat: Double?
    let vatAmount: Double?
    let totalAmount: Double?
    let date: String?
    let category: String?
    let invoiceNumber: String?
    let currency: String?
    let taxSessionId: String?
    let fileChecksum: String?
    let documentType: String?
    let businessRelevance: String?
    let extractionVersion: String?
    let isDeleted: Bool?
    let needsReview: Bool?
    let reviewReasons: [String]?
    let validationNotes: String?
    let vatPeriod: String?
    let reportingPeriod: String?
    let updatedAt: String?
    let vatExemptSupplier: Bool?
    let allocationNumber: String?
    let supplierTaxId: String?
    let customerTaxId: String?
    let relatedFiles: [MobileDocumentRelatedFileDTO]
    let isExcluded: Bool?
    let exclusionReason: String?
    let exclusionNote: String?
    let excludedAt: String?

    init(
        id: String,
        vendorName: String?,
        description: String?,
        amount: Double?,
        vat: Double?,
        vatAmount: Double?,
        totalAmount: Double?,
        date: String?,
        category: String?,
        invoiceNumber: String?,
        currency: String?,
        taxSessionId: String?,
        fileChecksum: String?,
        documentType: String?,
        businessRelevance: String? = nil,
        extractionVersion: String? = nil,
        isDeleted: Bool?,
        needsReview: Bool? = nil,
        reviewReasons: [String]? = nil,
        validationNotes: String? = nil,
        vatPeriod: String?,
        reportingPeriod: String? = nil,
        updatedAt: String? = nil,
        vatExemptSupplier: Bool? = nil,
        allocationNumber: String? = nil,
        supplierTaxId: String? = nil,
        customerTaxId: String? = nil,
        relatedFiles: [MobileDocumentRelatedFileDTO] = [],
        isExcluded: Bool? = nil,
        exclusionReason: String? = nil,
        exclusionNote: String? = nil,
        excludedAt: String? = nil
    ) {
        self.id = id
        self.vendorName = vendorName
        self.description = description
        self.amount = amount
        self.vat = vat
        self.vatAmount = vatAmount
        self.totalAmount = totalAmount
        self.date = date
        self.category = category
        self.invoiceNumber = invoiceNumber
        self.currency = currency
        self.taxSessionId = taxSessionId
        self.fileChecksum = fileChecksum
        self.documentType = documentType
        self.businessRelevance = businessRelevance
        self.extractionVersion = extractionVersion
        self.isDeleted = isDeleted
        self.needsReview = needsReview
        self.reviewReasons = reviewReasons
        self.validationNotes = validationNotes
        self.vatPeriod = vatPeriod
        self.reportingPeriod = reportingPeriod
        self.updatedAt = updatedAt
        self.vatExemptSupplier = vatExemptSupplier
        self.allocationNumber = allocationNumber
        self.supplierTaxId = supplierTaxId
        self.customerTaxId = customerTaxId
        self.relatedFiles = relatedFiles
        self.isExcluded = isExcluded
        self.exclusionReason = exclusionReason
        self.exclusionNote = exclusionNote
        self.excludedAt = excludedAt
    }

    enum CodingKeys: String, CodingKey {
        case id
        case vendorName = "vendor_name"
        case description, amount, vat
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case date, category
        case invoiceNumber = "invoice_number"
        case currency
        case taxSessionId = "tax_session_id"
        case fileChecksum = "file_checksum"
        case documentType = "document_type"
        case businessRelevance = "business_relevance"
        case extractionVersion = "extraction_version"
        case isDeleted = "is_deleted"
        case needsReview = "needs_review"
        case reviewReasons = "review_reasons"
        case validationNotes = "validation_notes"
        case vatPeriod = "vat_period"
        case reportingPeriod = "reporting_period"
        case updatedAt = "updated_at"
        case vatExemptSupplier = "vat_exempt_supplier"
        case allocationNumber = "allocation_number"
        case supplierTaxId = "supplier_tax_id"
        case customerTaxId = "customer_tax_id"
        case relatedFiles = "related_files"
        case isExcluded = "is_excluded"
        case exclusionReason = "exclusion_reason"
        case exclusionNote = "exclusion_note"
        case excludedAt = "excluded_at"
    }
}

// MARK: - Repair Issues (GET /api/mobile/repair-issues)

struct DataRepairIssueDTO: Codable, Sendable {
    let id: String
    let collection: String
    let recordId: String
    let issueType: String
    let severity: String
    let message: String
    let suggestedAction: String?
    let detectedAt: String
    let resolvedAt: String?
    let status: String        // "open" | "resolved" | "dismissed"

    enum CodingKeys: String, CodingKey {
        case id, collection, message, severity, status
        case recordId = "record_id"
        case issueType = "issue_type"
        case suggestedAction = "suggested_action"
        case detectedAt = "detected_at"
        case resolvedAt = "resolved_at"
    }
}

struct RepairIssuesResponseDTO: Codable, Sendable {
    let issues: [DataRepairIssueDTO]
    let total: Int
    let hasMore: Bool
    let nextCursor: String?

    enum CodingKeys: String, CodingKey {
        case issues, total
        case hasMore = "has_more"
        case nextCursor = "next_cursor"
    }
}

struct RepairIssueActionRequest: Codable, Sendable {
    let issueId: String
    let action: String        // "resolve" | "dismiss"

    enum CodingKeys: String, CodingKey {
        case issueId = "issue_id"
        case action
    }
}

// MARK: - Tombstone / Deleted response (entity=deleted)

struct MobileTombstoneRecord: Codable, Sendable {
    let id: String
    let sourceExternalId: String?
    let mobileExternalId: String?
    let fileChecksum: String?

    enum CodingKeys: String, CodingKey {
        case id
        case sourceExternalId = "source_external_id"
        case mobileExternalId = "mobile_external_id"
        case fileChecksum = "file_checksum"
    }
}

struct MobileDeletedResponse: Codable, Sendable {
    let invoices: [String]
    let expenses: [String]
    let tombstones: TombstoneGroup?
    let pulledAt: String?

    enum CodingKeys: String, CodingKey {
        case invoices, expenses, tombstones
        case pulledAt = "pulled_at"
    }

    enum LegacyCodingKeys: String, CodingKey {
        case pulledAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let legacyContainer = try decoder.container(keyedBy: LegacyCodingKeys.self)

        invoices = try container.decodeIfPresent([String].self, forKey: .invoices) ?? []
        expenses = try container.decodeIfPresent([String].self, forKey: .expenses) ?? []
        tombstones = try container.decodeIfPresent(TombstoneGroup.self, forKey: .tombstones)
        pulledAt = try container.decodeIfPresent(String.self, forKey: .pulledAt)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .pulledAt)
    }

    struct TombstoneGroup: Codable, Sendable {
        let invoices: [MobileTombstoneRecord]
        let expenses: [MobileTombstoneRecord]
    }
}
