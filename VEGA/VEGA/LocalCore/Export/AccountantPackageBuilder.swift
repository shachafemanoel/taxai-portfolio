import Foundation
import SwiftData

@MainActor
enum AccountantPackageBuilder {
    static func build(context: ModelContext, period: String) throws -> ExportJob {
        let range = TaxPeriodResolver.dateRange(for: period)
        let start = range.start
        let end = range.endExclusive
        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in
                doc.isDeleted == false && doc.issueDate >= start && doc.issueDate < end
            }
        )
        let documents = try context.fetch(descriptor).filter { $0.excludedAt == nil }
        let summary = PDFSummaryBuilder.buildSummary(period: period, documents: documents)
        _ = ZIPPackageBuilder.buildArchive(summary: summary, documents: documents)

        let package = AccountantPackageEntity(
            period: period,
            status: "completed",
            documentCount: documents.count
        )
        context.insert(package)
        try context.save()

        let now = ISO8601DateFormatter().string(from: .now)
        return ExportJob(
            id: package.id,
            userId: "local",
            period: period,
            status: "completed",
            approvedIncome: documents.filter { $0.isIncome && !$0.needsReview }.count,
            approvedExpenses: documents.filter { !$0.isIncome && !$0.needsReview }.count,
            paymentReports: 0,
            needsReview: documents.filter { $0.needsReview }.count,
            duplicates: DuplicateDetector.duplicateGroups(in: documents).reduce(0) { $0 + $1.count },
            storagePath: package.archiveLocalPath,
            downloadUrl: nil,
            mode: "draft",
            taxSessionId: nil,
            readiness: nil,
            driveFolderId: nil,
            driveFolderUrl: nil,
            summaryDocumentUrl: nil,
            zipDownloadUrl: nil,
            artifactManifest: nil,
            warnings: nil,
            error: nil,
            createdAt: now,
            updatedAt: now
        )
    }

    static func documentRecords(context: ModelContext, period: String) -> [DocumentRecord] {
        let range = TaxPeriodResolver.dateRange(for: period)
        let start = range.start
        let end = range.endExclusive
        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in
                doc.isDeleted == false && doc.issueDate >= start && doc.issueDate < end
            },
            sortBy: [SortDescriptor(\.issueDate, order: .reverse)]
        )
        let docs = ((try? context.fetch(descriptor)) ?? []).filter { $0.excludedAt == nil }
        return docs.map(documentRecord)
    }

    private static func documentRecord(_ doc: DocumentEntity) -> DocumentRecord {
        let iso = ISO8601DateFormatter()
        let issued = iso.string(from: doc.issueDate)
        let created = iso.string(from: doc.createdAt)
        let updated = iso.string(from: doc.lastModifiedAt)
        return DocumentRecord(
            id: doc.id,
            userId: "local",
            source: doc.sourceType ?? "local",
            documentType: doc.isIncome ? "income_invoice" : "expense_invoice",
            status: doc.needsReview ? "needs_review" : "approved",
            period: TaxPeriodResolver.bimonthlyPeriod(for: doc.issueDate),
            emailMessageId: nil,
            senderEmail: nil,
            receivedAt: nil,
            fileName: doc.invoiceNumber ?? doc.id,
            filePath: doc.imageLocalPath ?? "",
            fileHash: doc.checksum ?? "",
            documentNumber: doc.invoiceNumber,
            relatedDocumentNumber: nil,
            issuedAt: issued,
            issuerName: doc.supplierName,
            issuerTaxId: doc.supplierTaxId,
            receiverName: nil,
            receiverTaxId: doc.customerTaxId,
            subtotal: doc.amount,
            vatRate: nil,
            vatAmount: doc.vatAmount,
            total: Double(doc.totalAmountMinor) / 100,
            currency: doc.currency,
            withholdingTaxRate: nil,
            withholdingTaxAmount: Double(doc.withholdingTaxAmountMinor) / 100,
            netPayment: nil,
            confidence: doc.needsReview ? 0.3 : 0.9,
            extractionSource: doc.rawLLMJSON == nil ? "local" : "ai",
            duplicateStatus: doc.duplicateGroupId == nil ? nil : "duplicate",
            matchedDocumentId: nil,
            notes: nil,
            createdAt: created,
            updatedAt: updated
        )
    }
}
