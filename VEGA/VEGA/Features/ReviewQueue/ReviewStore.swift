import Foundation
import os
import SwiftData

@Observable
@MainActor
final class ReviewStore {
    var items: [ReviewItemDTO] = []
    var isLoading = false
    var actionError: String?
    var actionInFlight: String?

    private let env: AppEnvironment

    init(env: AppEnvironment) {
        self.env = env
    }

    /// Loads documents flagged for review from local SwiftData (no network).
    func load() async {
        Logger.review.info("load: fetching local review queue")
        isLoading = true
        let context = env.container.mainContext
        items = LocalReviewQueueBuilder.build(context: context)
        Logger.review.info("load: OK itemCount=\(self.items.count)")
        isLoading = false
    }

    func approve(id: String) async {
        Logger.review.info("approve: id=\(id, privacy: .public)")
        mutate(id: id) { doc in
            doc.needsReview = false
            doc.validationStatus = "valid"
            doc.reviewReasonsRaw = nil
            doc.lastModifiedAt = .now
        }
    }

    func reject(id: String) async {
        Logger.review.info("reject (local soft-delete): id=\(id, privacy: .public)")
        mutate(id: id) { doc in
            doc.isDeleted = true
            doc.lastModifiedAt = .now
        }
    }

    func markNotRelevant(id: String) async {
        Logger.review.info("markNotRelevant (local soft-delete): id=\(id, privacy: .public)")
        mutate(id: id) { doc in
            doc.isDeleted = true
            doc.lastModifiedAt = .now
        }
    }

    private func mutate(id: String, _ change: (DocumentEntity) -> Void) {
        guard actionInFlight == nil else { return }
        actionInFlight = id
        actionError = nil
        let context = env.container.mainContext
        let descriptor = FetchDescriptor<DocumentEntity>(predicate: #Predicate { $0.id == id })
        if let doc = try? context.fetch(descriptor).first {
            change(doc)
            do {
                try context.save()
                items.removeAll { $0.id == id }
                env.triggerDocumentRefresh()
            } catch {
                actionError = error.localizedDescription
                Logger.review.error("mutate: save failed id=\(id, privacy: .public) error=\(error.localizedDescription, privacy: .public)")
            }
        } else {
            items.removeAll { $0.id == id }
        }
        actionInFlight = nil
    }

}
