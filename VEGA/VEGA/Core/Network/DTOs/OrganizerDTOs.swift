import Foundation

// MARK: - DocumentRecord (new simplified organizer model)

struct DocumentRecord: Codable, Identifiable, Sendable {
    let id: String
    let userId: String
    let source: String
    let documentType: String
    let status: String
    let period: String
    let emailMessageId: String?
    let senderEmail: String?
    let receivedAt: String?
    let fileName: String
    let filePath: String
    let fileHash: String
    let documentNumber: String?
    let relatedDocumentNumber: String?
    let issuedAt: String?
    let issuerName: String?
    let issuerTaxId: String?
    let receiverName: String?
    let receiverTaxId: String?
    let subtotal: Double?
    let vatRate: Double?
    let vatAmount: Double?
    let total: Double?
    let currency: String?
    let withholdingTaxRate: Double?
    let withholdingTaxAmount: Double?
    let netPayment: Double?
    let confidence: Double
    let extractionSource: String
    let duplicateStatus: String?
    let matchedDocumentId: String?
    let notes: String?
    let createdAt: String
    let updatedAt: String

    var isApproved: Bool { status == "approved" }
    var needsReview: Bool { status == "needs_review" }
    var isDuplicate: Bool { status == "duplicate" }
    var isExcluded: Bool { status == "excluded" }

    var typeLabel: String {
        switch documentType {
        case "income_invoice":   return "חשבונית הכנסה"
        case "expense_invoice":  return "חשבונית הוצאה"
        case "receipt":          return "קבלה"
        case "payment_report":   return "דוח תשלומים"
        default:                 return "לא ידוע"
        }
    }
}

// MARK: - API Wrappers

struct OrganizerListResponse<T: Codable & Sendable>: Codable, Sendable {
    let success: Bool
    let data: [T]
}

struct OrganizerItemResponse<T: Codable & Sendable>: Codable, Sendable {
    let success: Bool
    let data: T
}

// MARK: - ImportJob

struct ImportJob: Codable, Identifiable, Sendable {
    let id: String
    let userId: String
    let status: String          // pending | running | completed | failed
    let fromDate: String
    let toDate: String
    let emailsFound: Int
    let attachmentsDownloaded: Int
    let documentsParsed: Int
    let needsReview: Int
    let duplicates: Int
    let error: String?
    let createdAt: String
    let updatedAt: String

    var isCompleted: Bool { status == "completed" }
    var isFailed: Bool { status == "failed" }
    var isRunning: Bool { status == "running" || status == "pending" }
}

// MARK: - ExportJob

struct ExportJob: Codable, Identifiable, Sendable {
    let id: String
    let userId: String
    let period: String
    let status: String          // pending | running | completed | failed
    let approvedIncome: Int
    let approvedExpenses: Int
    let paymentReports: Int
    let needsReview: Int
    let duplicates: Int
    let storagePath: String?
    let downloadUrl: String?
    let mode: String?
    let taxSessionId: String?
    let readiness: AccountantPackageReadinessDTO?
    let driveFolderId: String?
    let driveFolderUrl: String?
    let summaryDocumentUrl: String?
    let zipDownloadUrl: String?
    let artifactManifest: [AccountantPackageArtifactDTO]?
    let warnings: [AccountantPackageIssueDTO]?
    let error: String?
    let createdAt: String
    let updatedAt: String

    var isCompleted: Bool { status == "completed" }
    var isFailed: Bool { status == "failed" }
    var isRunning: Bool { status == "running" || status == "pending" }
    var totalApproved: Int { approvedIncome + approvedExpenses + paymentReports }

    enum CodingKeys: String, CodingKey {
        case id, period, status, mode, readiness, warnings, error
        case userId = "user_id"
        case approvedIncome = "approved_income"
        case approvedExpenses = "approved_expenses"
        case paymentReports = "payment_reports"
        case needsReview = "needs_review"
        case duplicates
        case storagePath = "storage_path"
        case downloadUrl = "download_url"
        case taxSessionId = "tax_session_id"
        case driveFolderId = "drive_folder_id"
        case driveFolderUrl = "drive_folder_url"
        case summaryDocumentUrl = "summary_document_url"
        case zipDownloadUrl = "zip_download_url"
        case artifactManifest = "artifact_manifest"
        case createdAt = "created_at"
        case updatedAt = "updated_at"
    }
}

struct AccountantPackageIssueDTO: Codable, Identifiable, Sendable {
    let code: String
    let message: String
    let documentId: String?

    var id: String { "\(code):\(documentId ?? message)" }

    enum CodingKeys: String, CodingKey {
        case code, message
        case documentId = "document_id"
    }
}

struct AccountantPackageArtifactDTO: Codable, Identifiable, Sendable {
    let path: String
    let checksum: String?
    let size: Int
    let documentId: String?

    var id: String { path }

    enum CodingKeys: String, CodingKey {
        case path, checksum, size
        case documentId = "document_id"
    }
}

struct AccountantPackageCountsDTO: Codable, Sendable {
    let income: Int
    let expenses: Int
    let supporting: Int
    let needsReview: Int
    let duplicates: Int
    let outsidePeriod: Int
    let missingDocuments: Int

