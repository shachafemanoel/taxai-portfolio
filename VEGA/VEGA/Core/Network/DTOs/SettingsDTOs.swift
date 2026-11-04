import Foundation

// MARK: - Settings

struct SettingsDTO: Codable, Sendable {
    let userName: String?
    let userNameHebrew: String?
    let ownerTaxId: String?
    let businessType: String?
    let reportingPeriod: String?
    let defaultVatRate: Double?
    let withholdingTaxRate: Double?
    let autoScanEnabled: Bool?
    let autoReportEnabled: Bool?
    let autoImportEnabled: Bool?
    let accountantEmail: String?

    enum CodingKeys: String, CodingKey {
        case userName = "user_name"
        case userNameHebrew = "user_name_hebrew"
        case ownerTaxId = "owner_tax_id"
        case businessType = "business_type"
        case reportingPeriod = "reporting_period"
        case defaultVatRate = "default_vat_rate"
        case withholdingTaxRate = "withholding_tax_rate"
        case autoScanEnabled = "auto_scan_enabled"
        case autoReportEnabled = "auto_report_enabled"
        case autoImportEnabled = "auto_import_enabled"
        case accountantEmail = "accountant_email"
    }
}

struct UpdateSettingsRequest: Codable, Sendable {
    let userName: String?
    let userNameHebrew: String?
    let ownerTaxId: String?
    let businessType: String?
    let reportingPeriod: String?
    let defaultVatRate: Double?
    let accountantEmail: String?

    enum CodingKeys: String, CodingKey {
        case userName = "user_name"
        case userNameHebrew = "user_name_hebrew"
        case ownerTaxId = "owner_tax_id"
        case businessType = "business_type"
        case reportingPeriod = "reporting_period"
        case defaultVatRate = "default_vat_rate"
        case accountantEmail = "accountant_email"
    }
}

// MARK: - Freelancer Ops

struct FreelancerOpsProfileDTO: Codable, Sendable {
    let businessType: String
    let isEsekZair: Bool
    let vatFilingFrequency: String
    let annualTurnoverEstimate: Double?
    let accountantName: String
    let accountantEmail: String
    let accountantPackageCadence: String
    let deadlineAlertsEnabled: Bool
    let invoiceRemindersEnabled: Bool
    let utilityBillTrackingEnabled: Bool

    enum CodingKeys: String, CodingKey {
        case businessType = "business_type"
        case isEsekZair = "is_esek_zair"
        case vatFilingFrequency = "vat_filing_frequency"
        case annualTurnoverEstimate = "annual_turnover_estimate"
        case accountantName = "accountant_name"
        case accountantEmail = "accountant_email"
        case accountantPackageCadence = "accountant_package_cadence"
        case deadlineAlertsEnabled = "deadline_alerts_enabled"
        case invoiceRemindersEnabled = "invoice_reminders_enabled"
        case utilityBillTrackingEnabled = "utility_bill_tracking_enabled"
    }
}

struct UpdateFreelancerOpsProfileRequest: Codable, Sendable {
    let businessType: String
    let isEsekZair: Bool
    let vatFilingFrequency: String
    let annualTurnoverEstimate: Double?
    let accountantName: String
    let accountantEmail: String
    let accountantPackageCadence: String
    let deadlineAlertsEnabled: Bool
    let invoiceRemindersEnabled: Bool
    let utilityBillTrackingEnabled: Bool

    enum CodingKeys: String, CodingKey {
        case businessType = "business_type"
        case isEsekZair = "is_esek_zair"
        case vatFilingFrequency = "vat_filing_frequency"
        case annualTurnoverEstimate = "annual_turnover_estimate"
        case accountantName = "accountant_name"
        case accountantEmail = "accountant_email"
        case accountantPackageCadence = "accountant_package_cadence"
        case deadlineAlertsEnabled = "deadline_alerts_enabled"
        case invoiceRemindersEnabled = "invoice_reminders_enabled"
        case utilityBillTrackingEnabled = "utility_bill_tracking_enabled"
    }
}

struct FreelancerOpsSummaryDTO: Codable, Sendable {
    let generatedAt: String
    let profile: FreelancerOpsProfileDTO
    let annualRevenue: Double
    let detailedVatRequired: Bool
    let thresholdMonitor: FreelancerOpsThresholdDTO
    let deadlines: [FreelancerOpsDeadlineDTO]
    let invoiceAging: FreelancerOpsInvoiceAgingDTO
    let utilityBills: [FreelancerOpsUtilityBillDTO]
    let accountantPackage: FreelancerOpsPackagePreviewDTO

