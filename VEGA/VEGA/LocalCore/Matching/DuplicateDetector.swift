import Foundation

enum DuplicateDetector {
    static func duplicateGroups(in docs: [DocumentEntity]) -> [[DocumentEntity]] {
        let grouped = Dictionary(grouping: docs.filter { !$0.isDeleted }, by: duplicateKey)
        return grouped.values.filter { $0.count > 1 }
    }

    static func isDuplicate(_ lhs: DocumentEntity, _ rhs: DocumentEntity) -> Bool {
        !lhs.isDeleted && !rhs.isDeleted && duplicateKey(lhs) == duplicateKey(rhs)
    }

    private static func duplicateKey(_ doc: DocumentEntity) -> String {
        [
            doc.supplierTaxId ?? doc.supplierName?.lowercased() ?? "",
            doc.invoiceNumber ?? "",
            String(doc.totalAmountMinor),
            TaxPeriodResolver.bimonthlyPeriod(for: doc.issueDate)
        ].joined(separator: "|")
    }
}
