import Foundation
import os

#if DEBUG
/// Emits local debug events, with network ingest available only by explicit opt-in.
enum DebugAgentLog {
    private static let endpoint = URL(string: "http://127.0.0.1:7611/ingest/715d1bd0-90c5-43d5-97ab-716edb6667d1")!
    private static let sessionId = "a53422"
    private static let backupLog = Logger(subsystem: "com.vega.app", category: "AgentDebug")
    private static var isNetworkIngestEnabled: Bool {
        ProcessInfo.processInfo.environment["VEGA_DEBUG_INGEST_ENABLED"] == "1"
    }

    private struct Payload: Encodable {
        let sessionId: String
        let hypothesisId: String
        let location: String
        let message: String
        let data: [String: String]
        let timestamp: Int64
        let runId: String
    }

    static func emit(
        hypothesisId: String,
        location: String,
        message: String,
        data: [String: String] = [:],
        runId: String = "pre-fix"
    ) {
        let payload = Payload(
            sessionId: sessionId,
            hypothesisId: hypothesisId,
            location: location,
            message: message,
            data: data,
            timestamp: Int64(Date().timeIntervalSince1970 * 1000),
            runId: runId
        )
        let dataSummary = data.map { "\($0.key)=\($0.value)" }.joined(separator: " ")
        backupLog.warning("[\(hypothesisId, privacy: .public)] \(location, privacy: .public) — \(message, privacy: .public) \(dataSummary, privacy: .public)")
        guard isNetworkIngestEnabled else { return }
        guard let body = try? JSONEncoder().encode(payload) else { return }
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 1.5
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(sessionId, forHTTPHeaderField: "X-Debug-Session-Id")
        request.httpBody = body
        URLSession.shared.dataTask(with: request).resume()
    }
}
#else
enum DebugAgentLog {
    static func emit(
        hypothesisId: String,
        location: String,
        message: String,
        data: [String: String] = [:],
        runId: String = "pre-fix"
    ) {}
}
#endif
