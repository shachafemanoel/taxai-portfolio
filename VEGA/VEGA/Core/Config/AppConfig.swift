import Foundation

// MARK: - AppConfig

/// Centralised configuration. All values from Info.plist / build settings.
enum AppConfig {
    static var apiBaseURL: URL {
        guard let urlString = Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String,
              let url = URL(string: urlString) else {
            preconditionFailure("API_BASE_URL is missing or invalid in Info.plist")
        }
        return url
    }

    /// When `true`, `ReviewQueueService` calls `/api/sessions/current/review-queue`
    /// instead of the legacy `/api/review-queue`. Flip to `true` after verifying on device.
    static let useSessionScopedReviewQueue: Bool = false
}
