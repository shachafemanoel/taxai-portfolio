import Foundation
import SwiftData

// MARK: - Schema Namespace

enum SchemaV1: VersionedSchema {
    static let versionIdentifier = Schema.Version(1, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self
    ]
}

// MARK: - DocumentEntity
// Accounting-safe local representation of a single invoice or expense document.
// All monetary fields are stored in MINOR units (agora/cent) to avoid floating-point drift.
// The UI layer converts to ILS on display only.

@Model
final class DocumentEntity {
    // MARK: Identity
    @Attribute(.unique) var id: String           // local UUID (stable across restarts)
    var backendDocumentId: String?               // server-assigned ID (nil until first push)

    // MARK: Classification
    var isIncome: Bool                           // true = income invoice, false = expense
    var documentType: String?                    // "tax_invoice" | "receipt" | "tax_invoice_receipt" | "proforma" | "credit_note"

    // MARK: Document Reference
    var invoiceNumber: String?                   // human-readable invoice/receipt number
    var supplierTaxId: String?                   // ע.מ. / ח.פ. of the issuing supplier
    var customerTaxId: String?                   // ע.מ. / ח.פ. of the receiving customer
    var allocationNumber: String?                // Israeli "מספר הקצאה" required for ₪25k+ invoices
    var supplierName: String?

    // MARK: Money (minor units — agorot; 100 agorot = ₪1)
    var currency: String                         // "ILS" (default), "USD", "EUR"
    var subtotalAmountMinor: Int64               // pre-VAT amount in agorot
    var vatAmountMinor: Int64                    // VAT in agorot
    var totalAmountMinor: Int64                  // subtotal + VAT in agorot
    var withholdingTaxAmountMinor: Int64         // nikui mas at source in agorot

    // MARK: Money (floating point — kept for legacy sync compatibility)
    var amount: Double { Double(subtotalAmountMinor) / 100 }
    var vatAmount: Double { Double(vatAmountMinor) / 100 }

    // MARK: VAT
    var vatDeductionRatio: Double                // 0.0–1.0 per Israeli VAT deduction rules
    var category: String?                        // "office" | "meals" | "transport" | etc.

    // MARK: Date & Period
    var issueDate: Date
    var taxPeriod: String                        // "YYYY-MM" or "YYYY-MM/YYYY-MM"

    // MARK: Status & Review
    var isDeleted: Bool                          // soft-delete; must always be excluded from accounting queries
    var needsReview: Bool                        // AI flagged for human review
    var reviewReasonsRaw: String?                // JSON array of review reason strings
    var validationStatus: String                 // "pending" | "valid" | "invalid" | "conflict"
    var duplicateGroupId: String?                // non-nil when dedup engine found a cluster

    // MARK: Document Source
    var sourceType: String?                      // "scanner" | "gmail" | "files" | "manual"
    var sourceUrl: String?                       // original URL (Drive, Gmail attachment, etc.)
    var imageLocalPath: String?                  // sandbox-relative path to cached image
    var checksum: String?                        // SHA-256 of the original file bytes

    // MARK: AI Extraction
    var rawOCRText: String?                      // raw Vision OCR output
    var rawLLMJSON: String?                      // raw Foundation Models / Gemini extraction JSON

    // MARK: Sync
    var syncState: String                        // "synced" | "localOnly" | "pendingUpload" | "conflict"
    var serverRevision: Int                      // monotonic; used for conflict detection
    var lastModifiedAt: Date
    var createdAt: Date

    // MARK: VAT Period (added SchemaV2)
    var vatPeriod: String?                       // e.g. "2025-01" or "2025-01/2025-02"
    var reportingPeriod: String?                 // "bimonthly" | "monthly"

    // MARK: Storage & Foreign Currency (added SchemaV4)
    var storageUrl: String?                      // Firebase Storage download URL for source file
    var storagePath: String?                     // Firebase Storage relative path
    var exchangeRate: Double?                    // rate used to convert original foreign amount → ILS
    var originalAmountMinor: Int64?              // original foreign-currency amount in minor units
    var vatExemptSupplier: Bool?                 // true = osek patur; VAT deduction blocked

    // MARK: Multi-Platform (added SchemaV5)
    var platformSource: String?                  // "ios" | "ipad" | "mac" — platform that created the record
    var attachmentLocalPath: String?             // sandbox-relative path to a user-attached receipt/file (distinct from imageLocalPath which stores the OCR scan image)

    // MARK: Transaction Review (added SchemaV9)
    var exclusionReason: String?                 // personal | duplicate | not_tax_relevant | wrong_business | other
    var exclusionNote: String?
    var excludedAt: Date?

