import Foundation

@Observable
@MainActor
final class CategoryReviewStore {
    var state: LoadState<[CategoryReviewItemDTO]> = .idle
    var pendingChanges: [String: String] = [:]
    var isCommitting = false
    var commitError: String?
    var commitResult: CategoryBulkResultDTO?

    private let service: VATReportService
    private let period: String

    init(apiClient: APIClient, period: String) {
        self.service = VATReportService(apiClient: apiClient)
        self.period = period
    }

    func load() async {
        state = .loading
        pendingChanges = [:]
        do {
            let page = try await service.getCategoryReview(period: period)
            state = .loaded(page.items)
        } catch let error as VEGAError {
            state = .failed(error)
        } catch {
            state = .failed(.unknown(error))
        }
    }

    func setCategory(documentId: String, category: String) {
        guard let items = state.value,
              let current = items.first(where: { $0.documentId == documentId }) else { return }
        if current.category == category {
            pendingChanges.removeValue(forKey: documentId)
        } else {
            pendingChanges[documentId] = category
        }
    }

    func commit() async {
        guard !pendingChanges.isEmpty else { return }
        let changes = pendingChanges.map { CategoryChangeDTO(documentId: $0.key, toCategory: $0.value, reason: nil) }
        isCommitting = true
        commitError = nil
        defer { isCommitting = false }
        do {
            commitResult = try await service.submitCategoryChanges(changes: changes)
            pendingChanges = [:]
            await load()
        } catch {
            commitError = error.localizedDescription
        }
    }
}
