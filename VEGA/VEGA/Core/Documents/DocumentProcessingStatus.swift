import Foundation

// MARK: - Canonical Document Processing Status

/// Canonical lifecycle status for a document being processed by the mobile backend.
///
/// Raw values match the strings returned by `MobileDocumentPreview.status`
/// from `GET /api/mobile/documents/process/{documentId}`.
///
/// iOS code MUST use this enum instead of raw string comparisons.
/// The `init(normalizing:)` initializer handles legacy values from older backends.
enum DocumentProcessingStatus: String, Codable, Equatable, Sendable {
    /// Document is being processed by AI — show a progress indicator.
    case draft = "draft"

    /// AI finished but the document has validation issues — show review prompt.
    case needsReview = "needsReview"

    /// AI finished and document looks good — show Approve / Reject CTA.
    case readyForUserApproval = "readyForUserApproval"

    /// Backend has linked this scan job to a persisted invoice/expense record.
    case persisted = "persisted"

    /// Exact or near-duplicate of an already-approved document.
    case duplicate = "duplicate"

    /// Unrecoverable processing error — show error state with retry option.
    case failed = "failed"
}

// MARK: - Legacy normalization

extension DocumentProcessingStatus {
    /// Initialize from any raw string, including legacy values from older backend versions.
    /// Unknown strings default to `.needsReview` so they surface for user inspection.
    init(normalizing rawValue: String) {
        switch rawValue {
        // Current canonical values
        case "draft":
            self = .draft
        case "needsReview", "needs_review":
            self = .needsReview
        case "readyForUserApproval", "ready_for_user_approval", "ready_to_approve":
            self = .readyForUserApproval
        case "duplicate":
            self = .duplicate
        case "failed", "rejected":
            self = .failed

        // Legacy ScanJob status strings that may leak through older backends
        case "pending", "uploaded", "queued", "processing":
            self = .draft
        case "processed", "review":
            // 'processed' and 'review' are legacy backend values that now mean 'readyForUserApproval'
            self = .readyForUserApproval
        case "approved", "completed", "persisted":
            self = .persisted

        default:
            // Unknown status: surface for human review rather than silently hiding
            self = .needsReview
        }
    }
}

// MARK: - Computed UI properties

extension DocumentProcessingStatus {
    /// True when the document is still being processed and no user action is needed yet.
    var isProcessing: Bool { self == .draft }

    /// True when the document requires user attention (review, approve, or fix).
    var requiresUserAction: Bool { self == .needsReview || self == .readyForUserApproval }

    /// True when the Approve / Reject CTA should be shown.
    var isReadyToApprove: Bool { self == .readyForUserApproval }

    /// True when the document cannot be approved and shows an error state.
    var isTerminalFailure: Bool { self == .failed || self == .duplicate }

    /// SF Symbol name for the status indicator icon.
    var iconName: String {
        switch self {
        case .draft:                return "arrow.clockwise"
        case .needsReview:          return "exclamationmark.triangle.fill"
        case .readyForUserApproval: return "checkmark.circle"
        case .persisted:            return "checkmark.seal.fill"
        case .duplicate:            return "doc.on.doc.fill"
        case .failed:               return "xmark.circle.fill"
        }
    }
}
