import Network
import Observation

/// Observes network connectivity and exposes main-actor observable state for SwiftUI.
@Observable
@MainActor
final class NetworkMonitor {
    private let monitor = NWPathMonitor()
    private(set) var isConnected: Bool = true

    init() {
        monitor.pathUpdateHandler = { [weak self] path in
            let connected = path.status == .satisfied
            Task { @MainActor [weak self] in
                self?.isConnected = connected
            }
        }
        monitor.start(queue: DispatchQueue(label: "com.autoinvoice.network"))
    }
}
