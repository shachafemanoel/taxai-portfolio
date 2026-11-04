import Foundation
import SwiftData
import Testing
@testable import VEGA

@Suite("Document safety helpers")
@MainActor
struct DocumentSafetyTests {
    @Test("Local delete creates a sync tombstone")
    func localDeleteCreatesTombstone() {
        let doc = DocumentEntity(id: "delete-1", isIncome: false, syncState: "synced")

        DocumentDeletion.markDeleted(doc, now: Date(timeIntervalSince1970: 1_000))

        #expect(doc.isDeleted == true)
        #expect(doc.syncState == "pendingUpload")
        #expect(doc.lastModifiedAt == Date(timeIntervalSince1970: 1_000))
    }

    @Test("Edit validation preserves review for unresolved required fields")
    func editValidationPreservesReview() {
        let doc = DocumentEntity(id: "review-1", isIncome: false, totalAmountMinor: 11_800)
        doc.reviewReasonsRaw = DocumentReviewValidation.encodeReasons(["missing_supplier_tax_id"])
        doc.needsReview = true
        doc.invoiceNumber = "INV-1"
        doc.subtotalAmountMinor = 10_000
        doc.vatAmountMinor = 1_800
        doc.category = "office"

        DocumentReviewValidation.applyReviewState(to: doc)

        #expect(doc.needsReview == true)
        #expect(DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw).contains("missing_supplier_tax_id"))
    }

    @Test("Edit validation clears review when blocking fields are valid")
    func editValidationClearsResolvedReasons() {
        let doc = DocumentEntity(id: "review-2", isIncome: false, totalAmountMinor: 11_800)
        doc.invoiceNumber = "INV-1"
        doc.supplierTaxId = "515151515"
        doc.subtotalAmountMinor = 10_000
        doc.vatAmountMinor = 1_800
        doc.category = "office"

        DocumentReviewValidation.applyReviewState(to: doc, preservingExisting: false)

        #expect(doc.needsReview == false)
        #expect(doc.reviewReasonsRaw == nil)
        #expect(doc.validationStatus == "valid")
    }

    @Test("ModelContainerFactory falls back when persistent open fails")
    func modelContainerFallback() {
        struct OpenError: Error {}

        let result = ModelContainerFactory.makeContainerResult { _, _ in
            throw OpenError()
        }

        #expect(result.didFallback == true)
        #expect(result.errorDescription != nil)
    }
}
