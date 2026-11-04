import Foundation
import SwiftData

/// Persists a pending Vision extraction job across app restarts.
/// One row per document that arrived via Gmail import and needs on-device or server extraction.
@Model
final class ExtractionJobEntity {
    @Attribute(.unique) var id: String      // matches DocumentRecord.id from backend
    var pdfDataPath: String?                // sandbox path where PDF bytes were cached
    var status: String                      // "pending" | "processing" | "completed" | "failed"
    var attempts: Int
    var lastAttemptAt: Date?
    var confidence: Double                  // last known on-device confidence (0 = not yet run)
    var createdAt: Date

    init(
        id: String,
        pdfDataPath: String? = nil,
        status: String = "pending",
        attempts: Int = 0,
        confidence: Double = 0
    ) {
        self.id = id
        self.pdfDataPath = pdfDataPath
        self.status = status
        self.attempts = attempts
        self.confidence = confidence
        self.createdAt = .now
    }
}
