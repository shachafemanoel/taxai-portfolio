import Foundation

struct ReportShareDTO: Codable, Sendable {
    let token: String
    let url: String
    let expiresAt: String

    enum CodingKeys: String, CodingKey {
        case token, url
        case expiresAt = "expires_at"
    }
}

struct ApproveSessionResponseDTO: Codable, Sendable {
    let sessionId: String
    let status: String
    let snapshotId: String
    let approvedAt: String

    enum CodingKeys: String, CodingKey {
        case sessionId = "session_id"
        case status
        case snapshotId = "snapshot_id"
        case approvedAt = "approved_at"
    }
}

struct ReopenSessionResponseDTO: Codable, Sendable {
    let sessionId: String
    let status: String

    enum CodingKeys: String, CodingKey {
        case sessionId = "session_id"
        case status
    }
}

struct ShareEmailResponseDTO: Codable, Sendable {
    let sent: Bool
    let token: String
}
