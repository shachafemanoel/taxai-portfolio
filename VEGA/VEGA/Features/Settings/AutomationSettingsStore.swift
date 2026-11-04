import Foundation

@Observable
@MainActor
final class AutomationSettingsStore {
    var state: LoadState<AutomationPreferencesDTO> = .idle
    var isSaving = false
    var saveError: String?

    private let service: AutomationService

    init(apiClient: APIClient) {
        self.service = AutomationService(apiClient: apiClient)
    }

    func load() async {
        state = .loading
        do {
            let prefs = try await service.getPreferences()
            state = .loaded(prefs)
        } catch let error as VEGAError {
            state = .failed(error)
        } catch {
            state = .failed(.unknown(error))
        }
    }

    func toggle(_ keyPath: WritableKeyPath<AutomationPreferencesDTO, Bool>, to value: Bool) async {
        guard case .loaded(var prefs) = state else { return }
        let original = prefs[keyPath: keyPath]
        prefs[keyPath: keyPath] = value
        state = .loaded(prefs)

        var patch = AutomationPreferencesPatch()
        switch keyPath {
        case \AutomationPreferencesDTO.gmailAutoImportEnabled:
            patch.gmailAutoImportEnabled = value
        case \AutomationPreferencesDTO.autoDraftVatReport:
            patch.autoDraftVatReport = value
        case \AutomationPreferencesDTO.notifyEmail:
            patch.notifyEmail = value
        default:
            return
        }

        isSaving = true
        saveError = nil
        do {
            let updated = try await service.updatePreferences(patch)
            state = .loaded(updated)
        } catch {
            prefs[keyPath: keyPath] = original
            state = .loaded(prefs)
            saveError = error.localizedDescription
        }
        isSaving = false
    }

    func updateFrequency(_ frequency: String) async {
        guard case .loaded(var prefs) = state else { return }
        let original = prefs.gmailScanFrequency
        prefs.gmailScanFrequency = frequency
        state = .loaded(prefs)

        isSaving = true
        saveError = nil
        do {
            let patch = AutomationPreferencesPatch(gmailScanFrequency: frequency)
            let updated = try await service.updatePreferences(patch)
            state = .loaded(updated)
        } catch {
            prefs.gmailScanFrequency = original
            state = .loaded(prefs)
            saveError = error.localizedDescription
        }
        isSaving = false
    }
}
