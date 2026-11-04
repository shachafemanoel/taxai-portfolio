import Foundation

/// Central store for surfacing non-fatal errors to the user.
/// Inject into AppEnvironment and present via .alert in root view.
@Observable
@MainActor
final class GlobalErrorStore {
    var currentError: VEGAError?
    var isPresented: Bool = false

    func present(_ error: VEGAError) {
        currentError = error
        isPresented = true
    }

    func present(_ error: Error) {
        if let vegaError = error as? VEGAError {
            present(vegaError)
        } else {
            present(VEGAError.unknown(error))
        }
    }

    func dismiss() {
        isPresented = false
        currentError = nil
    }
}