    init(
        id: String = UUID().uuidString,
        isIncome: Bool,
        subtotalAmountMinor: Int64 = 0,
        vatAmountMinor: Int64 = 0,
        totalAmountMinor: Int64 = 0,
        withholdingTaxAmountMinor: Int64 = 0,
        vatDeductionRatio: Double = 1.0,
        currency: String = "ILS",
        category: String? = nil,
        supplierName: String? = nil,
        issueDate: Date = .now,
        taxPeriod: String = "",
        validationStatus: String = "pending",
        syncState: String = "localOnly",
        serverRevision: Int = 0
    ) {
        self.id = id
        self.isIncome = isIncome
        self.currency = currency
        self.subtotalAmountMinor = subtotalAmountMinor
        self.vatAmountMinor = vatAmountMinor
        self.totalAmountMinor = totalAmountMinor
        self.withholdingTaxAmountMinor = withholdingTaxAmountMinor
        self.vatDeductionRatio = vatDeductionRatio
        self.category = category
        self.supplierName = supplierName
        self.issueDate = issueDate
        self.taxPeriod = taxPeriod
        self.isDeleted = false
        self.needsReview = false
        self.validationStatus = validationStatus
        self.syncState = syncState
        self.serverRevision = serverRevision
        self.lastModifiedAt = .now
        self.createdAt = .now
    }

    // MARK: - Convenience setters (Double → minor units)

    func setAmount(_ value: Double) {
        subtotalAmountMinor = Int64(value * 100)
        totalAmountMinor = subtotalAmountMinor + vatAmountMinor
    }

    func setVAT(_ value: Double) {
        vatAmountMinor = Int64(value * 100)
        totalAmountMinor = subtotalAmountMinor + vatAmountMinor
    }
}

// MARK: - ReviewItemEntity

@Model
final class ReviewItemEntity {
    @Attribute(.unique) var id: String
    var documentID: String
    var suggestedCategory: String
    var confidence: Double
    var extractedFieldsJSON: Data           // JSON-encoded [String: String]
    var status: String                      // "pending" | "approved" | "rejected"
    var isConflict: Bool                    // true when sync produced a financial field conflict
    var createdAt: Date

    init(
        id: String = UUID().uuidString,
        documentID: String,
        suggestedCategory: String = "other",
        confidence: Double = 0,
        extractedFieldsJSON: Data = Data(),
        status: String = "pending",
        isConflict: Bool = false
    ) {
        self.id = id
        self.documentID = documentID
        self.suggestedCategory = suggestedCategory
        self.confidence = confidence
        self.extractedFieldsJSON = extractedFieldsJSON
        self.status = status
        self.isConflict = isConflict
        self.createdAt = .now
    }
}

// MARK: - AgentMessageEntity

@Model
final class AgentMessageEntity {
    @Attribute(.unique) var id: String
    var role: String                        // "user" | "assistant" | "tool"
    var content: String
    var toolName: String?
    var toolResultJSON: Data?
    var sessionID: String
    var createdAt: Date

    init(
        id: String = UUID().uuidString,
        role: String,
        content: String,
        toolName: String? = nil,
        toolResultJSON: Data? = nil,
        sessionID: String
    ) {
        self.id = id
        self.role = role
        self.content = content
        self.toolName = toolName
        self.toolResultJSON = toolResultJSON
        self.sessionID = sessionID
        self.createdAt = .now
    }
}

// MARK: - AppSettingsEntity (singleton — id = "default")

@Model
final class AppSettingsEntity {
    @Attribute(.unique) var id: String
    var businessName: String
    var businessNumber: String
    var vatFrequency: String                // "monthly" | "bimonthly"
    var vatExempt: Bool
    var gmailConnected: Bool
    var lastSyncAt: Date?

    // Per-entity sync cursors (added SchemaV6 — optional, implicit lightweight migration).
    // Using independent cursors avoids re-pulling entity types that haven't changed.
    var lastInvoiceSyncAt: Date?
    var lastExpenseSyncAt: Date?
    var lastTombstoneSyncAt: Date?

    // When the last full (non-incremental) pull completed — optional, implicit
    // lightweight migration. Drives the daily reconcile: foreground syncs are
    // incremental unless this is older than the reconcile interval.
    var lastFullPullAt: Date?

    static let singletonID = "default"

