#if os(iOS)
@preconcurrency import BackgroundTasks
import Foundation
import os

/// BGProcessingTask that drains the DocumentExtractionQueue when the device has
/// network connectivity. Vision OCR is CPU-intensive so we use BGProcessingTask
/// (not BGAppRefreshTask) to get longer execution time.
enum BackgroundExtractionTask {
    static let taskIdentifier = "com.autoinvoice.vega.extractionQueue"

    private static let logger = Logger(subsystem: "com.autoinvoice.vega", category: "BGExtraction")
    nonisolated(unsafe) private static var didLogScheduleFailure = false

    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskIdentifier, using: nil) { task in
            guard let processingTask = task as? BGProcessingTask else {
                task.setTaskCompleted(success: false)
                return
            }
            handle(task: processingTask)
        }
    }

    static func schedule() {
        let request = BGProcessingTaskRequest(identifier: taskIdentifier)
        request.requiresNetworkConnectivity = true
        request.requiresExternalPower = false
        do {
            try BGTaskScheduler.shared.submit(request)
            logger.info("Scheduled background extraction task")
        } catch {
            if !didLogScheduleFailure {
                didLogScheduleFailure = true
                logger.warning("Failed to schedule extraction task: \(error.localizedDescription)")
            }
        }
    }

    private static func handle(task: BGProcessingTask) {
        let queue = AppEnvironmentHolder.shared?.extractionQueue
        let syncEngine = AppEnvironmentHolder.shared?.syncEngine

        var extractionTask: Task<Void, Never>?

        task.expirationHandler = {
            logger.warning("Background extraction task expired — cancelling")
            extractionTask?.cancel()
            task.setTaskCompleted(success: false)
        }

        extractionTask = Task {
            await queue?.processAll()
            // After extraction, push results to backend
            do {
                try await syncEngine?.sync(trigger: .postUpload)
            } catch {
                logger.error("Post-extraction sync failed: \(error.localizedDescription)")
            }
            task.setTaskCompleted(success: true)
            schedule()    // reschedule for next batch
        }
    }
}
#endif
