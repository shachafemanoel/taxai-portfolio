import Foundation

enum TaxSessionStatus: String, Codable, Sendable {
    case open
    case draftReady = "draft_ready"
    case approved
    case locked
    case closed
    case archived
}

struct TaxSession: Identifiable, Codable, Sendable {
    let id: String
    let status: TaxSessionStatus
    let taxYear: Int
    let periodType: String
    let periodStart: Date
    let periodEnd: Date
    let invoiceCount: Int?
    let expenseCount: Int?
    let scanJobCount: Int?
    let createdAt: Date
    let draftSnapshotId: String?
    let approvedSnapshotId: String?
    let approvedAt: Date?

    enum CodingKeys: String, CodingKey {
        case id, status
        case taxYear = "tax_year"
        case periodType = "period_type"
        case periodStart = "period_start"
        case periodEnd = "period_end"
        case invoiceCount = "invoice_count"
        case expenseCount = "expense_count"
        case scanJobCount = "scan_job_count"
        case createdAt = "created_at"
        case draftSnapshotId = "draft_snapshot_id"
        case approvedSnapshotId = "approved_snapshot_id"
        case approvedAt = "approved_at"
    }
}

struct SessionsResponse: Decodable, Sendable {
    let sessions: [TaxSession]
}

struct CurrentSessionResponse: Decodable, Sendable {
    let session: TaxSession
}

struct SessionSummaryCounts: Codable, Sendable {
    let invoices: Int
    let expenses: Int
    let scanJobs: Int
    let reviewQueue: Int

    enum CodingKeys: String, CodingKey {
        case invoices, expenses
        case scanJobs = "scan_jobs"
        case reviewQueue = "review_queue"
    }
}

struct SessionImportStatus: Codable, Sendable {
    let active: Int
    let needsReview: Int
    let failed: Int

    enum CodingKeys: String, CodingKey {
        case active
        case needsReview = "needs_review"
        case failed
    }
}

struct SessionSummaryResponse: Codable, Sendable {
    let session: TaxSession
    let counts: SessionSummaryCounts
    let importStatus: SessionImportStatus

    enum CodingKeys: String, CodingKey {
        case session, counts
        case importStatus = "import_status"
    }
}

struct SessionDocumentItem: Identifiable, Decodable, Sendable {
    let id: String
    let kind: String
    let title: String
    let subtitle: String?
    let status: String?
    let amount: Double?
    let vat: Double?
    let totalAmount: Double?
    let currency: String
    let documentDate: Date?
    let createdAt: Date
    let isDeleted: Bool?

    enum CodingKeys: String, CodingKey {
        case id, kind, title, subtitle, status, amount, vat, currency
        case totalAmount = "total_amount"
        case documentDate = "document_date"
        case createdAt = "created_at"
        case isDeleted = "is_deleted"
    }
}

struct SessionDocumentsResponse: Decodable, Sendable {
    let documents: [SessionDocumentItem]
}

struct DocumentWorkspaceCounts: Decodable, Sendable {
    let invoices: Int
    let expenses: Int
    let scanJobs: Int
    let reviewQueue: Int

    enum CodingKeys: String, CodingKey {
        case invoices, expenses
        case scanJobs = "scan_jobs"
        case reviewQueue = "review_queue"
    }
}

struct DocumentWorkspaceImportStatus: Decodable, Sendable {
    let active: Int
    let needsReview: Int
    let failed: Int
    let total: Int

    enum CodingKeys: String, CodingKey {
        case active, failed, total
        case needsReview = "needs_review"
    }
}

struct WorkspaceSourceDTO: Decodable, Sendable {
    let label: String
    let sourceFileUrl: String?
    let originalFileName: String?
    let mimeType: String?
    let fileDownloadPath: String?
    let isPdf: Bool

    enum CodingKeys: String, CodingKey {
        case label
        case sourceFileUrl = "source_file_url"
        case originalFileName = "original_file_name"
        case mimeType = "mime_type"
        case fileDownloadPath = "file_download_path"
        case isPdf = "is_pdf"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        label = try c.decode(String.self, forKey: .label)
        sourceFileUrl = try c.decodeIfPresent(String.self, forKey: .sourceFileUrl)
        originalFileName = try c.decodeIfPresent(String.self, forKey: .originalFileName)
        mimeType = try c.decodeIfPresent(String.self, forKey: .mimeType)
        fileDownloadPath = try c.decodeIfPresent(String.self, forKey: .fileDownloadPath)
        isPdf = try c.decodeIfPresent(Bool.self, forKey: .isPdf)
            ?? (mimeType == "application/pdf" ||
                originalFileName?.localizedCaseInsensitiveContains(".pdf") == true ||
                sourceFileUrl?.localizedCaseInsensitiveContains(".pdf") == true)
    }
}

