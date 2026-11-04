import Foundation
import os
import SwiftData

enum ModelContainerFactory {
    struct ContainerResult {
        let container: ModelContainer
        let didFallback: Bool
        let errorDescription: String?
    }

    // App Group used for data sharing with widgets / extensions on iOS/iPadOS.
    // Disabled by default so personal/device builds without the entitlement do not probe
    // App Group APIs and emit entitlement warnings.
    private static let appGroupIdentifier = "group.com.autoinvoice.vega"
    private static var shouldUseAppGroupStorage: Bool {
        Bundle.main.object(forInfoDictionaryKey: "VEGA_ENABLE_APP_GROUP_STORAGE") as? Bool == true
    }

    nonisolated(unsafe) private(set) static var lastRecoveryMessage: String?

    /// On-disk container used in production.
    static func makeContainer() -> ModelContainer {
        makeContainerResult().container
    }

    @MainActor
    static func migrateLegacyRelatedFiles(in container: ModelContainer) {
        let context = ModelContext(container)
        let documents = (try? context.fetch(FetchDescriptor<DocumentEntity>(predicate: #Predicate { _ in true }))) ?? []
        let files = (try? context.fetch(FetchDescriptor<DocumentFileEntity>(predicate: #Predicate { _ in true }))) ?? []
        let filesByDocument = Dictionary(grouping: files, by: \.documentID)
        for document in documents {
            let existingFiles = filesByDocument[document.id] ?? []
            if !existingFiles.isEmpty {
                let primary = existingFiles.first(where: \.isPrimary)
                    ?? existingFiles.first(where: { $0.role == "tax_document" })
                    ?? existingFiles[0]
                for file in existingFiles {
                    file.isPrimary = file.id == primary.id
                }
                continue
            }
            let path = document.attachmentLocalPath ?? document.imageLocalPath ?? document.storagePath
            let url = document.storageUrl ?? document.sourceUrl
            guard path != nil || url != nil else { continue }
            let filename = path.map { URL(fileURLWithPath: $0).lastPathComponent }
                ?? url.flatMap { URL(string: $0)?.lastPathComponent }
                ?? "document.pdf"
            let mimeType = filename.lowercased().hasSuffix(".pdf") ? "application/pdf" : "image/jpeg"
            let file = DocumentFileEntity(
                id: "legacy-\(document.id)",
                documentID: document.id,
                role: "tax_document",
                originalFileName: filename,
                mimeType: mimeType,
                checksum: document.checksum ?? "",
                source: document.sourceType ?? "legacy",
                isPrimary: true
            )
            file.localPath = document.attachmentLocalPath ?? document.imageLocalPath
            file.storagePath = document.storagePath
            file.storageUrl = document.storageUrl ?? document.sourceUrl
            context.insert(file)
        }
        try? context.save()
    }

    /// Builds a platform-appropriate ModelConfiguration.
    /// • iOS / iPadOS: App Group container when entitlement is provisioned (checked via
    ///   FileManager), otherwise falls back to the app sandbox Documents directory.
    ///   To enable widget/extension data sharing, add "group.com.autoinvoice.vega" under
    ///   Signing & Capabilities → App Groups in Xcode, then rebuild.
    /// • macOS: default application support directory.
    private static func makeConfiguration(schema: Schema) -> ModelConfiguration {
        #if os(iOS)
        // Only use the App Group container when explicitly enabled and provisioned.
        // containerURL(forSecurityApplicationGroupIdentifier:) returns nil when absent,
        // whereas ModelConfiguration(groupContainer: .identifier(...)) fatals.
        if shouldUseAppGroupStorage,
           FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier) != nil {
            return ModelConfiguration(
                "VEGA",
                schema: schema,
                isStoredInMemoryOnly: false,
                groupContainer: .identifier(appGroupIdentifier)
            )
        }
        #endif
        return ModelConfiguration("VEGA", schema: schema, isStoredInMemoryOnly: false)
    }

    static func makeContainerResult(
        openPersistent: ((Schema, ModelConfiguration) throws -> ModelContainer)? = nil
    ) -> ContainerResult {
        let schema = Schema(SchemaV9.models)
        let config = makeConfiguration(schema: schema)
        do {
            // No explicit migration plan — SwiftData's implicit lightweight migration handles
            // adding new tables (ExtractionJobEntity) and optional columns (V4/V5 fields).
            // The explicit plan threw an uncatchable ObjC exception when schema version hashes
            // didn't align, so we rely on implicit lightweight migration throughout.
            let container = try openPersistent?(schema, config)
                ?? ModelContainer(for: schema, configurations: config)
            lastRecoveryMessage = nil
            // #region agent log
            DebugAgentLog.emit(
                hypothesisId: "C",
                location: "ModelContainerFactory.swift:makeContainerResult",
                message: "persistent container opened",
                data: ["didFallback": "false", "storeURL": config.url.lastPathComponent]
            )
            // #endregion
            return ContainerResult(container: container, didFallback: false, errorDescription: nil)
        } catch {
            let migrationError = String(describing: error)
            Logger.persistence.warning("Migration failed, attempting store reset: \(migrationError, privacy: .public)")

            // Move the corrupted store aside (not deleted) so data is recoverable.
            // Only attempt when openPersistent is nil (production path); skip for test overrides.
            if openPersistent == nil {
                let storeURL = config.url
                let shmURL = storeURL.deletingLastPathComponent()
                    .appendingPathComponent(storeURL.lastPathComponent + "-shm")
                let walURL = storeURL.deletingLastPathComponent()
                    .appendingPathComponent(storeURL.lastPathComponent + "-wal")
                let timestamp = Int(Date().timeIntervalSince1970)
                for fileURL in [storeURL, shmURL, walURL]
                where FileManager.default.fileExists(atPath: fileURL.path) {
                    let rescue = fileURL.deletingLastPathComponent()
                        .appendingPathComponent("failed-\(timestamp)-\(fileURL.lastPathComponent)")
                    try? FileManager.default.moveItem(at: fileURL, to: rescue)
                }
                // Try once more with a freshly deleted store — no migration plan needed.
                if let fresh = try? ModelContainer(for: schema, configurations: config) {
                    let message = "Local cache was reset after a migration error. Full resync in progress."
                    lastRecoveryMessage = message
                    Logger.persistence.warning("\(message, privacy: .public)")
                    // #region agent log
                    DebugAgentLog.emit(
                        hypothesisId: "C",
                        location: "ModelContainerFactory.swift:storeReset",
                        message: "store reset after migration error",
                        data: ["error": migrationError, "didFallback": "false"]
                    )
                    // #endregion
                    return ContainerResult(container: fresh, didFallback: false, errorDescription: migrationError)
                }
            }

            let message = "Local cache could not be opened. Using temporary cache; full resync required."
            lastRecoveryMessage = message
            Logger.persistence.error("\(message) \(error)")
            // #region agent log
            DebugAgentLog.emit(
                hypothesisId: "C",
                location: "ModelContainerFactory.swift:inMemoryFallback",
                message: "in-memory fallback after persistent open failed",
                data: ["error": migrationError, "didFallback": "true"]
            )
            // #endregion
            return ContainerResult(
                container: makeInMemoryContainer(),
                didFallback: true,
                errorDescription: migrationError
            )
        }
    }

    /// Removes all SwiftData records that are flagged as deleted on the server.
    /// Called once on app startup so stale tombstones never appear in the UI
    /// before the first foreground sync pulls the canonical server state.
    @MainActor
    static func clearDeletedRecords(in container: ModelContainer) {
        let context = ModelContext(container)
        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { $0.isDeleted == true }
        )
        if let toDelete = try? context.fetch(descriptor), !toDelete.isEmpty {
            toDelete.forEach { context.delete($0) }
            try? context.save()
            Logger.persistence.info("clearDeletedRecords: removed \(toDelete.count) tombstones from SwiftData")
        }
    }

    /// In-memory container for previews, unit tests, and migration-failure fallback.
    /// No migration plan is needed — in-memory stores start fresh every time.
    static func makeInMemoryContainer() -> ModelContainer {
        let schema = Schema(SchemaV9.models)
        let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        do {
            return try ModelContainer(for: schema, configurations: config)
        } catch {
            // In-memory container creation cannot fail under normal conditions.
            // If the schema itself is invalid the app cannot function — crash with a clear message.
            fatalError("Schema is invalid — cannot create in-memory ModelContainer: \(error)")
        }
    }

    #if DEBUG
    /// On-disk store URL for debug-only legacy repair / reset tools. Not used in production paths.
    static var persistentStoreURLForDebug: URL {
        let schema = Schema(SchemaV9.models)
        return makeConfiguration(schema: schema).url
    }
    #endif
}
