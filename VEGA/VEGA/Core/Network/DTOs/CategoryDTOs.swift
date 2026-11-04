import Foundation

struct CategoryHistoryEntryDTO: Codable, Sendable {
    let fromCategory: String
    let toCategory: String
    let changedBy: String
    let changedAt: String
    let reason: String?

    enum CodingKeys: String, CodingKey {
        case fromCategory = "from_category"
        case toCategory = "to_category"
        case changedBy = "changed_by"
        case changedAt = "changed_at"
        case reason
    }
}

struct CategoryReviewItemDTO: Identifiable, Decodable, Sendable {
    let documentId: String
    let docType: String       // "invoice" | "expense"
    let vendor: String?
    let date: String?
    let amount: Double        // ILS (not agorot)
    let vat: Double
    let category: String?
    let categoryHistoryCount: Int

    var id: String { documentId }

    enum CodingKeys: String, CodingKey {
        case documentId = "document_id"
        case docType = "doc_type"
        case vendor, date, amount, vat, category
        case categoryHistoryCount = "category_history_count"
    }
}

struct CategoryReviewPageDTO: Decodable, Sendable {
    let items: [CategoryReviewItemDTO]
    let total: Int
}

struct CategoryChangeDTO: Encodable, Sendable {
    let documentId: String
    let toCategory: String
    let reason: String?

    enum CodingKeys: String, CodingKey {
        case documentId = "document_id"
        case toCategory = "to_category"
        case reason
    }
}

struct CategoryBulkRequestDTO: Encodable, Sendable {
    let changes: [CategoryChangeDTO]
}

struct CategoryChangeResultDTO: Decodable, Sendable {
    let documentId: String
    let ok: Bool
    let error: String?

    enum CodingKeys: String, CodingKey {
        case documentId = "document_id"
        case ok, error
    }
}

struct CategoryBulkResultDTO: Decodable, Sendable {
    let results: [CategoryChangeResultDTO]
    let applied: Int
    let failed: Int
}
