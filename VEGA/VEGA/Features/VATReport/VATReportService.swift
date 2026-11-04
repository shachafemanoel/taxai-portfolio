import Foundation

struct VATReportService: Sendable {
    private let apiClient: APIClient

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    func approveSession(id: String) async throws -> ApproveSessionResponseDTO {
        struct Empty: Encodable {}
        return try await apiClient.postEnveloped(.sessionApprove(id: id), body: Empty(), responseType: ApproveSessionResponseDTO.self)
    }

    func reopenSession(id: String, force: Bool = false) async throws -> ReopenSessionResponseDTO {
        struct Body: Encodable { let force: Bool }
        return try await apiClient.postEnveloped(.sessionReopen(id: id), body: Body(force: force), responseType: ReopenSessionResponseDTO.self)
    }

    func createShare(sessionId: String, accountantEmail: String? = nil, ttlDays: Int = 30) async throws -> ReportShareDTO {
        struct Body: Encodable {
            let accountant_email: String?
            let ttl_days: Int
        }
        return try await apiClient.postEnveloped(.sessionShare(id: sessionId), body: Body(accountant_email: accountantEmail, ttl_days: ttlDays), responseType: ReportShareDTO.self)
    }

    func revokeShare(sessionId: String) async throws {
        struct Empty: Decodable {}
        _ = try await apiClient.deleteEnveloped(.sessionShare(id: sessionId), responseType: Empty.self)
    }

    func deleteDocument(documentId: String) async throws {
        struct Result: Decodable { let deleted: Bool }
        _ = try await apiClient.deleteMobile(.mobileDocumentAction(documentId: documentId), responseType: Result.self)
    }

    func sendShareEmail(sessionId: String, accountantEmail: String) async throws -> ShareEmailResponseDTO {
        struct Body: Encodable { let accountant_email: String }
        return try await apiClient.postEnveloped(.sessionShareEmail(id: sessionId), body: Body(accountant_email: accountantEmail), responseType: ShareEmailResponseDTO.self)
    }

    func getCategoryReview(period: String) async throws -> CategoryReviewPageDTO {
        try await apiClient.getEnveloped(.categoryReview(period: period), responseType: CategoryReviewPageDTO.self)
    }

    func submitCategoryChanges(changes: [CategoryChangeDTO]) async throws -> CategoryBulkResultDTO {
        let body = CategoryBulkRequestDTO(changes: changes)
        return try await apiClient.postEnveloped(.categoryReviewBulk, body: body, responseType: CategoryBulkResultDTO.self)
    }
}