struct WorkspaceVatImpactDTO: Decodable, Sendable {
    let direction: String
    let vatAmount: Double
    let includedInReport: Bool
    let summary: String

    enum CodingKeys: String, CodingKey {
        case direction, summary
        case vatAmount = "vat_amount"
        case includedInReport = "included_in_report"
    }
}

struct WorkspaceReviewDTO: Decodable, Sendable {
    let issueCount: Int
    let issues: [String]
    let currentCounterpartyName: String?
    let currentInvoiceNumber: String?
    let currentTaxId: String?
    let linkedScanJobId: String?

    enum CodingKeys: String, CodingKey {
        case issues
        case issueCount = "issue_count"
        case currentCounterpartyName = "current_counterparty_name"
        case currentInvoiceNumber = "current_invoice_number"
        case currentTaxId = "current_tax_id"
        case linkedScanJobId = "linked_scan_job_id"
    }
}

struct WorkspaceDocumentActionsDTO: Decodable, Sendable {
    let canApprove: Bool
    let canEdit: Bool
    let canRescan: Bool
    let canDelete: Bool
    let canRetry: Bool
    let canManuallyComplete: Bool
    let blockingReasons: [String]
    let recoveryActions: [String]

    enum CodingKeys: String, CodingKey {
        case canApprove = "can_approve"
        case canEdit = "can_edit"
        case canRescan = "can_rescan"
        case canDelete = "can_delete"
        case canRetry = "can_retry"
        case canManuallyComplete = "can_manually_complete"
        case blockingReasons = "blocking_reasons"
        case recoveryActions = "recovery_actions"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        canApprove = try c.decodeIfPresent(Bool.self, forKey: .canApprove) ?? false
        canEdit = try c.decodeIfPresent(Bool.self, forKey: .canEdit) ?? false
        canRescan = try c.decodeIfPresent(Bool.self, forKey: .canRescan) ?? false
        canDelete = try c.decodeIfPresent(Bool.self, forKey: .canDelete) ?? true
        canRetry = try c.decodeIfPresent(Bool.self, forKey: .canRetry) ?? false
        canManuallyComplete = try c.decodeIfPresent(Bool.self, forKey: .canManuallyComplete) ?? false
        blockingReasons = try c.decodeIfPresent([String].self, forKey: .blockingReasons) ?? []
        recoveryActions = try c.decodeIfPresent([String].self, forKey: .recoveryActions) ?? []
    }
}

struct WorkspaceDocumentDTO: Identifiable, Decodable, Sendable {
    let id: String
    let kind: String
    let entityId: String
    let stage: String
    let title: String
    let subtitle: String?
    let status: String?
    let amount: Double?
    let vat: Double?
    let totalAmount: Double?
    let currency: String
    let documentDate: Date?
    let createdAt: Date
    let source: WorkspaceSourceDTO
    let vatImpact: WorkspaceVatImpactDTO
    let review: WorkspaceReviewDTO?
    let actions: WorkspaceDocumentActionsDTO

    enum CodingKeys: String, CodingKey {
        case id, kind, stage, title, subtitle, status, amount, vat, currency, source, review, actions
        case entityId = "entity_id"
        case totalAmount = "total_amount"
        case documentDate = "document_date"
        case createdAt = "created_at"
        case vatImpact = "vat_impact"
    }
}

struct DocumentWorkspaceResponse: Decodable, Sendable {
    let taxSessionId: String?
    let counts: DocumentWorkspaceCounts
    let importStatus: DocumentWorkspaceImportStatus
    let documents: [WorkspaceDocumentDTO]

    enum CodingKeys: String, CodingKey {
        case counts, documents
        case taxSessionId = "tax_session_id"
        case importStatus = "import_status"
    }
}

struct MobileDocumentActionRequest: Encodable, Sendable {
    let action: String
    /// "invoice" | "expense" — sent to server so it can resolve the correct Firestore collection
    /// without a lookup. Optional for backward compatibility with older server versions.
    let kind: String?
    let counterpartyName: String?
    let amount: Double?
    let vat: Double?
    let totalAmount: Double?
    let invoiceNumber: String?
    let taxId: String?
    let date: String?
    let currency: String?
    let documentType: String?
    let category: String?
    let correctionReason: String?
    let exclusionReason: String?
    let exclusionNote: String?