    enum CodingKeys: String, CodingKey {
        case income, expenses, supporting, duplicates
        case needsReview = "needs_review"
        case outsidePeriod = "outside_period"
        case missingDocuments = "missing_documents"
    }
}

struct AccountantPackageTotalsDTO: Codable, Sendable {
    let incomeNet: Double
    let incomeVat: Double
    let incomeGross: Double
    let expenseNet: Double
    let expenseVat: Double
    let expenseGross: Double
    let withholdingTax: Double
    let netVat: Double

    enum CodingKeys: String, CodingKey {
        case incomeNet = "income_net"
        case incomeVat = "income_vat"
        case incomeGross = "income_gross"
        case expenseNet = "expense_net"
        case expenseVat = "expense_vat"
        case expenseGross = "expense_gross"
        case withholdingTax = "withholding_tax"
        case netVat = "net_vat"
    }
}

struct AccountantPackageReadinessDTO: Codable, Sendable {
    let readyForFinal: Bool
    let blockers: [AccountantPackageIssueDTO]
    let warnings: [AccountantPackageIssueDTO]
    let counts: AccountantPackageCountsDTO
    let totals: AccountantPackageTotalsDTO

    enum CodingKeys: String, CodingKey {
        case readyForFinal = "ready_for_final"
        case blockers, warnings, counts, totals
    }
}

struct AccountantPackagePreviewDTO: Codable, Sendable {
    let period: String
    let taxSessionId: String?
    let folderName: String
    let readyForFinal: Bool
    let blockers: [AccountantPackageIssueDTO]
    let warnings: [AccountantPackageIssueDTO]
    let counts: AccountantPackageCountsDTO
    let totals: AccountantPackageTotalsDTO

    enum CodingKeys: String, CodingKey {
        case period, blockers, warnings, counts, totals
        case taxSessionId = "tax_session_id"
        case folderName = "folder_name"
        case readyForFinal = "ready_for_final"
    }
}

// MARK: - Requests

struct StartGmailImportRequest: Encodable, Sendable {
    let fromDate: String
    let toDate: String
    let searchMode: String

    enum CodingKeys: String, CodingKey {
        case fromDate = "from_date"
        case toDate = "to_date"
        case searchMode = "search_mode"
    }

    init(from: Date, to: Date, searchMode: String = "all") {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withFullDate]
        self.fromDate = fmt.string(from: from)
        self.toDate = fmt.string(from: to)
        self.searchMode = searchMode
    }
}

struct DocumentUpdateRequest: Encodable, Sendable {
    var documentType: String?
    var documentNumber: String?
    var relatedDocumentNumber: String?
    var issuedAt: String?
    var issuerName: String?
    var issuerTaxId: String?
    var receiverName: String?
    var receiverTaxId: String?
    var subtotal: Double?
    var vatRate: Double?
    var vatAmount: Double?
    var total: Double?
    var currency: String?
    var withholdingTaxRate: Double?
    var withholdingTaxAmount: Double?
    var netPayment: Double?
    var notes: String?
}

struct ApproveDocumentRequest: Encodable, Sendable {
    let notes: String?
}

struct MarkDuplicateRequest: Encodable, Sendable {
    let matchedDocumentId: String?
    let notes: String?

    enum CodingKeys: String, CodingKey {
        case matchedDocumentId = "matched_document_id"
        case notes
    }
}

struct CreateExportRequest: Encodable, Sendable {
    let period: String
    let taxSessionId: String?
    let mode: String
    let destinations: [String]

    enum CodingKeys: String, CodingKey {
        case period, mode, destinations
        case taxSessionId = "tax_session_id"
    }
}

// MARK: - Dashboard summary

struct PeriodSummary: Codable, Sendable {
    let period: String
    let incomeCount: Int
    let expenseCount: Int
    let paymentReportCount: Int
    let needsReviewCount: Int
    let duplicateCount: Int
    let lastImportDate: String?

    init(from docs: [DocumentRecord], period: String, lastImportDate: String? = nil) {
        self.period = period
        self.incomeCount = docs.filter { $0.documentType == "income_invoice" && $0.status == "approved" }.count
        self.expenseCount = docs.filter { $0.documentType == "expense_invoice" && $0.status == "approved" }.count
        self.paymentReportCount = docs.filter { $0.documentType == "payment_report" && $0.status == "approved" }.count
        self.needsReviewCount = docs.filter { $0.status == "needs_review" }.count
        self.duplicateCount = docs.filter { $0.status == "duplicate" }.count
        self.lastImportDate = lastImportDate
    }

    /// Memberwise initializer for building the summary from local SwiftData counts.
    init(
        period: String,
        incomeCount: Int,
        expenseCount: Int,
        paymentReportCount: Int,
        needsReviewCount: Int,
        duplicateCount: Int,
        lastImportDate: String?
    ) {
        self.period = period
        self.incomeCount = incomeCount
        self.expenseCount = expenseCount
        self.paymentReportCount = paymentReportCount
        self.needsReviewCount = needsReviewCount
        self.duplicateCount = duplicateCount
        self.lastImportDate = lastImportDate
    }
}
