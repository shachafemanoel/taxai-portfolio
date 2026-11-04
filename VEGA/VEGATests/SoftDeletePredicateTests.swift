import Testing
@testable import VEGA

@Suite("ActiveRecordFilter")
@MainActor
struct SoftDeletePredicateTests {
    @Test("Active filter excludes soft deleted documents")
    func excludesDeleted() {
        let active = DocumentEntity(id: "active", isIncome: true)
        let deleted = DocumentEntity(id: "deleted", isIncome: true)
        deleted.isDeleted = true

        #expect(ActiveRecordFilter.documents([deleted, active]).map(\.id) == ["active"])
    }
}
