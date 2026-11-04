import Foundation

struct AutomationService: Sendable {
    private let apiClient: APIClient

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    func getPreferences() async throws -> AutomationPreferencesDTO {
        try await apiClient.getEnveloped(.automationPreferences, responseType: AutomationPreferencesDTO.self)
    }

    func updatePreferences(_ patch: AutomationPreferencesPatch) async throws -> AutomationPreferencesDTO {
        try await apiClient.patchEnveloped(.automationPreferences, body: patch, responseType: AutomationPreferencesDTO.self)
    }

    func getFeed(limit: Int = 20, cursor: String? = nil) async throws -> AutomationFeedPageDTO {
        try await apiClient.getEnveloped(.automationFeed(limit: limit, cursor: cursor), responseType: AutomationFeedPageDTO.self)
    }
}

/// Typed patch body — only the fields that AutomationSettingsStore needs to toggle.
struct AutomationPreferencesPatch: Encodable, Sendable {
    var gmailAutoImportEnabled: Bool? = nil
    var gmailScanFrequency: String? = nil
    var autoDraftVatReport: Bool? = nil
    var notifyEmail: Bool? = nil

    enum CodingKeys: String, CodingKey {
        case gmailAutoImportEnabled = "gmail_auto_import_enabled"
        case gmailScanFrequency = "gmail_scan_frequency"
        case autoDraftVatReport = "auto_draft_vat_report"
        case notifyEmail = "notify_email"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        if let v = gmailAutoImportEnabled  { try c.encode(v, forKey: .gmailAutoImportEnabled) }
        if let v = gmailScanFrequency      { try c.encode(v, forKey: .gmailScanFrequency) }
        if let v = autoDraftVatReport      { try c.encode(v, forKey: .autoDraftVatReport) }
        if let v = notifyEmail             { try c.encode(v, forKey: .notifyEmail) }
    }
}
