import Foundation
import os
import SwiftData
#if canImport(UIKit)
import UIKit
#endif

@MainActor
final class SyncEngine {
    enum Trigger { case foreground, background, manual, postUpload }

    /// "ios" | "ipad" | "mac" — evaluated on the main actor (SyncEngine is @MainActor).
    private static var platformSource: String {
        #if os(macOS)
        return "mac"
        #elseif canImport(UIKit)
        return UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "ios"
        #else
        return "ios"
        #endif
    }

    private let apiClient: APIClient
    private let container: ModelContainer

    nonisolated(unsafe) private static let iso8601Out: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    init(apiClient: APIClient, container: ModelContainer) {
        self.apiClient = apiClient
        self.container = container
    }

    // MARK: - Entry Point

    func sync(trigger: Trigger) async throws {
        Logger.sync.info("Sync started trigger=\(String(describing: trigger), privacy: .public)")
        let context = container.mainContext

        let settings = try fetchOrCreateSettings(context)
        let forceFullPull = Self.shouldForceFullPull(
            trigger: trigger,
            lastSyncAt: settings.lastSyncAt,
            lastFullPullAt: settings.lastFullPullAt
        )

        // Per-entity cursors: nil forces a full pull for that entity.
        let toStr: (Date?) -> String? = { date in
            forceFullPull ? nil : date.map { SyncEngine.iso8601Out.string(from: $0) }
        }
        let invoiceSince   = toStr(settings.lastInvoiceSyncAt)
        let expenseSince   = toStr(settings.lastExpenseSyncAt)
        let tombstoneSince = toStr(settings.lastTombstoneSyncAt)
        let sessionSince   = toStr(settings.lastSyncAt)

        Logger.sync.debug("Sync window force=\(forceFullPull) invoiceSince=\(invoiceSince ?? "nil", privacy: .public)")

        // Order matters: tombstones before data so deletes win over new pulls.
        let sessionWatermark = try await pullSessions(since: sessionSince, force: forceFullPull)
        let tombstoneWatermark = try await pullTombstones(since: tombstoneSince, context: context)
        let invoiceWatermark = try await pullInvoices(since: invoiceSince, force: forceFullPull, context: context)
        let expenseWatermark = try await pullExpenses(since: expenseSince, force: forceFullPull, context: context)
        drainStaleConflictBacklogIfNeeded(context: context)
        try await pushPending(context: context)
        try collapseDuplicateBackendDocuments(context: context)

        settings.lastSyncAt = sessionWatermark
        settings.lastInvoiceSyncAt = invoiceWatermark
        settings.lastExpenseSyncAt = expenseWatermark
        settings.lastTombstoneSyncAt = tombstoneWatermark
        if forceFullPull {
            // Server time, so the daily reconcile schedule is clock-skew safe.
            settings.lastFullPullAt = invoiceWatermark
        }
        try context.save()
        Logger.sync.info("Sync completed trigger=\(String(describing: trigger), privacy: .public)")
        // #region agent log
        let allDocs = (try? context.fetch(FetchDescriptor<DocumentEntity>())) ?? []
        let backendIds = allDocs.compactMap(\.backendDocumentId)
        let duplicateIds = Dictionary(grouping: backendIds, by: { $0 })
            .filter { $1.count > 1 }
            .map(\.key)
        DebugAgentLog.emit(
            hypothesisId: duplicateIds.isEmpty ? "E" : "A",
            location: "SyncEngine.swift:sync",
            message: "sync completed",
            data: [
                "trigger": String(describing: trigger),
                "docCount": String(allDocs.count),
                "backendIdCount": String(backendIds.count),
                "duplicateBackendIds": duplicateIds.prefix(5).joined(separator: ","),
                "duplicateCount": String(duplicateIds.count)
            ]
        )
        // #endregion
    }

    /// Full pulls are expensive (entire dataset at 50/page + all tombstones).
    /// Now that cursors are server-issued watermarks, incremental pulls are
    /// trustworthy, so a full pull is only a periodic reconcile:
    ///  - first sync ever (no watermark to increment from)
    ///  - explicit user refresh (.manual)
    ///  - the last full pull is older than the reconcile interval
    nonisolated static let fullPullReconcileInterval: TimeInterval = 24 * 60 * 60

