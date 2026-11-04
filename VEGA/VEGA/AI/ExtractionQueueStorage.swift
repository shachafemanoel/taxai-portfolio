import Foundation
import os

/// Manages durable PDF storage for the extraction queue.
/// PDFs live in Application Support/extraction-queue/ — survives app restarts unlike /tmp.
actor ExtractionQueueStorage {
    static let shared = ExtractionQueueStorage()

    private let queueDir: URL
    private let logger = Logger(subsystem: "com.autoinvoice.vega", category: "ExtractionQueueStorage")

    init() {
        let appSupport = FileManager.default
            .urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        queueDir = appSupport.appendingPathComponent("extraction-queue")
        try? FileManager.default.createDirectory(at: queueDir, withIntermediateDirectories: true)
    }

    func store(data: Data, id: String) throws -> URL {
        let url = queueDir.appendingPathComponent("\(id).pdf")
        try data.write(to: url, options: .atomic)
        return url
    }

    func load(id: String) -> Data? {
        let url = queueDir.appendingPathComponent("\(id).pdf")
        return try? Data(contentsOf: url)
    }

    func delete(id: String) {
        let url = queueDir.appendingPathComponent("\(id).pdf")
        try? FileManager.default.removeItem(at: url)
    }

    /// Removes PDFs older than `days` days to prevent unbounded disk growth.
    func cleanupOldFiles(olderThan days: Int = 7) {
        guard let files = try? FileManager.default.contentsOfDirectory(
            at: queueDir, includingPropertiesForKeys: [.creationDateKey]
        ) else { return }
        let cutoff = Date().addingTimeInterval(-Double(days) * 86_400)
        for file in files {
            let created = (try? file.resourceValues(forKeys: [.creationDateKey]))?.creationDate
            if let created, created < cutoff {
                try? FileManager.default.removeItem(at: file)
                logger.debug("Removed stale extraction PDF: \(file.lastPathComponent, privacy: .public)")
            }
        }
    }
}
