import Foundation
import Testing
@testable import VEGA

@Suite("ConflictResolver")
struct ConflictResolverTests {
    let resolver = ConflictResolver()

    private func makeInvoiceDTO(id: String = "1", amount: Double = 100, revision: Int = 1) -> InvoiceDTO {
        InvoiceDTO(
            id: id,
            senderName: "Test",
            senderEmail: nil,
            amount: amount,
            vat: amount * 0.18,
            totalAmount: amount * 1.18,
            withholdingTax: nil,
            date: Date.now,
            period: nil,
            vatPeriod: nil,
            invoiceNumber: nil,
            category: nil,
            documentType: nil,
            needsReview: false,
            isIncome: true,
            isDeleted: false,
            serverRevision: revision,
            updatedAt: Date.now,
            createdAt: Date.now
        )
    }

    private func makeLocalDoc(id: String = "1", amount: Double = 100, revision: Int = 1, syncState: String = "synced") -> DocumentEntity {
        let doc = DocumentEntity(
            id: id,
            isIncome: true,
            subtotalAmountMinor: Int64(amount * 100),
            syncState: syncState,
            serverRevision: revision
        )
        return doc
    }

    // MARK: - New from server

    @Test("New document from server — no local copy")
    func newFromServer() {
        let dto = makeInvoiceDTO(revision: 1)
        let resolution = resolver.resolve(server: dto, local: nil)
        #expect(resolution.winner == .server)
    }

    // MARK: - Server revision wins

    @Test("Higher server revision wins")
    func serverRevisionWins() {
        let dto = makeInvoiceDTO(amount: 200, revision: 5)
        let local = makeLocalDoc(amount: 100, revision: 2)
        let resolution = resolver.resolve(server: dto, local: local)
        #expect(resolution.winner == .server)
    }

    // MARK: - Local wins

    @Test("Local pending upload with same revision — local wins")
    func localPendingUploadWins() {
        let dto = makeInvoiceDTO(amount: 100, revision: 2)
        let local = makeLocalDoc(amount: 150, revision: 2, syncState: "pendingUpload")
        let resolution = resolver.resolve(server: dto, local: local)
        #expect(resolution.winner == .local)
    }

    @Test("Local already ahead in revision — local wins")
    func localAheadRevisionWins() {
        let dto = makeInvoiceDTO(amount: 100, revision: 1)
        let local = makeLocalDoc(amount: 120, revision: 3)
        let resolution = resolver.resolve(server: dto, local: local)
        #expect(resolution.winner == .local)
    }

    // MARK: - True conflict

    @Test("Same revision, same syncState — conflict detected")
    func trueConflict() {
        let dto = makeInvoiceDTO(amount: 200, revision: 2)
        let local = makeLocalDoc(amount: 300, revision: 2, syncState: "synced")
        let resolution = resolver.resolve(server: dto, local: local)
        #expect(resolution.winner == .conflict)
        #expect(resolution.conflictNote != nil)
    }
}
