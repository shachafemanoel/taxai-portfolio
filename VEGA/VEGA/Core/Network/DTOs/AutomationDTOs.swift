import Foundation

struct AutomationPreferencesDTO: Codable, Sendable {
    var gmailAutoImportEnabled: Bool
    var gmailScanFrequency: String
    var gmailSenderAllowlist: [String]
    var gmailLastHistoryId: String?
    var gmailLastScannedInternalDate: Double?
    var autoDraftVatReport: Bool
    var notifyEmail: Bool
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case gmailAutoImportEnabled = "gmail_auto_import_enabled"
        case gmailScanFrequency = "gmail_scan_frequency"
        case gmailSenderAllowlist = "gmail_sender_allowlist"
        case gmailLastHistoryId = "gmail_last_history_id"
        case gmailLastScannedInternalDate = "gmail_last_scanned_internal_date"
        case autoDraftVatReport = "auto_draft_vat_report"
        case notifyEmail = "notify_email"
        case updatedAt = "updated_at"
    }
}

struct AutomationRunStatsDTO: Codable, Sendable {
    let documentsFound: Int
    let documentsImported: Int
    let documentsSkipped: Int
    let errors: Int

    enum CodingKeys: String, CodingKey {
        case documentsFound = "documents_found"
        case documentsImported = "documents_imported"
        case documentsSkipped = "documents_skipped"
        case errors
    }
}

struct AutomationRunDTO: Identifiable, Codable, Sendable {
    let id: String
    let type: String
    let status: String
    let trigger: String
    let idempotencyKey: String
    let startedAt: String
    let finishedAt: String?
    let stats: AutomationRunStatsDTO
    let errorMessage: String?

    enum CodingKeys: String, CodingKey {
        case id, type, status, trigger
        case idempotencyKey = "idempotency_key"
        case startedAt = "started_at"
        case finishedAt = "finished_at"
        case stats
        case errorMessage = "error_message"
    }
}

struct AutomationFeedItemDTO: Identifiable, Codable, Sendable {
    let id: String
    let kind: String
    let type: String?
    let status: String
    let title: String
    let occurredAt: String
    let stats: AutomationRunStatsDTO?
    let documentId: String?

    enum CodingKeys: String, CodingKey {
        case id, kind, type, status, title
        case occurredAt = "occurred_at"
        case stats
        case documentId = "document_id"
    }
}

struct AutomationFeedPageDTO: Codable, Sendable {
    let items: [AutomationFeedItemDTO]
    let nextCursor: String?

    enum CodingKeys: String, CodingKey {
        case items
        case nextCursor = "next_cursor"
    }
}
