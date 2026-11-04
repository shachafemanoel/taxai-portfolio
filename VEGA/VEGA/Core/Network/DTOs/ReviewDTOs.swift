import Foundation

// MARK: - Review Queue
// Matches GET /api/review-queue response shape (withTaxContext)

struct ReviewItemDTO: Codable, Sendable {
    let id: String
    let kind: String              // "invoice" | "expense"
    let entityId: String?
    let title: String?
    let subtitle: String?
    let amount: Double?
    let aiStatus: String?
    let issues: [String]?
    let createdAt: String?
    let gmailMessageId: String?
    let recordDate: String?
    let currentCounterpartyName: String?
    let currentAmount: Double?
    let currentVat: Double?
    let currentTotalAmount: Double?
    let currentInvoiceNumber: String?
    let currentTaxId: String?
    let currentCategory: String?
    let currentCurrency: String?
    let currentDocumentType: String?

    // Convenience accessors used in UI
    var supplierName: String? { currentCounterpartyName ?? title }
    var displayAmount: Double { currentTotalAmount ?? currentAmount ?? amount ?? 0 }
    var confidence: Double {
        // Derive confidence from aiStatus: high/medium/low
        switch aiStatus?.lowercased() {
        case "approved", "high": return 0.9
        case "medium": return 0.6
        case "low", "needs_review": return 0.3
        default: return 0.5
        }
    }

    // /api/review-queue uses NextResponse.json() directly (no snakeCaseKeys conversion),
    // so field names arrive as camelCase. No CodingKeys remapping needed.
}

struct ReviewQueueResponse: Codable, Sendable {
    let items: [ReviewItemDTO]
}

struct ReviewActionRequest: Codable, Sendable {
    let action: String            // "approve" | "reject" | "patch"
    let data: [String: String]?
}

struct ReviewActionResponse: Codable, Sendable {
    // Backend returns result of performReviewAction(); field names vary
    let ok: Bool?
    let success: Bool?
    let documentId: String?

    var isSuccess: Bool { ok == true || success == true }

    // /api/review-queue/[id]/action uses NextResponse.json() — camelCase keys.
    // documentId is optional and not used for action flow logic.
}

struct BulkActionRequest: Codable, Sendable {
    let itemIds: [String]
    let action: String

    enum CodingKeys: String, CodingKey {
        case itemIds = "item_ids"
        case action
    }
}

struct BulkActionResponse: Codable, Sendable {
    let success: Int?
    let failed: Int?
}
