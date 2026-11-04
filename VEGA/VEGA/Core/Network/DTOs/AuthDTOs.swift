import Foundation

struct MobileConnectRequest: Codable, Sendable {
    let serverAuthCode: String

    enum CodingKeys: String, CodingKey {
        case serverAuthCode = "server_auth_code"
    }
}

struct MobileConnectResponse: Codable, Sendable {
    let ok: Bool
    let userId: String
    let hasRefreshToken: Bool
    let hasAccessToken: Bool
    let expiresAt: Date?
    let connectedAt: Date?

    enum CodingKeys: String, CodingKey {
        case ok
        case userId = "user_id"
        case hasRefreshToken = "has_refresh_token"
        case hasAccessToken = "has_access_token"
        case expiresAt = "expires_at"
        case connectedAt = "connected_at"
    }
}