    init(
        businessName: String = "",
        businessNumber: String = "",
        vatFrequency: String = "bimonthly",
        vatExempt: Bool = false,
        gmailConnected: Bool = false,
        lastSyncAt: Date? = nil
    ) {
        self.id = AppSettingsEntity.singletonID
        self.businessName = businessName
        self.businessNumber = businessNumber
        self.vatFrequency = vatFrequency
        self.vatExempt = vatExempt
        self.gmailConnected = gmailConnected
        self.lastSyncAt = lastSyncAt
    }
}

extension AppSettingsEntity {
    @MainActor
    static func fetchOrCreate(in context: ModelContext) -> AppSettingsEntity {
        let id = AppSettingsEntity.singletonID
        let descriptor = FetchDescriptor<AppSettingsEntity>(predicate: #Predicate { $0.id == id })
        if let existing = try? context.fetch(descriptor).first {
            return existing
        }
        let settings = AppSettingsEntity()
        context.insert(settings)
        return settings
    }

    @MainActor
    static func updateGmailConnected(_ connected: Bool, in context: ModelContext) throws {
        let settings = fetchOrCreate(in: context)
        settings.gmailConnected = connected
        try context.save()
    }
}

// MARK: - Schema V3

enum SchemaV3: VersionedSchema {
    static let versionIdentifier = Schema.Version(3, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self,
        ExtractionJobEntity.self
    ]
}

// MARK: - Schema V5
// V4 was implicit (optional storageUrl/storagePath/exchangeRate/originalAmountMinor/vatExemptSupplier).
// V5 adds multi-platform tracking: platformSource and attachmentLocalPath.
// Both are optional — implicit lightweight migration handles them without a migration stage.

enum SchemaV5: VersionedSchema {
    static let versionIdentifier = Schema.Version(5, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self,
        ExtractionJobEntity.self
    ]
}

// MARK: - Schema V6
// V6 adds per-entity sync cursors to AppSettingsEntity:
//   lastInvoiceSyncAt, lastExpenseSyncAt, lastTombstoneSyncAt
// All optional — lightweight migration handles them automatically.

enum SchemaV6: VersionedSchema {
    static let versionIdentifier = Schema.Version(6, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self,
        ExtractionJobEntity.self
    ]
}

// MARK: - Schema V7
// V7 adds local-first accounting entities. Fields are optional/defaulted so
// migration remains lightweight for existing device stores.

enum SchemaV7: VersionedSchema {
    static let versionIdentifier = Schema.Version(7, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self,
        ExtractionJobEntity.self,
        TransactionEntity.self,
        TaxPeriodEntity.self,
        SourceImportEntity.self,
        AccountantPackageEntity.self
    ]
}

// MARK: - Schema V8
// V8 removes the local-first entities that had zero consumers after the dead
// transaction-matching/credit-import code (CreditCardImportService,
// TransactionMatcher, MissingDocumentDetector, AmountParser) was deleted.
// Their type definitions below (TransactionEntity, TaxPeriodEntity,
// SourceImportEntity) are kept ONLY so the historical SchemaV7 snapshot above
// stays accurate for on-device migration — do not use them or add them back
// to SchemaV8.models.

enum SchemaV8: VersionedSchema {
    static let versionIdentifier = Schema.Version(8, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self,
        ExtractionJobEntity.self,
        AccountantPackageEntity.self
    ]
}

// MARK: - Schema V9

enum SchemaV9: VersionedSchema {
    static let versionIdentifier = Schema.Version(9, 0, 0)
    static let models: [any PersistentModel.Type] = [
        DocumentEntity.self,
        DocumentFileEntity.self,
        ReviewItemEntity.self,
        AgentMessageEntity.self,
        AppSettingsEntity.self,
        SyncQueueItemEntity.self,
        ExtractionJobEntity.self,
        AccountantPackageEntity.self
    ]
}

@Model
final class DocumentFileEntity {
    @Attribute(.unique) var id: String
    var documentID: String
    var role: String
    var originalFileName: String
    var mimeType: String
    var size: Int64
    var checksum: String
    var source: String
    var storagePath: String?
    var storageUrl: String?
    var scanJobId: String?
    var driveFileId: String?
    var driveFileUrl: String?
    var gmailMessageId: String?
    var gmailThreadId: String?
    var gmailAttachmentId: String?
    var processingStatus: String
    var isPrimary: Bool
    var localPath: String?
    var createdAt: Date