    nonisolated static func shouldForceFullPull(
        trigger: Trigger,
        lastSyncAt: Date?,
        lastFullPullAt: Date?,
        now: Date = .now
    ) -> Bool {
        if lastSyncAt == nil || trigger == .manual { return true }
        guard let lastFullPullAt else { return true }
        return now.timeIntervalSince(lastFullPullAt) > Self.fullPullReconcileInterval
    }

    // MARK: - Sessions

    private func pullSessions(since: String?, force: Bool) async throws -> Date {
        var cursor: String? = nil
        var serverWatermark: Date?
        repeat {
            let endpoint = APIEndpoint.mobileSyncPullV2(
                entity: "sessions",
                since: force ? nil : since,
                cursor: cursor,
                limit: 50,
                force: force
            )
            let page = try await apiClient.getMobile(
                endpoint, responseType: MobileSyncPullResponse<MobileTaxSessionDTO>.self
            )
            _ = page.data
            serverWatermark = Self.serverPullDate(from: page.pulledAt) ?? serverWatermark
            Logger.sync.info("Pulled sessions count=\(page.data.count) hasMore=\(page.hasMoreOrFalse) nextCursor=\(page.nextCursor == nil ? "none" : "present", privacy: .public)")
            if !page.hasMoreOrFalse { break }
            cursor = page.nextCursor
        } while true
        return try Self.requireServerPullWatermark(serverWatermark, entity: "sessions")
    }

    // MARK: - Tombstones

    private func pullTombstones(since: String?, context: ModelContext) async throws -> Date {
        let endpoint = APIEndpoint.mobileSyncPullV2(
            entity: "deleted", since: since, cursor: nil, limit: 200, force: false
        )
        let response = try await apiClient.getMobile(endpoint, responseType: MobileDeletedResponse.self)
        Logger.sync.info("Pulled tombstones invoices=\(response.invoices.count) expenses=\(response.expenses.count)")

        let deadInvoiceIds = Set(response.invoices)
        let deadExpenseIds = Set(response.expenses)
        let tombstoneChecksums = Set(
            (response.tombstones?.invoices ?? []).compactMap(\.fileChecksum) +
            (response.tombstones?.expenses ?? []).compactMap(\.fileChecksum)
        )
        let tombstoneMobileIds = Set(
            (response.tombstones?.invoices ?? []).compactMap(\.mobileExternalId) +
            (response.tombstones?.expenses ?? []).compactMap(\.mobileExternalId)
        )

        let allDocs = try context.fetch(FetchDescriptor<DocumentEntity>())
        for doc in allDocs where !doc.isDeleted {
            let backendId = doc.backendDocumentId ?? ""
            let checksumMatches = doc.checksum.map { tombstoneChecksums.contains($0) } ?? false
            let mobileIdMatches = tombstoneMobileIds.contains(doc.id)
            let shouldDelete = doc.isIncome
                ? deadInvoiceIds.contains(backendId) || checksumMatches || mobileIdMatches
                : deadExpenseIds.contains(backendId) || checksumMatches || mobileIdMatches
            if shouldDelete {
                doc.isDeleted = true
                doc.syncState = "synced"
                doc.lastModifiedAt = .now
            }
        }
        try context.save()
        return try Self.requireServerPullWatermark(Self.serverPullDate(from: response.pulledAt), entity: "deleted")
    }

    // MARK: - Paginated Pull

    private func pullInvoices(since: String?, force: Bool, context: ModelContext) async throws -> Date {
        var cursor: String? = nil
        var serverWatermark: Date?
        repeat {
            let endpoint = APIEndpoint.mobileSyncPullV2(
                entity: "invoices",
                since: force ? nil : since,
                cursor: cursor,
                limit: 50,
                force: force
            )
            let page = try await apiClient.getMobile(
                endpoint, responseType: MobileSyncPullResponse<MobileSyncInvoiceDTO>.self
            )
            serverWatermark = Self.serverPullDate(from: page.pulledAt) ?? serverWatermark
            Logger.sync.info("Pulled invoices count=\(page.data.count) hasMore=\(page.hasMoreOrFalse) nextCursor=\(page.nextCursor == nil ? "none" : "present", privacy: .public)")
            for dto in page.data {
                upsertInvoice(dto, context: context)
            }
            try context.save()
            if !page.hasMoreOrFalse { break }
            cursor = page.nextCursor
        } while true
        return try Self.requireServerPullWatermark(serverWatermark, entity: "invoices")
    }

