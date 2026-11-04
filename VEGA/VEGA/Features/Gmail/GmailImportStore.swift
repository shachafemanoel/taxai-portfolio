import Foundation
import os
import SwiftData

@Observable
@MainActor
final class GmailImportStore {
    enum Step: Equatable { case connection, setup, scanning, results, importing, done }

    var step: Step = .connection
    var startDate: Date
    var endDate: Date = Date()
    var isConnected = false
    var connectionMessage: String?
    var messages: [ScannedGmailMessage] = []
    var selectedIds: Set<String> = []
    var showIgnored = false
    var isScanning = false
    var isImporting = false
    var scanError: String?
    var importError: String?
    var importResult: GmailImportToFeedResponse?

    // One-shot import status (used by the "Sync All" flow)
    var importedCount: Int = 0
    var importedAlready: Int = 0

    private let service: GmailImportService
    private let syncEngine: SyncEngine

    init(apiClient: APIClient, syncEngine: SyncEngine) {
        self.service = GmailImportService(apiClient: apiClient)
        self.syncEngine = syncEngine
        startDate = Calendar.current.date(byAdding: .day, value: -90, to: Date()) ?? Date()
    }

    /// One-shot import: server scans Gmail (using stored refresh token), creates
    /// ScanJobs + Invoices, then iOS pulls the new records via SyncEngine.
    func syncAllFromGmail() async {
        guard !isImporting else { return }
        step = .importing
        isImporting = true
        importError = nil
        importedCount = 0
        importedAlready = 0
        Logger.gmail.info("Gmail import started endpoint=/api/v1/gmail/import")

        do {
            let response = try await service.startImport(startDate: startDate, endDate: endDate)
            importedCount = response.summary.queued
            importedAlready = response.summary.alreadyImported
            Logger.gmail.info("Gmail import response queued=\(response.summary.queued) alreadyImported=\(response.summary.alreadyImported) scanJobs=\(response.scanJobIds.count)")

            try await waitForBackgroundProcessing(scanJobIds: response.scanJobIds)
            try await syncEngine.sync(trigger: .manual)
            Logger.gmail.info("Gmail import success importedCount=\(self.importedCount)")
            step = .done
        } catch VEGAError.gmailUnauthorized {
            Logger.gmail.warning("Gmail import: Google token expired, routing to connection screen")
            isConnected = false
            connectionMessage = "פג תוקף החיבור ל-Gmail — יש לחבר מחדש"
            step = .connection
        } catch {
            Logger.gmail.error("Gmail import failed: \(error.localizedDescription, privacy: .public)")
            importError = error.localizedDescription
            step = .setup
        }
        isImporting = false
    }

    var visibleMessages: [ScannedGmailMessage] {
        showIgnored ? messages : messages.filter { !$0.isIgnored }
    }

    var canImport: Bool { !selectedIds.isEmpty && !isScanning && !isImporting }

    func checkConnection() async {
        do {
            let response = try await service.checkConnection()
            isConnected = response.isLinked
            connectionMessage = nil
            step = isConnected ? .setup : .connection
        } catch let error as VEGAError {
            switch error {
            case .unauthorized:
                // Firebase token issue — show connection screen without extra message.
                step = .connection
            default:
                // Server/network error — stay on connection screen but tell the user.
                connectionMessage = "לא ניתן לאמת חיבור: \(error.localizedDescription)"
                step = .connection
            }
        } catch {
            connectionMessage = "שגיאת רשת: \(error.localizedDescription)"
            step = .connection
        }
    }

    func persistConnectionStatus(in context: ModelContext) throws {
        try AppSettingsEntity.updateGmailConnected(isConnected, in: context)
    }

    func scan() async {
        step = .scanning
        isScanning = true
        scanError = nil
        messages = []

        do {
            let response = try await service.scanEmails(startDate: startDate, endDate: endDate)
            messages = response.messages
            selectedIds = Set(response.messages.filter { !$0.isIgnored }.map(\.messageId))
            step = .results
        } catch VEGAError.gmailUnauthorized {
            Logger.gmail.warning("Gmail scan: Google token expired, routing to connection screen")
            isConnected = false
            connectionMessage = "פג תוקף החיבור ל-Gmail — יש לחבר מחדש"
            step = .connection
        } catch {
            scanError = error.localizedDescription
            step = .setup
        }
        isScanning = false
    }

    func importSelected() async {
        guard !selectedIds.isEmpty else { return }
        step = .importing
        isImporting = true
        importError = nil

        do {
            let response = try await service.startImport(
                startDate: startDate,
                endDate: endDate,
                selectedIds: Array(selectedIds)
            )
            importResult = GmailImportToFeedResponse(
                ok: response.status != "error",
                processed: response.summary.processedMessages,
                queued: response.summary.queued,
                taxSessionId: response.taxSessionId,
                scanJobIds: response.scanJobIds
            )
            importedCount = response.summary.queued
            importedAlready = response.summary.alreadyImported
            try await waitForBackgroundProcessing(scanJobIds: response.scanJobIds)
            try await syncEngine.sync(trigger: .manual)
            step = .done
        } catch VEGAError.gmailUnauthorized {
            Logger.gmail.warning("Gmail importSelected: Google token expired, routing to connection screen")
            isConnected = false
            connectionMessage = "פג תוקף החיבור ל-Gmail — יש לחבר מחדש"
            step = .connection
        } catch {
            importError = error.localizedDescription
            step = .results
        }
        isImporting = false
    }

    private func waitForBackgroundProcessing(scanJobIds: [String]) async throws {
        guard !scanJobIds.isEmpty else { return }

        var warnings: [String] = []
        for _ in 0..<30 {
            var pending = 0
            for scanJobId in scanJobIds {
                do {
                    let preview = try await service.pollScanJob(scanJobId: scanJobId)
                    if preview.linkedRecordId == nil && preview.isProcessing {
                        pending += 1
                    }
                } catch {
                    warnings.append("\(scanJobId): \(error.localizedDescription)")
                    pending += 1
                }
            }

            if pending == 0 { return }
            try await Task.sleep(nanoseconds: 2_000_000_000)
        }
        if !warnings.isEmpty {
            importError = warnings.prefix(3).joined(separator: "\n")
        }
    }

    func reset() {
        step = isConnected ? .setup : .connection
        messages = []
        selectedIds = []
        scanError = nil
        importError = nil
        importResult = nil
    }
}
