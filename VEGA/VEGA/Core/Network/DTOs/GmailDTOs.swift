import Foundation

struct GmailScanRequest: Encodable, Sendable {
    let startDate: String
    let endDate: String
    let importNow: Bool?

    init(startDate: Date, endDate: Date, importNow: Bool? = nil) {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withFullDate]
        self.startDate = fmt.string(from: startDate)
        self.endDate   = fmt.string(from: endDate)
        self.importNow = importNow
    }

    enum CodingKeys: String, CodingKey {
        case startDate = "start_date"
        case endDate = "end_date"
        case importNow = "import_now"
    }
}

struct ScannedGmailMessage: Identifiable, Decodable, Sendable {
    let messageId: String
    let subject: String?
    let from: String?
    let date: String?
    let isIgnored: Bool
    let hasAttachment: Bool?
    let attachmentCount: Int?
    let snippet: String?

    var id: String { messageId }

    enum CodingKeys: String, CodingKey {
        case messageId = "message_id"
        case subject
        case from
        case date
        case isIgnored = "is_ignored"
        case hasAttachment = "has_attachment"
        case attachmentCount = "attachment_count"
        case snippet
    }

    enum LegacyCodingKeys: String, CodingKey {
        case messageId
        case senderEmail
        case senderName
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let legacyContainer = try decoder.container(keyedBy: LegacyCodingKeys.self)

        messageId = try container.decodeIfPresent(String.self, forKey: .messageId)
            ?? legacyContainer.decode(String.self, forKey: .messageId)
        subject = try container.decodeIfPresent(String.self, forKey: .subject)
        from = try container.decodeIfPresent(String.self, forKey: .from)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .senderEmail)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .senderName)
        date = try container.decodeIfPresent(String.self, forKey: .date)
        isIgnored = try container.decodeIfPresent(Bool.self, forKey: .isIgnored) ?? false
        hasAttachment = try container.decodeIfPresent(Bool.self, forKey: .hasAttachment)
        attachmentCount = try container.decodeIfPresent(Int.self, forKey: .attachmentCount)
        snippet = try container.decodeIfPresent(String.self, forKey: .snippet)
    }
}

struct GmailScanSummary: Codable, Sendable {
    let scanned: Int?
    let processed: Int?
    let review: Int?
    let failed: Int?
    let withAttachments: Int?
    let alreadyImported: Int?
    let aiIgnored: Int?

    enum CodingKeys: String, CodingKey {
        case scanned, processed, review, failed
        case withAttachments = "with_attachments"
        case alreadyImported = "already_imported"
        case aiIgnored = "ai_ignored"
    }

    enum LegacyCodingKeys: String, CodingKey {
        case withAttachments
        case alreadyImported
        case aiIgnored
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let legacyContainer = try decoder.container(keyedBy: LegacyCodingKeys.self)

        scanned = try container.decodeIfPresent(Int.self, forKey: .scanned)
        processed = try container.decodeIfPresent(Int.self, forKey: .processed)
        review = try container.decodeIfPresent(Int.self, forKey: .review)
        failed = try container.decodeIfPresent(Int.self, forKey: .failed)
        withAttachments = try container.decodeIfPresent(Int.self, forKey: .withAttachments)
            ?? legacyContainer.decodeIfPresent(Int.self, forKey: .withAttachments)
        alreadyImported = try container.decodeIfPresent(Int.self, forKey: .alreadyImported)
            ?? legacyContainer.decodeIfPresent(Int.self, forKey: .alreadyImported)
        aiIgnored = try container.decodeIfPresent(Int.self, forKey: .aiIgnored)
            ?? legacyContainer.decodeIfPresent(Int.self, forKey: .aiIgnored)
    }
}

struct GmailScanResponse: Decodable, Sendable {
    let messages: [ScannedGmailMessage]
    let summary: GmailScanSummary?
    let alreadyImported: Int?
    let aiIgnored: Int?
    let ok: Bool?
    let scanJobIds: [String]
    let taxSessionId: String?

    enum CodingKeys: String, CodingKey {
        case messages, summary
        case alreadyImported = "already_imported"
        case aiIgnored = "ai_ignored"
        case ok
        case scanJobIds = "scan_job_ids"
        case taxSessionId = "tax_session_id"
    }

    enum LegacyCodingKeys: String, CodingKey {
        case alreadyImported
        case aiIgnored
        case scanJobIds
        case taxSessionId
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let legacyContainer = try decoder.container(keyedBy: LegacyCodingKeys.self)