    init(
        action: String,
        kind: String? = nil,
        counterpartyName: String? = nil,
        amount: Double? = nil,
        vat: Double? = nil,
        totalAmount: Double? = nil,
        invoiceNumber: String? = nil,
        taxId: String? = nil,
        date: String? = nil,
        currency: String? = nil,
        documentType: String? = nil,
        category: String? = nil,
        correctionReason: String? = nil,
        exclusionReason: String? = nil,
        exclusionNote: String? = nil
    ) {
        self.action = action
        self.kind = kind
        self.counterpartyName = counterpartyName
        self.amount = amount
        self.vat = vat
        self.totalAmount = totalAmount
        self.invoiceNumber = invoiceNumber
        self.taxId = taxId
        self.date = date
        self.currency = currency
        self.documentType = documentType
        self.category = category
        self.correctionReason = correctionReason
        self.exclusionReason = exclusionReason
        self.exclusionNote = exclusionNote
    }

    enum CodingKeys: String, CodingKey {
        case action, kind
        case counterpartyName = "counterparty_name"
        case amount, vat
        case totalAmount = "total_amount"
        case invoiceNumber = "invoice_number"
        case taxId = "tax_id"
        case date, currency
        case documentType = "document_type"
        case category
        case correctionReason = "correction_reason"
        case exclusionReason = "exclusion_reason"
        case exclusionNote = "exclusion_note"
    }
}

struct MobileDocumentActionResponse: Decodable, Sendable {
    let success: Bool?
    let ok: Bool?

    var isSuccess: Bool { success == true || ok == true }
}

struct MobileDocumentCapabilitiesDTO: Codable, Sendable {
    let canApprove: Bool
    let canEdit: Bool
    let canReject: Bool
    let canSoftDelete: Bool
    let canMarkNotRelevant: Bool
    let canReprocess: Bool
    let blockingReasons: [String]

    enum CodingKeys: String, CodingKey {
        case canApprove = "can_approve"
        case canEdit = "can_edit"
        case canReject = "can_reject"
        case canSoftDelete = "can_soft_delete"
        case canMarkNotRelevant = "can_mark_not_relevant"
        case canReprocess = "can_reprocess"
        case blockingReasons = "blocking_reasons"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        canApprove = try container.decodeIfPresent(Bool.self, forKey: .canApprove) ?? false
        canEdit = try container.decodeIfPresent(Bool.self, forKey: .canEdit) ?? false
        canReject = try container.decodeIfPresent(Bool.self, forKey: .canReject) ?? false
        canSoftDelete = try container.decodeIfPresent(Bool.self, forKey: .canSoftDelete) ?? false
        canMarkNotRelevant = try container.decodeIfPresent(Bool.self, forKey: .canMarkNotRelevant) ?? false
        canReprocess = try container.decodeIfPresent(Bool.self, forKey: .canReprocess) ?? false
        blockingReasons = try container.decodeIfPresent([String].self, forKey: .blockingReasons) ?? []
    }
}

struct MobileDocumentCorrectionDTO: Codable, Sendable, Identifiable {
    let field: String
    let oldValue: String?
    let newValue: String?
    let source: String?
    let updatedAt: String?

    var id: String { "\(field)-\(updatedAt ?? "")-\(newValue ?? "")" }

    enum CodingKeys: String, CodingKey {
        case field
        case oldValue = "old_value"
        case newValue = "new_value"
        case source
        case updatedAt = "updated_at"
    }
}

struct MobileDocumentAuditEventDTO: Codable, Sendable, Identifiable {
    let type: String?
    let source: String?
    let timestamp: String?
    let fields: [String]?

    var id: String { "\(type ?? "event")-\(timestamp ?? UUID().uuidString)" }
}

struct MobileDocumentRelatedFileDTO: Codable, Sendable, Identifiable {
    let id: String
    let role: String
    let originalFileName: String
    let mimeType: String
    let size: Int64
    let checksum: String
    let source: String
    let storagePath: String?
    let storageUrl: String?
    let scanJobId: String?
    let driveFileId: String?
    let driveFileUrl: String?
    let gmailMessageId: String?
    let gmailThreadId: String?
    let gmailAttachmentId: String?
    let processingStatus: String
    let isPrimary: Bool
    let downloadPath: String

    enum CodingKeys: String, CodingKey {
        case id, role, size, checksum, source
        case originalFileName = "original_file_name"
        case mimeType = "mime_type"
        case storagePath = "storage_path"
        case storageUrl = "storage_url"
        case scanJobId = "scan_job_id"
        case driveFileId = "drive_file_id"
        case driveFileUrl = "drive_file_url"
        case gmailMessageId = "gmail_message_id"
        case gmailThreadId = "gmail_thread_id"
        case gmailAttachmentId = "gmail_attachment_id"
        case processingStatus = "processing_status"
        case isPrimary = "is_primary"
        case downloadPath = "download_path"
    }
}