    private func pullExpenses(since: String?, force: Bool, context: ModelContext) async throws -> Date {
        var cursor: String? = nil
        var serverWatermark: Date?
        repeat {
            let endpoint = APIEndpoint.mobileSyncPullV2(
                entity: "expenses",
                since: force ? nil : since,
                cursor: cursor,
                limit: 50,
                force: force
            )
            let page = try await apiClient.getMobile(
                endpoint, responseType: MobileSyncPullResponse<MobileSyncExpenseDTO>.self
            )
            serverWatermark = Self.serverPullDate(from: page.pulledAt) ?? serverWatermark
            Logger.sync.info("Pulled expenses count=\(page.data.count) hasMore=\(page.hasMoreOrFalse) nextCursor=\(page.nextCursor == nil ? "none" : "present", privacy: .public)")
            for dto in page.data {
                upsertExpense(dto, context: context)
            }
            try context.save()
            if !page.hasMoreOrFalse { break }
            cursor = page.nextCursor
        } while true
        return try Self.requireServerPullWatermark(serverWatermark, entity: "expenses")
    }

    nonisolated static func serverPullDate(from value: String?) -> Date? {
        guard let value else { return nil }
        return iso8601Out.date(from: value)
    }

    private static func requireServerPullWatermark(_ date: Date?, entity: String) throws -> Date {
        guard let date else {
            throw APIError.mobileEnvelopeFailure(message: "Missing server pull watermark for \(entity)")
        }
        return date
    }

    // MARK: - Upsert

    private func upsertInvoice(_ dto: MobileSyncInvoiceDTO, context: ModelContext) {
        // Backend tombstone will be handled by pullTombstones; skip here.
        guard dto.isDeleted != true else { return }

        if let existing = findDocument(backendId: dto.id, checksum: dto.fileChecksum, isIncome: true, context: context) {
            // Don't overwrite a record that has unsent local edits.
            guard existing.syncState != "pendingUpload" else { return }
            if let updatedAt = SyncMapper.parseDate(dto.updatedAt), updatedAt < existing.lastModifiedAt {
                return
            }
            SyncMapper.applyInvoice(dto, to: existing)
            SyncMapper.applyRelatedFiles(dto.relatedFiles, documentID: existing.id, context: context)
        } else {
            let entity = SyncMapper.makeInvoiceEntity(from: dto)
            context.insert(entity)
            SyncMapper.applyRelatedFiles(dto.relatedFiles, documentID: entity.id, context: context)
        }
    }

    private func upsertExpense(_ dto: MobileSyncExpenseDTO, context: ModelContext) {
        guard dto.isDeleted != true else { return }

        if let existing = findDocument(backendId: dto.id, checksum: dto.fileChecksum, isIncome: false, context: context) {
            guard existing.syncState != "pendingUpload" else { return }
            if let updatedAt = SyncMapper.parseDate(dto.updatedAt), updatedAt < existing.lastModifiedAt {
                return
            }
            SyncMapper.applyExpense(dto, to: existing)
            SyncMapper.applyRelatedFiles(dto.relatedFiles, documentID: existing.id, context: context)
        } else {
            let entity = SyncMapper.makeExpenseEntity(from: dto)
            context.insert(entity)
            SyncMapper.applyRelatedFiles(dto.relatedFiles, documentID: entity.id, context: context)
        }
    }

    /// Looks up a local document by backend ID first, then falls back to checksum.
    private func findDocument(backendId: String, checksum: String?, isIncome: Bool, context: ModelContext) -> DocumentEntity? {
        let byId = try? context.fetch(
            FetchDescriptor<DocumentEntity>(
                predicate: #Predicate { $0.backendDocumentId == backendId }
            )
        )
        if let doc = byId?.first { return doc }

        guard let cs = checksum, !cs.isEmpty else { return nil }
        let byChecksum = try? context.fetch(
            FetchDescriptor<DocumentEntity>(
                predicate: #Predicate { doc in doc.checksum == cs && doc.isIncome == isIncome }
            )
        )
        return byChecksum?.first
    }

    // MARK: - Push