    enum CodingKeys: String, CodingKey {
        case generatedAt = "generated_at"
        case profile
        case annualRevenue = "annual_revenue"
        case detailedVatRequired = "detailed_vat_required"
        case thresholdMonitor = "threshold_monitor"
        case deadlines
        case invoiceAging = "invoice_aging"
        case utilityBills = "utility_bills"
        case accountantPackage = "accountant_package"
    }
}

struct FreelancerOpsThresholdDTO: Codable, Sendable {
    let applies: Bool
    let annualRevenue: Double
    let ceiling: Double
    let percentage: Double
    let band: String
    let projectedAnnualRevenue: Double?
    let projectionStatus: String

    enum CodingKeys: String, CodingKey {
        case applies
        case annualRevenue = "annual_revenue"
        case ceiling, percentage, band
        case projectedAnnualRevenue = "projected_annual_revenue"
        case projectionStatus = "projection_status"
    }
}

struct FreelancerOpsDeadlineDTO: Codable, Sendable, Identifiable {
    var id: String { "\(type)-\(period)-\(dueDate)" }
    let type: String
    let period: String
    let dueDate: String
    let severity: String
    let preparationNotes: [String]
    let sourceRule: String

    enum CodingKeys: String, CodingKey {
        case type, period
        case dueDate = "due_date"
        case severity
        case preparationNotes = "preparation_notes"
        case sourceRule = "source_rule"
    }
}

struct FreelancerOpsAgingBucketDTO: Codable, Sendable {
    let count: Int
    let totalOutstanding: Double

    enum CodingKeys: String, CodingKey {
        case count
        case totalOutstanding = "total_outstanding"
    }
}

struct FreelancerOpsInvoiceAgingDTO: Codable, Sendable {
    let current: FreelancerOpsAgingBucketDTO
    let days30: FreelancerOpsAgingBucketDTO
    let days60: FreelancerOpsAgingBucketDTO
    let days90Plus: FreelancerOpsAgingBucketDTO
    let totalOutstanding: Double
    let overdueTotal: Double
    let allocationIssues: [FreelancerOpsAllocationIssueDTO]

    enum CodingKeys: String, CodingKey {
        case current
        case days30 = "days30"
        case days60 = "days60"
        case days90Plus = "days90_plus"
        case totalOutstanding = "total_outstanding"
        case overdueTotal = "overdue_total"
        case allocationIssues = "allocation_issues"
    }
}

struct FreelancerOpsAllocationIssueDTO: Codable, Sendable, Identifiable {
    var id: String { invoiceId }
    let invoiceId: String
    let clientName: String
    let amountBeforeVat: Double
    let invoiceDate: String

    enum CodingKeys: String, CodingKey {
        case invoiceId = "invoice_id"
        case clientName = "client_name"
        case amountBeforeVat = "amount_before_vat"
        case invoiceDate = "invoice_date"
    }
}

struct FreelancerOpsUtilityBillDTO: Codable, Sendable, Identifiable {
    var id: String { provider }
    let provider: String
    let status: String
    let missingCount: Int
    let messages: [String]

    enum CodingKeys: String, CodingKey {
        case provider, status
        case missingCount = "missing_count"
        case messages
    }
}

struct FreelancerOpsPackagePreviewDTO: Codable, Sendable {
    let period: String
    let missingDocumentsCount: Int
    let invoiceCount: Int
    let expenseCount: Int
    let totalIncome: Double
    let totalExpenses: Double
    let vatToPay: Double

    enum CodingKeys: String, CodingKey {
        case period
        case missingDocumentsCount = "missing_documents_count"
        case invoiceCount = "invoice_count"
        case expenseCount = "expense_count"
        case totalIncome = "total_income"
        case totalExpenses = "total_expenses"
        case vatToPay = "vat_to_pay"
    }
}

struct AccountantPackageDTO: Codable, Sendable {
    let period: String
    let coverSheet: AccountantPackageCoverSheetDTO
    let sourceLinks: [AccountantPackageSourceLinkDTO]

    enum CodingKeys: String, CodingKey {
        case period
        case coverSheet = "cover_sheet"
        case sourceLinks = "source_links"
    }
}

