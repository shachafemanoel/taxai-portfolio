import Foundation

enum DocumentReviewValidation {
    private static let deterministicReasonCodes: Set<String> = [
        "missing_invoice_number",
        "missing_supplier_tax_id",
        "missing_total",
        "vat_total_mismatch",
        "uncertain_classification",
    ]

    static func reasons(for doc: DocumentEntity) -> [String] {
        var reasons: [String] = []
        if doc.invoiceNumber?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
            reasons.append("missing_invoice_number")
        }
        if doc.supplierTaxId?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
            reasons.append("missing_supplier_tax_id")
        }
        if doc.totalAmountMinor <= 0 {
            reasons.append("missing_total")
        }
        // Same band as the server (src/lib/vat/vat-math.ts): max(0.10 ILS, 1.5% of total),
        // expressed in agorot. A fixed 10-agorot floor alone flags large documents
        // the server considers consistent.
        let expectedTotal = doc.subtotalAmountMinor + doc.vatAmountMinor
        let tolerance = max(Int64(10), Int64((Double(doc.totalAmountMinor) * 0.015).rounded()))
        if abs(expectedTotal - doc.totalAmountMinor) > tolerance {
            reasons.append("vat_total_mismatch")
        }
        if doc.category?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
            reasons.append("uncertain_classification")
        }
        return reasons
    }

    static func applyReviewState(to doc: DocumentEntity, preservingExisting: Bool = true) {
        let current = preservingExisting
            ? decodeReasons(doc.reviewReasonsRaw).filter { !deterministicReasonCodes.contains($0) }
            : []
        let merged = Array(Set(current + reasons(for: doc))).sorted()
        doc.reviewReasonsRaw = encodeReasons(merged)
        doc.needsReview = !merged.isEmpty
        doc.validationStatus = merged.isEmpty ? "valid" : "pending"
    }

    static func encodeReasons(_ reasons: [String]) -> String? {
        guard !reasons.isEmpty, let data = try? JSONEncoder().encode(reasons) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func decodeReasons(_ raw: String?) -> [String] {
        guard let raw, let data = raw.data(using: .utf8) else { return [] }
        return (try? JSONDecoder().decode([String].self, from: data)) ?? []
    }
}

enum DocumentDeletion {
    static func markDeleted(_ doc: DocumentEntity, now: Date = .now) {
        doc.isDeleted = true
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = now
    }

    static func markDeletedAfterServerAck(_ doc: DocumentEntity, now: Date = .now) {
        doc.isDeleted = true
        doc.syncState = "synced"
        doc.lastModifiedAt = now
    }
}