struct MobileDocumentFieldEvidenceDTO: Codable, Sendable, Identifiable {
    let field: String
    let value: String
    let confidence: Double?
    let fileId: String
    let page: Int?
    let snippet: String?
    var id: String { "\(field)-\(fileId)-\(page ?? 0)" }

    enum CodingKeys: String, CodingKey {
        case field, value, confidence, page, snippet
        case fileId = "file_id"
    }
}

struct MobileDocumentProfileDTO: Codable, Sendable {
    let id: String
    let recordType: String?
    let sourceType: String?
    let storageUrl: String?
    let storagePath: String?
    let driveFileId: String?
    let driveFolderId: String?
    let relatedFiles: [MobileDocumentRelatedFileDTO]
    let fieldEvidence: [MobileDocumentFieldEvidenceDTO]
    let isExcluded: Bool
    let exclusionReason: String?
    let exclusionNote: String?
    let excludedAt: String?
    let supplierName: String?
    let supplierTaxId: String?
    let customerName: String?
    let customerTaxId: String?
    let documentType: String?
    let transactionType: String?
    let invoiceNumber: String?
    let documentDate: String?
    let subtotalAmount: Double?
    let vatAmount: Double?
    let totalAmount: Double?
    let withholdingTax: Double?
    let currency: String?
    let originalAmount: Double?
    let exchangeRate: Double?
    let amountIls: Double?
    let category: String?
    let allocationNumber: String?
    let needsReview: Bool
    let reviewReasons: [String]
    let confidence: Double?
    let status: String?
    let rawOcrText: String?
    let rawLlmJson: String?
    let corrections: [MobileDocumentCorrectionDTO]
    let auditEvents: [MobileDocumentAuditEventDTO]
    let capabilities: MobileDocumentCapabilitiesDTO

