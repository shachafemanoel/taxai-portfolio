import Foundation
import SwiftData
import Testing
@testable import VEGA

@Suite("LocalReviewQueueBuilder")
@MainActor
struct LocalReviewQueueBuilderTests {
    @Test("Builds only active review items")
    func buildsReviewQueue() throws {
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let review = DocumentEntity(id: "review", isIncome: false, supplierName: "Vendor")
        review.needsReview = true
        review.reviewReasonsRaw = DocumentReviewValidation.encodeReasons(["amount_mismatch"])
        let deleted = DocumentEntity(id: "deleted", isIncome: false)
        deleted.needsReview = true
        deleted.isDeleted = true
        context.insert(review)
        context.insert(deleted)
        try context.save()

        let items = LocalReviewQueueBuilder.build(context: context)

        #expect(items.map(\.id) == ["review"])
        #expect(items.first?.issues == ["amount_mismatch"])
    }
}
