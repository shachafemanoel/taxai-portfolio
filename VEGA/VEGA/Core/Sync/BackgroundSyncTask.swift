import Foundation

// MARK: - BGTaskScheduler (iOS / iPadOS only)

#if os(iOS)
@preconcurrency import BackgroundTasks

enum BackgroundSyncTask {
    private static let refreshID = "com.autoinvoice.vega.refresh"
    private static let uploadID = "com.autoinvoice.vega.uploadQueue"

    static func registerAll() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: refreshID, using: nil) { task in
            handle(task: task, trigger: .background)
        }
        BGTaskScheduler.shared.register(forTaskWithIdentifier: uploadID, using: nil) { task in
            handle(task: task, trigger: .postUpload)
        }
    }

    static func scheduleRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: refreshID)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)  // 15 minutes
        try? BGTaskScheduler.shared.submit(request)
    }

    static func scheduleUploadDrain() {
        let request = BGProcessingTaskRequest(identifier: uploadID)
        request.requiresNetworkConnectivity = true
        request.requiresExternalPower = false
        try? BGTaskScheduler.shared.submit(request)
    }

    private static func handle(task: BGTask, trigger: SyncEngine.Trigger) {
        task.expirationHandler = { task.setTaskCompleted(success: false) }
        let syncEngine = AppEnvironmentHolder.shared?.syncEngine
        Task {
            do {
                try await syncEngine?.sync(trigger: trigger)
                task.setTaskCompleted(success: true)
            } catch {
                task.setTaskCompleted(success: false)
            }
            scheduleRefresh()
        }
    }
}
#endif

// MARK: - NSBackgroundActivityScheduler (macOS)

#if os(macOS)
import AppKit

enum BackgroundSyncTask {
    // Retains the scheduler to prevent ARC deallocation after setup.
    nonisolated(unsafe) private static var refreshActivity: NSBackgroundActivityScheduler?
    nonisolated(unsafe) private static var uploadActivity: NSBackgroundActivityScheduler?

    static func registerAll() {
        // No registration step on macOS — scheduling is done at call time.
    }

    static func scheduleRefresh() {
        let activity = NSBackgroundActivityScheduler(identifier: "com.autoinvoice.vega.refresh")
        activity.repeats = true
        activity.interval = 15 * 60            // 15 minutes
        activity.qualityOfService = .utility
        activity.schedule { completion in
            let syncEngine = AppEnvironmentHolder.shared?.syncEngine
            Task {
                do { try await syncEngine?.sync(trigger: .background) } catch {}
                completion(.finished)
            }
        }
        refreshActivity = activity
    }

    static func scheduleUploadDrain() {
        let activity = NSBackgroundActivityScheduler(identifier: "com.autoinvoice.vega.uploadQueue")
        activity.repeats = false
        activity.interval = 60                 // run once when convenient
        activity.qualityOfService = .utility
        activity.schedule { completion in
            let syncEngine = AppEnvironmentHolder.shared?.syncEngine
            Task {
                do { try await syncEngine?.sync(trigger: .postUpload) } catch {}
                completion(.finished)
            }
        }
        uploadActivity = activity
    }
}
#endif

// MARK: - Shared holder (all platforms)

/// Minimal holder so background tasks can reach the SyncEngine and ExtractionQueue
/// from BGTask / NSBackgroundActivityScheduler callbacks (any thread).
/// `nonisolated(unsafe)` is intentional: single write at app startup (main thread).
final class AppEnvironmentHolder: @unchecked Sendable {
    nonisolated(unsafe) static var shared: AppEnvironmentHolder?
    let syncEngine: SyncEngine
    let extractionQueue: DocumentExtractionQueue

    init(syncEngine: SyncEngine, extractionQueue: DocumentExtractionQueue) {
        self.syncEngine = syncEngine
        self.extractionQueue = extractionQueue
    }
}