    enum CodingKeys: String, CodingKey {
        case id
        case recordType = "record_type"
        case sourceType = "source_type"
        case storageUrl = "storage_url"
        case storagePath = "storage_path"
        case driveFileId = "drive_file_id"
        case driveFolderId = "drive_folder_id"
        case relatedFiles = "related_files"
        case fieldEvidence = "field_evidence"
        case isExcluded = "is_excluded"
        case exclusionReason = "exclusion_reason"
        case exclusionNote = "exclusion_note"
        case excludedAt = "excluded_at"
        case supplierName = "supplier_name"
        case supplierTaxId = "supplier_tax_id"
        case customerName = "customer_name"
        case customerTaxId = "customer_tax_id"
        case documentType = "document_type"
        case transactionType = "transaction_type"
        case invoiceNumber = "invoice_number"
        case documentDate = "document_date"
        case subtotalAmount = "subtotal_amount"
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case withholdingTax = "withholding_tax"
        case currency
        case originalAmount = "original_amount"
        case exchangeRate = "exchange_rate"
        case amountIls = "amount_ils"
        case category
        case allocationNumber = "allocation_number"
        case needsReview = "needs_review"
        case reviewReasons = "review_reasons"
        case confidence
        case status
        case rawOcrText = "raw_ocr_text"
        case rawLlmJson = "raw_llm_json"
        case corrections
        case auditEvents = "audit_events"
        case capabilities
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        recordType = try c.decodeIfPresent(String.self, forKey: .recordType)
        sourceType = try c.decodeIfPresent(String.self, forKey: .sourceType)
        storageUrl = try c.decodeIfPresent(String.self, forKey: .storageUrl)
        storagePath = try c.decodeIfPresent(String.self, forKey: .storagePath)
        driveFileId = try c.decodeIfPresent(String.self, forKey: .driveFileId)
        driveFolderId = try c.decodeIfPresent(String.self, forKey: .driveFolderId)
        relatedFiles = try c.decodeIfPresent([MobileDocumentRelatedFileDTO].self, forKey: .relatedFiles) ?? []
        fieldEvidence = try c.decodeIfPresent([MobileDocumentFieldEvidenceDTO].self, forKey: .fieldEvidence) ?? []
        isExcluded = try c.decodeIfPresent(Bool.self, forKey: .isExcluded) ?? false
        exclusionReason = try c.decodeIfPresent(String.self, forKey: .exclusionReason)
        exclusionNote = try c.decodeIfPresent(String.self, forKey: .exclusionNote)
        excludedAt = try c.decodeIfPresent(String.self, forKey: .excludedAt)
        supplierName = try c.decodeIfPresent(String.self, forKey: .supplierName)
        supplierTaxId = try c.decodeIfPresent(String.self, forKey: .supplierTaxId)
        customerName = try c.decodeIfPresent(String.self, forKey: .customerName)
        customerTaxId = try c.decodeIfPresent(String.self, forKey: .customerTaxId)
        documentType = try c.decodeIfPresent(String.self, forKey: .documentType)
        transactionType = try c.decodeIfPresent(String.self, forKey: .transactionType)
        invoiceNumber = try c.decodeIfPresent(String.self, forKey: .invoiceNumber)
        documentDate = try c.decodeIfPresent(String.self, forKey: .documentDate)
        subtotalAmount = try c.decodeIfPresent(Double.self, forKey: .subtotalAmount)
        vatAmount = try c.decodeIfPresent(Double.self, forKey: .vatAmount)
        totalAmount = try c.decodeIfPresent(Double.self, forKey: .totalAmount)
        withholdingTax = try c.decodeIfPresent(Double.self, forKey: .withholdingTax)
        currency = try c.decodeIfPresent(String.self, forKey: .currency)
        originalAmount = try c.decodeIfPresent(Double.self, forKey: .originalAmount)
        exchangeRate = try c.decodeIfPresent(Double.self, forKey: .exchangeRate)
        amountIls = try c.decodeIfPresent(Double.self, forKey: .amountIls)
        category = try c.decodeIfPresent(String.self, forKey: .category)
        allocationNumber = try c.decodeIfPresent(String.self, forKey: .allocationNumber)
        needsReview = try c.decodeIfPresent(Bool.self, forKey: .needsReview) ?? false
        reviewReasons = try c.decodeIfPresent([String].self, forKey: .reviewReasons) ?? []
        confidence = try c.decodeIfPresent(Double.self, forKey: .confidence)
        status = try c.decodeIfPresent(String.self, forKey: .status)
        rawOcrText = try c.decodeIfPresent(String.self, forKey: .rawOcrText)
        if let text = try? c.decodeIfPresent(String.self, forKey: .rawLlmJson) {
            rawLlmJson = text
        } else if let object = try? c.decodeIfPresent([String: String].self, forKey: .rawLlmJson),
                  let data = try? JSONEncoder().encode(object),
                  let text = String(data: data, encoding: .utf8) {
            rawLlmJson = text
        } else {
            rawLlmJson = nil
        }
        corrections = try c.decodeIfPresent([MobileDocumentCorrectionDTO].self, forKey: .corrections) ?? []
        auditEvents = try c.decodeIfPresent([MobileDocumentAuditEventDTO].self, forKey: .auditEvents) ?? []
        capabilities = try c.decode(MobileDocumentCapabilitiesDTO.self, forKey: .capabilities)
    }
}

struct MobileDocumentFieldsUpdateRequest: Codable, Sendable {
    let confirmed: Bool
    let fields: MobileDocumentFieldsUpdatePayload
}

struct MobileDocumentFilePatchRequest: Codable, Sendable {
    let role: String?
    let isPrimary: Bool?

    enum CodingKeys: String, CodingKey {
        case role
        case isPrimary = "is_primary"
    }
}

struct MobileDocumentFileResponse: Decodable, Sendable {
    let file: MobileDocumentRelatedFileDTO
}

struct MobileDocumentDriveExportRequest: Encodable, Sendable {}

struct MobileDocumentDriveExportResponse: Decodable, Sendable {
    let folderId: String
    let relatedFiles: [MobileDocumentRelatedFileDTO]

    enum CodingKeys: String, CodingKey {
        case folderId = "folder_id"
        case relatedFiles = "related_files"
    }
}

struct MobileDocumentFieldsUpdatePayload: Codable, Sendable {
    let supplierName: String?
    let supplierTaxId: String?
    let customerName: String?
    let customerTaxId: String?
    let invoiceNumber: String?
    let documentDate: String?
    let subtotalAmount: Double?
    let vatAmount: Double?
    let totalAmount: Double?
    let withholdingTax: Double?
    let documentType: String?
    let transactionType: String?
    let category: String?
    let allocationNumber: String?
    let currency: String?
    let originalAmount: Double?
    let exchangeRate: Double?
    let amountIls: Double?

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
        case withholdingTax = "withholding_tax"
        case documentType = "document_type"
        case transactionType = "transaction_type"
        case category
        case allocationNumber = "allocation_number"
        case currency
        case originalAmount = "original_amount"
        case exchangeRate = "exchange_rate"
        case amountIls = "amount_ils"
    }
}