    init(
        id: String = UUID().uuidString,
        documentID: String,
        role: String = "unknown",
        originalFileName: String,
        mimeType: String,
        size: Int64 = 0,
        checksum: String = "",
        source: String = "local",
        isPrimary: Bool = false
    ) {
        self.id = id
        self.documentID = documentID
        self.role = role
        self.originalFileName = originalFileName
        self.mimeType = mimeType
        self.size = size
        self.checksum = checksum
        self.source = source
        self.processingStatus = "stored"
        self.isPrimary = isPrimary
        self.createdAt = .now
    }
}

// MARK: - Legacy V7-only entities (do not use — historical schema only)
// Kept solely so SchemaV7.models above matches what actually shipped to
// devices. Removed from the live schema starting at SchemaV8.

@Model
final class TransactionEntity {
    @Attribute(.unique) var id: String
    var documentId: String?
    var sourceImportId: String?
    var counterpartyName: String?
    var transactionDate: Date
    var amountMinor: Int64
    var currency: String
    var reference: String?
    var direction: String
    var matchStatus: String
    var matchedDocumentId: String?
    var isDeleted: Bool
    var createdAt: Date

    init(
        id: String = UUID().uuidString,
        documentId: String? = nil,
        sourceImportId: String? = nil,
        counterpartyName: String? = nil,
        transactionDate: Date = .now,
        amountMinor: Int64 = 0,
        currency: String = "ILS",
        reference: String? = nil,
        direction: String = "expense",
        matchStatus: String = "unmatched",
        matchedDocumentId: String? = nil,
        isDeleted: Bool = false
    ) {
        self.id = id
        self.documentId = documentId
        self.sourceImportId = sourceImportId
        self.counterpartyName = counterpartyName
        self.transactionDate = transactionDate
        self.amountMinor = amountMinor
        self.currency = currency
        self.reference = reference
        self.direction = direction
        self.matchStatus = matchStatus
        self.matchedDocumentId = matchedDocumentId
        self.isDeleted = isDeleted
        self.createdAt = .now
    }
}

@Model
final class TaxPeriodEntity {
    @Attribute(.unique) var id: String
    var period: String
    var startDate: Date
    var endDate: Date
    var status: String
    var isDeleted: Bool
    var createdAt: Date

    init(
        id: String = UUID().uuidString,
        period: String,
        startDate: Date,
        endDate: Date,
        status: String = "open",
        isDeleted: Bool = false
    ) {
        self.id = id
        self.period = period
        self.startDate = startDate
        self.endDate = endDate
        self.status = status
        self.isDeleted = isDeleted
        self.createdAt = .now
    }
}

@Model
final class SourceImportEntity {
    @Attribute(.unique) var id: String
    var source: String
    var status: String
    var importedAt: Date
    var fileName: String?
    var checksum: String?
    var isDeleted: Bool

    init(
        id: String = UUID().uuidString,
        source: String,
        status: String = "pending",
        importedAt: Date = .now,
        fileName: String? = nil,
        checksum: String? = nil,
        isDeleted: Bool = false
    ) {
        self.id = id
        self.source = source
        self.status = status
        self.importedAt = importedAt
        self.fileName = fileName
        self.checksum = checksum
        self.isDeleted = isDeleted
    }
}

// MARK: - SyncQueueItemEntity

@Model
final class SyncQueueItemEntity {
    @Attribute(.unique) var id: String
    var entityType: String                  // "invoice" | "expense"
    var entityID: String
    var operation: String                   // "create" | "update" | "delete"
    var payloadJSON: Data
    var attempts: Int
    var lastAttemptAt: Date?
    var createdAt: Date

    init(
        id: String = UUID().uuidString,
        entityType: String,
        entityID: String,
        operation: String,
        payloadJSON: Data
    ) {
        self.id = id
        self.entityType = entityType
        self.entityID = entityID
        self.operation = operation
        self.payloadJSON = payloadJSON
        self.attempts = 0
        self.lastAttemptAt = nil
        self.createdAt = .now
    }
}

@Model
final class AccountantPackageEntity {
    @Attribute(.unique) var id: String
    var period: String
    var status: String
    var documentCount: Int
    var archiveLocalPath: String?
    var summaryLocalPath: String?
    var createdAt: Date
    var isDeleted: Bool

    init(
        id: String = UUID().uuidString,
        period: String,
        status: String = "created",
        documentCount: Int = 0,
        archiveLocalPath: String? = nil,
        summaryLocalPath: String? = nil,
        isDeleted: Bool = false
    ) {
        self.id = id
        self.period = period
        self.status = status
        self.documentCount = documentCount
        self.archiveLocalPath = archiveLocalPath
        self.summaryLocalPath = summaryLocalPath
        self.createdAt = .now
        self.isDeleted = isDeleted
    }
}
