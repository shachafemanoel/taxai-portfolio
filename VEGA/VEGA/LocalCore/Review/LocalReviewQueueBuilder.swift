import Foundation
import SwiftData

@MainActor
enum LocalReviewQueueBuilder {
    static func build(context: ModelContext) -> [ReviewItemDTO] {
        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in doc.needsReview && doc.isDeleted == false },
            sortBy: [SortDescriptor(\.createdAt, order: .reverse)]
        )
        let docs = (try? context.fetch(descriptor)) ?? []
        return docs.map(makeItem)
    }

    static func makeItem(_ doc: DocumentEntity) -> ReviewItemDTO {
        ReviewItemDTO(
            id: doc.id,
            kind: doc.isIncome ? "invoice" : "expense",
            entityId: doc.backendDocumentId,
            title: doc.supplierName,
            subtitle: nil,
            amount: doc.amount,
            aiStatus: "needs_review",
            issues: DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw),
            createdAt: iso(doc.createdAt),
            gmailMessageId: nil,
            recordDate: iso(doc.issueDate),
            currentCounterpartyName: doc.supplierName,
            currentAmount: doc.amount,
            currentVat: doc.vatAmount,
            currentTotalAmount: Double(doc.totalAmountMinor) / 100,
            currentInvoiceNumber: doc.invoiceNumber,
            currentTaxId: doc.supplierTaxId,
            currentCategory: doc.category,
            currentCurrency: doc.currency,
            currentDocumentType: doc.documentType
        )
    }

    private static func iso(_ date: Date) -> String {
        ISO8601DateFormatter().string(from: date)
    }
}