        messages = try container.decodeIfPresent([ScannedGmailMessage].self, forKey: .messages) ?? []
        summary = try container.decodeIfPresent(GmailScanSummary.self, forKey: .summary)
        alreadyImported = try container.decodeIfPresent(Int.self, forKey: .alreadyImported)
            ?? legacyContainer.decodeIfPresent(Int.self, forKey: .alreadyImported)
        aiIgnored = try container.decodeIfPresent(Int.self, forKey: .aiIgnored)
            ?? legacyContainer.decodeIfPresent(Int.self, forKey: .aiIgnored)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok)
        scanJobIds = try container.decodeIfPresent([String].self, forKey: .scanJobIds)
            ?? legacyContainer.decodeIfPresent([String].self, forKey: .scanJobIds)
            ?? []
        taxSessionId = try container.decodeIfPresent(String.self, forKey: .taxSessionId)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .taxSessionId)
    }
}

struct GmailImportToFeedRequest: Encodable, Sendable {
    let messageIds: [String]

    enum CodingKeys: String, CodingKey {
        case messageIds = "message_ids"
    }
}

struct GmailImportToFeedResponse: Decodable, Sendable {
    let ok: Bool
    let processed: Int?
    let queued: Int?
    let taxSessionId: String?
    let scanJobIds: [String]

    enum CodingKeys: String, CodingKey {
        case ok
        case processed
        case queued
        case taxSessionId = "tax_session_id"
        case scanJobIds = "scan_job_ids"
    }

    enum LegacyCodingKeys: String, CodingKey {
        case taxSessionId
        case scanJobIds
    }

    init(ok: Bool, processed: Int?, queued: Int?, taxSessionId: String?, scanJobIds: [String]) {
        self.ok = ok
        self.processed = processed
        self.queued = queued
        self.taxSessionId = taxSessionId
        self.scanJobIds = scanJobIds
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let legacyContainer = try decoder.container(keyedBy: LegacyCodingKeys.self)

        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        processed = try container.decodeIfPresent(Int.self, forKey: .processed)
        queued = try container.decodeIfPresent(Int.self, forKey: .queued)
        taxSessionId = try container.decodeIfPresent(String.self, forKey: .taxSessionId)
            ?? legacyContainer.decodeIfPresent(String.self, forKey: .taxSessionId)
        scanJobIds = try container.decodeIfPresent([String].self, forKey: .scanJobIds)
            ?? legacyContainer.decodeIfPresent([String].self, forKey: .scanJobIds)
            ?? []
    }
}

struct MobileGmailImportRequest: Encodable, Sendable {
    let startDate: String
    let endDate: String
    let selectedMessageIds: [String]?

    init(startDate: Date, endDate: Date, selectedMessageIds: [String]? = nil) {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withFullDate]
        self.startDate = fmt.string(from: startDate)
        self.endDate = fmt.string(from: endDate)
        self.selectedMessageIds = selectedMessageIds
    }

    enum CodingKeys: String, CodingKey {
        case startDate = "start_date"
        case endDate = "end_date"
        case selectedMessageIds = "selected_message_ids"
    }
}

struct MobileGmailImportSummary: Decodable, Sendable {
    let scanned: Int
    let queued: Int
    let processedMessages: Int
    let failed: Int
    let alreadyImported: Int

    enum CodingKeys: String, CodingKey {
        case scanned, queued, failed
        case processedMessages = "processed_messages"
        case alreadyImported = "already_imported"
    }
}

struct MobileGmailImportResponse: Decodable, Sendable {
    let status: String
    let taxSessionId: String?
    let scanJobIds: [String]
    let summary: MobileGmailImportSummary
    let warnings: [String]
    let retryable: Bool?

    enum CodingKeys: String, CodingKey {
        case status
        case taxSessionId = "tax_session_id"
        case scanJobIds = "scan_job_ids"
        case summary, warnings, retryable
    }
}

struct GmailConnectionStatus: Decodable, Sendable {
    let isConnected: Bool
    let email: String?
    let hasRefreshToken: Bool?

    enum CodingKeys: String, CodingKey {
        case isConnected = "is_connected"
        case connected
        case email
        case hasRefreshToken = "has_refresh_token"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        isConnected =
            try container.decodeIfPresent(Bool.self, forKey: .isConnected)
            ?? container.decodeIfPresent(Bool.self, forKey: .connected)
            ?? false
        email = try container.decodeIfPresent(String.self, forKey: .email)
        hasRefreshToken = try container.decodeIfPresent(Bool.self, forKey: .hasRefreshToken)
    }
}

struct GmailConnectionResponse: Decodable, Sendable {
    let connection: GmailConnectionStatus?
    let isConnected: Bool?
    let connected: Bool?
    let email: String?
    let authUrl: String?

    enum CodingKeys: String, CodingKey {
        case connection
        case isConnected = "is_connected"
        case connected
        case email
        case authUrl = "auth_url"
    }

    /// True when the backend reports an active Google/Gmail OAuth link for this user.
    var isLinked: Bool {
        connection?.isConnected == true
            || isConnected == true
            || connected == true
    }
}
