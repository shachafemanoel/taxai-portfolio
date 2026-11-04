import Foundation

/// Runtime feature flags for the local-first refactor.
/// Production defaults preserve existing server-sync behavior.
enum FeatureFlags {

    /// When true, SwiftData is canonical and server accounting routes are skipped.
    static var localFirstMode: Bool {
        #if LOCAL_FIRST_MVP
        return true
        #else
        return false
        #endif
    }


    static var serverSyncEnabled: Bool {
        if localFirstMode { return false }
        return true
    }

    /// Server-side Gemini extraction assist (upload/process pipeline).
    /// Intentionally `false` in PR 1 — not wired into runtime; enabling is a future PR.
    static var serverExtractionAssistEnabled: Bool {
        false
    }

    static var serverTaxRefreshEnabled: Bool {
        if localFirstMode { return false }
        return true
    }

    static var serverExportEnabled: Bool {
        if localFirstMode { return false }
        return true
    }

    /// Google Drive export via connector backend.
    static var connectorDriveExportEnabled: Bool {
        if localFirstMode { return true }
        return false
    }

    /// Legacy server accounting API (sessions, VAT period-summary, exports).
    static var serverLegacyAccountingEnabled: Bool {
        !localFirstMode
    }
}
