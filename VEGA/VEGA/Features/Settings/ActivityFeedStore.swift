import Foundation

@Observable
@MainActor
final class ActivityFeedStore {
    var items: [AutomationFeedItemDTO] = []
    var isLoading = false
    var isLoadingMore = false
    var nextCursor: String? = nil
    var hasMore = true
    var error: String?

    private let service: AutomationService

    init(apiClient: APIClient) {
        service = AutomationService(apiClient: apiClient)
    }

    func load() async {
        isLoading = true
        error = nil
        items = []
        nextCursor = nil
        hasMore = true
        defer { isLoading = false }
        do {
            let page = try await service.getFeed(limit: 20, cursor: nil)
            items = page.items
            nextCursor = page.nextCursor
            hasMore = page.nextCursor != nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func loadMore() async {
        guard hasMore, !isLoadingMore, let cursor = nextCursor else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await service.getFeed(limit: 20, cursor: cursor)
            let existingIds = Set(items.map(\.id))
            let newItems = page.items.filter { !existingIds.contains($0.id) }
            items.append(contentsOf: newItems)
            nextCursor = page.nextCursor
            hasMore = page.nextCursor != nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}
