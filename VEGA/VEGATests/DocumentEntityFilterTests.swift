import Foundation
import Testing
import SwiftData
@testable import VEGA

@Suite("DocumentEntity isDeleted exclusion")
@MainActor
struct DocumentEntityFilterTests {

    private func makeContainer() throws -> ModelContainer {
        let schema = Schema([DocumentEntity.self])
        let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        return try ModelContainer(for: schema, configurations: [config])
    }

    @Test("Active documents are returned by isDeleted == false query")
    func activeDocumentsIncluded() throws {
        let container = try makeContainer()
        let context = container.mainContext

        let active = DocumentEntity(id: "active-1", isIncome: true)
        let deleted = DocumentEntity(id: "deleted-1", isIncome: false)
        deleted.isDeleted = true
        context.insert(active)
        context.insert(deleted)
        try context.save()

        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in doc.isDeleted == false }
        )
        let results = try context.fetch(descriptor)
        #expect(results.count == 1)
        #expect(results.first?.id == "active-1")
    }

    @Test("Deleted documents are excluded from active query")
    func deletedDocumentsExcluded() throws {
        let container = try makeContainer()
        let context = container.mainContext

        let deleted = DocumentEntity(id: "deleted-2", isIncome: true)
        deleted.isDeleted = true
        context.insert(deleted)
        try context.save()

        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in doc.isDeleted == false }
        )
        let results = try context.fetch(descriptor)
        #expect(results.isEmpty)
    }

    @Test("Soft-deleted document is not resurrected by subsequent active query")
    func syncDoesNotResurrectDeleted() throws {
        let container = try makeContainer()
        let context = container.mainContext

        let doc = DocumentEntity(id: "sync-doc-1", isIncome: false, serverRevision: 3)
        doc.isDeleted = true
        context.insert(doc)
        try context.save()

        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in doc.isDeleted == false }
        )
        let results = try context.fetch(descriptor)
        #expect(results.isEmpty, "Deleted document must not surface in active query")
    }
}