    /// One-time drain of documents stranded in `syncState == "conflict"` by the
    /// pre-fix sync bug where new records were answered with
    /// `skipped_checksum_conflict` and never retried. Re-queues them once now
    /// that the server create path works; genuine conflicts will simply return
    /// to `conflict` after a single retry. `lastModifiedAt` is left untouched
    /// so server-newer revisions still win last-write-wins on push.
    private static let conflictBacklogDrainKey = "vega.sync.conflictBacklogDrained.v1"

    private func drainStaleConflictBacklogIfNeeded(context: ModelContext) {
        let defaults = UserDefaults.standard
        guard !defaults.bool(forKey: Self.conflictBacklogDrainKey) else { return }
        defaults.set(true, forKey: Self.conflictBacklogDrainKey)

        let conflicts = (try? context.fetch(
            FetchDescriptor<DocumentEntity>(
                predicate: #Predicate { $0.syncState == "conflict" }
            )
        )) ?? []
        guard !conflicts.isEmpty else { return }

        for doc in conflicts {
            doc.syncState = "pendingUpload"
        }
        Logger.sync.notice("Re-queued stale conflict backlog count=\(conflicts.count)")
    }

    private func pushPending(context: ModelContext) async throws {
        let pending = try context.fetch(
            FetchDescriptor<DocumentEntity>(
                predicate: #Predicate { $0.syncState == "pendingUpload" }
            )
        )
        guard !pending.isEmpty else { return }
        Logger.sync.info("Pushing pending documents count=\(pending.count)")
        let relatedFiles = (try? context.fetch(FetchDescriptor<DocumentFileEntity>(predicate: #Predicate { _ in true }))) ?? []

        let records: [MobileSyncRecord] = pending.map { doc in
            MobileSyncRecord(
                localId: doc.id,
                remoteId: doc.backendDocumentId,
                kind: doc.isIncome ? "invoice" : "expense",
                title: doc.supplierName,
                counterpartyName: doc.supplierName,
                invoiceNumber: doc.invoiceNumber,
                date: SyncEngine.iso8601Out.string(from: doc.issueDate),
                subtotal: doc.amount,
                vatAmount: doc.vatAmount,
                totalAmount: Double(doc.totalAmountMinor) / 100,
                currency: doc.currency,
                category: doc.category,
                taxSessionId: nil,
                checksum: doc.checksum,
                supplierTaxId: doc.supplierTaxId,
                customerTaxId: doc.customerTaxId,
                documentType: doc.documentType,
                businessRelevance: nil,
                extractionVersion: nil,
                isDeleted: doc.isDeleted,
                needsReview: doc.needsReview,
                reviewReasons: DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw),
                validationNotes: doc.validationStatus,
                vatPeriod: doc.taxPeriod.isEmpty ? nil : doc.taxPeriod,
                reportingPeriod: doc.taxPeriod.isEmpty ? nil : doc.taxPeriod,
                updatedAt: SyncEngine.iso8601Out.string(from: doc.lastModifiedAt),
                allocationNumber: doc.allocationNumber,
                platformSource: doc.platformSource ?? SyncEngine.platformSource,
                exclusionReason: doc.exclusionReason,
                exclusionNote: doc.exclusionNote,
                excludedAt: doc.excludedAt.map(SyncEngine.iso8601Out.string),
                relatedFiles: relatedFiles.filter { $0.documentID == doc.id }.map { file in
                    MobileDocumentRelatedFileDTO(
                        id: file.id,
                        role: file.role,
                        originalFileName: file.originalFileName,
                        mimeType: file.mimeType,
                        size: file.size,
                        checksum: file.checksum,
                        source: file.source,
                        storagePath: file.storagePath,
                        storageUrl: file.storageUrl,
                        scanJobId: file.scanJobId,
                        driveFileId: file.driveFileId,
                        driveFileUrl: file.driveFileUrl,
                        gmailMessageId: file.gmailMessageId,
                        gmailThreadId: file.gmailThreadId,
                        gmailAttachmentId: file.gmailAttachmentId,
                        processingStatus: file.processingStatus,
                        isPrimary: file.isPrimary,
                        downloadPath: ""
                    )
                }
            )
        }

        let pushRequest = MobileSyncPushRequest(schemaVersion: 2, records: records)
        let response = try await apiClient.postMobile(
            .mobileSyncPush,
            body: pushRequest,
            responseType: MobileSyncPushResponse.self
        )

        for result in response.results {
            guard let doc = pending.first(where: { $0.id == result.localId }) else { continue }

            // Backend statuses (src/lib/mobile/sync.ts):
            //   synced | deleted_synced | skipped_deleted_on_server |
            //   skipped_older_than_server | skipped_checksum_conflict |
            //   skipped_not_found | failed
            // `created` / `updated` are kept for backward compat — current backend
            // collapses both into `synced`.
            switch result.status {
            case "synced", "created", "updated", "deleted_synced":
                doc.backendDocumentId = result.remoteId
                doc.syncState = "synced"
                doc.lastModifiedAt = .now
            case "skipped_deleted_on_server":
                // Server already soft-deleted this — adopt that state and never resurrect.
                doc.backendDocumentId = result.remoteId
                doc.isDeleted = true
                doc.syncState = "synced"
                doc.lastModifiedAt = .now
            case "skipped_older_than_server":
                // Server has newer revision — drop the local pending and let next pull win.
                doc.backendDocumentId = result.remoteId
                doc.syncState = "synced"
                doc.lastModifiedAt = .now
            case "skipped_not_found":
                // We pushed a delete or update for a record the server never saw.
                // Treat as locally-only — clear remoteId so we don't try again with a stale id.
                if doc.isDeleted {
                    // Local-only delete with no server twin — accept and stop pushing.
                    doc.backendDocumentId = nil
                    doc.syncState = "synced"
                } else {
                    // Local update referencing a missing server record — fall back to "create".
                    doc.backendDocumentId = nil
                    doc.syncState = "pendingUpload"
                }
                doc.lastModifiedAt = .now
            case "skipped_checksum_conflict", "failed":
                doc.syncState = "conflict"
                doc.lastModifiedAt = .now
            default:
                Logger.sync.warning("Unknown push status for \(doc.id): \(result.status)")
                doc.syncState = "conflict"
                doc.lastModifiedAt = .now
            }
            Logger.sync.info("Push result localId=\(result.localId, privacy: .public) status=\(result.status, privacy: .public) remoteId=\(result.remoteId ?? "nil", privacy: .public)")
        }
        try context.save()
    }

    // MARK: - Duplicate cleanup

    /// Soft-delete extra local rows that share the same backend document id.
    /// Prevents SwiftUI list crashes when building backend-id lookup maps.
    private func collapseDuplicateBackendDocuments(context: ModelContext) throws {
        let liveDocs = try context.fetch(
            FetchDescriptor<DocumentEntity>(
                predicate: #Predicate { $0.isDeleted == false }
            )
        )
        var keeperByBackendId: [String: DocumentEntity] = [:]
        var removed = 0
        for doc in liveDocs {
            guard let backendId = doc.backendDocumentId, !backendId.isEmpty else { continue }
            if let keeper = keeperByBackendId[backendId] {
                let keepDoc = doc.lastModifiedAt >= keeper.lastModifiedAt ? doc : keeper
                let dropDoc = keepDoc.id == doc.id ? keeper : doc
                dropDoc.isDeleted = true
                dropDoc.syncState = "synced"
                dropDoc.lastModifiedAt = .now
                keeperByBackendId[backendId] = keepDoc
                removed += 1
            } else {
                keeperByBackendId[backendId] = doc
            }
        }
        if removed > 0 {
            Logger.sync.warning("Collapsed duplicate backendDocumentId rows count=\(removed)")
            // #region agent log
            DebugAgentLog.emit(
                hypothesisId: "A",
                location: "SyncEngine.swift:collapseDuplicateBackendDocuments",
                message: "removed duplicate backend rows",
                data: ["removed": String(removed)]
            )
            // #endregion
        }
    }

    // MARK: - Settings

    private func fetchOrCreateSettings(_ context: ModelContext) throws -> AppSettingsEntity {
        let id = AppSettingsEntity.singletonID
        let existing = try context.fetch(
            FetchDescriptor<AppSettingsEntity>(
                predicate: #Predicate { $0.id == id }
            )
        )
        if let s = existing.first { return s }
        let s = AppSettingsEntity()
        context.insert(s)
        return s
    }
}