struct AccountantPackageCoverSheetDTO: Codable, Sendable {
    let totalRevenue: Double
    let totalExpenses: Double
    let netIncome: Double
    let vatCollected: Double
    let vatPaidOnExpenses: Double
    let netVatPayable: Double
    let annualRevenueTotal: Double
    let invoiceCount: Int
    let expenseCount: Int
    let missingDocumentsCount: Int
    let outstandingInvoicesTotal: Double
    let overdueInvoicesTotal: Double

    enum CodingKeys: String, CodingKey {
        case totalRevenue = "total_revenue"
        case totalExpenses = "total_expenses"
        case netIncome = "net_income"
        case vatCollected = "vat_collected"
        case vatPaidOnExpenses = "vat_paid_on_expenses"
        case netVatPayable = "net_vat_payable"
        case annualRevenueTotal = "annual_revenue_total"
        case invoiceCount = "invoice_count"
        case expenseCount = "expense_count"
        case missingDocumentsCount = "missing_documents_count"
        case outstandingInvoicesTotal = "outstanding_invoices_total"
        case overdueInvoicesTotal = "overdue_invoices_total"
    }
}

struct AccountantPackageSourceLinkDTO: Codable, Sendable, Identifiable {
    var id: String { "\(kind)-\(date)-\(label)" }
    let kind: String
    let date: String
    let label: String
    let link: String?
}

struct MobileSyncPullData: Codable, Sendable {
    let pulledAt: String?
    let user: MobileSyncUser?
    let taxSessions: [MobileSyncSession]?
    let invoices: [MobileSyncInvoice]
    let expenses: [MobileSyncExpense]
    let deletedIds: MobileSyncDeletedIds?
    let reports: MobileSyncReports?

    enum CodingKeys: String, CodingKey {
        case pulledAt = "pulled_at"
        case user
        case taxSessions = "tax_sessions"
        case invoices, expenses
        case deletedIds = "deleted_ids"
        case reports
    }
}

struct MobileSyncUser: Codable, Sendable {
    let id: String
    let name: String?
    let email: String?
}

struct MobileSyncSession: Codable, Sendable {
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

struct MobileSyncInvoice: Codable, Sendable {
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
    let isDeleted: Bool
    let vatPeriod: String?
    let reportingPeriod: String?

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
        case isDeleted = "is_deleted"
        case vatPeriod = "vat_period"
        case reportingPeriod = "reporting_period"
    }
}

struct MobileSyncExpense: Codable, Sendable {
    let id: String
    let description: String?
    let vendorName: String?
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
    let isDeleted: Bool
    let vatPeriod: String?
    let reportingPeriod: String?

    enum CodingKeys: String, CodingKey {
        case id, description
        case vendorName = "vendor_name"
        case amount, vat
        case vatAmount = "vat_amount"
        case totalAmount = "total_amount"
        case date, category
        case invoiceNumber = "invoice_number"
        case currency
        case taxSessionId = "tax_session_id"
        case fileChecksum = "file_checksum"
        case documentType = "document_type"
        case businessRelevance = "business_relevance"
        case isDeleted = "is_deleted"
        case vatPeriod = "vat_period"
        case reportingPeriod = "reporting_period"
    }
}

struct MobileSyncDeletedIds: Codable, Sendable {
    let invoices: [String]
    let expenses: [String]
}

struct MobileSyncReports: Codable, Sendable {
    let invoiceCount: Int?
    let expenseCount: Int?

    enum CodingKeys: String, CodingKey {
        case invoiceCount = "invoice_count"
        case expenseCount = "expense_count"
    }
}

// MARK: - Mobile Sync Push
// POST /api/mobile/sync/push — actual backend schema

struct MobileSyncProfile: Codable, Sendable {
    let businessName: String?
    let ownerName: String?
    let taxId: String?
    let updatedAt: String?

    enum CodingKeys: String, CodingKey {
        case businessName = "business_name"
        case ownerName = "owner_name"
        case taxId = "tax_id"
        case updatedAt = "updated_at"
    }
}

struct MobileSyncPushData: Codable, Sendable {
    let syncedAt: String?
    let results: [MobileSyncPushResult]

    enum CodingKeys: String, CodingKey {
        case syncedAt = "synced_at"
        case results
    }
}

struct DeletionRecord: Codable, Sendable {
    let id: String
    let entityType: String
    let deletedAt: Date

    enum CodingKeys: String, CodingKey {
        case id
        case entityType = "entity_type"
        case deletedAt = "deleted_at"
    }
}
