import Foundation
import SwiftData

/// Builds a `VatSessionDTO` entirely from local SwiftData documents using the
/// on-device `IsraeliVATEngine` — no network. This replaces the server VAT session
/// computation for the local-first refactor.
@MainActor
enum LocalVATSessionBuilder {

    /// Computes the VAT session for a bi-monthly period key (`"YYYY-MM/YYYY-MM"`).
    static func build(
        context: ModelContext,
        period: String,
        businessType: BusinessType
    ) -> VatSessionDTO {
        let range = TaxPeriodResolver.dateRange(for: period)
        let docs = fetchDocuments(context: context, range: range)

        var sales: [IsraeliVATEngine.VATLine] = []
        var purchases: [IsraeliVATEngine.VATLine] = []
        var withholding = 0.0
        var reviewCount = 0
        var transactions: [VatSessionTransactionDTO] = []
        var warnings: [VatSessionWarningDTO] = []

        for doc in docs {
            let total = Double(doc.totalAmountMinor) / 100
            let vat = Double(doc.vatAmountMinor) / 100
            let wht = Double(doc.withholdingTaxAmountMinor) / 100
            withholding += wht

            let deductibleVat: Double?
            if doc.isIncome {
                sales.append(
                    IsraeliVATEngine.VATLine(totalAmount: total, vat: vat, kind: .standard)
                )
                deductibleVat = nil
            } else {
                let ratio = doc.vatExemptSupplier == true
                    ? 0.0
                    : DeductionRules.ratio(for: doc.category, businessType: businessType)
                let claimable = (vat * ratio).vatRounded(2)
                purchases.append(
                    IsraeliVATEngine.VATLine(
                        totalAmount: total,
                        vat: vat,
                        category: doc.category,
                        deductibleVat: claimable
                    )
                )
                deductibleVat = claimable
            }

            let reasons = DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw)
            if doc.needsReview {
                reviewCount += 1
                warnings.append(
                    VatSessionWarningDTO(
                        id: doc.id,
                        documentTitle: doc.supplierName,
                        reason: reasons.first ?? "needs_review",
                        amountIls: total,
                        documentId: doc.id
                    )
                )
            }

            transactions.append(
                VatSessionTransactionDTO(
                    id: doc.id,
                    transactionType: doc.isIncome ? "incoming" : "outgoing",
                    documentType: doc.documentType,
                    supplierName: doc.supplierName,
                    issueDate: Self.isoDate(doc.issueDate),
                    totalAmountIls: total,
                    vatAmountIls: vat,
                    allocationNumber: doc.allocationNumber,
                    storageUrl: doc.storageUrl,
                    storagePath: doc.storagePath,
                    currency: doc.currency,
                    exchangeRate: doc.exchangeRate,
                    originalAmount: doc.originalAmountMinor.map { Double($0) / 100 },
                    vatExemptSupplier: doc.vatExemptSupplier,
                    withholdingTax: wht > 0 ? wht : nil,
                    needsReview: doc.needsReview,
                    reviewReasons: reasons.isEmpty ? nil : reasons,
                    status: doc.validationStatus,
                    deductibleVatIls: deductibleVat,
                    claimEligibility: nil,
                    category: doc.isIncome ? nil : doc.category
                )
            )
        }

        let form874 = IsraeliVATEngine.computeForm874(
            sales: sales,
            purchases: purchases,
            businessType: businessType
        )

        return VatSessionDTO(
            period: period,
            periodStart: Self.isoDate(range.start),
            periodEnd: Self.isoDate(range.endInclusive),
            incomeTotalIls: form874.totalSalesInclVat,
            expenseTotalIls: form874.totalPurchasesInclVat,
            outputVatIls: form874.outputVat,
            inputVatIls: form874.inputVatClaimed,
            netVatPayableIls: form874.netVat,
            withholdingTaxIls: withholding.vatRounded(2),
            transactionCount: docs.count,
            reviewCount: reviewCount,
            lastCalculatedAt: Self.isoTimestamp(.now),
            transactions: transactions.sorted { ($0.issueDate ?? "") > ($1.issueDate ?? "") },
            warnings: warnings
        )
    }

    // MARK: - Fetch

    private static func fetchDocuments(
        context: ModelContext,
        range: (start: Date, endExclusive: Date, endInclusive: Date)
    ) -> [DocumentEntity] {
        let start = range.start
        let end = range.endExclusive
        let descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { doc in
                !doc.isDeleted && doc.issueDate >= start && doc.issueDate < end
            }
        )
        return ((try? context.fetch(descriptor)) ?? []).filter { $0.excludedAt == nil }
    }

    // MARK: - Period → date range

    /// Delegates to `TaxPeriodResolver` (sole period-key authority) for compatibility with existing call sites.
    static func dateRange(for period: String) -> (start: Date, endExclusive: Date, endInclusive: Date) {
        TaxPeriodResolver.dateRange(for: period)
    }

    // MARK: - Date formatting

    private static func isoDate(_ date: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withFullDate]
        return f.string(from: date)
    }

    private static func isoTimestamp(_ date: Date) -> String {
        ISO8601DateFormatter().string(from: date)
    }
}

// MARK: - Local construction support

extension VatSessionTransactionDTO {
    /// Memberwise initializer for building transactions locally (the struct defines a
    /// custom `init(from:)`, so Swift does not synthesize one).
    init(
        id: String,
        transactionType: String?,
        documentType: String?,
        supplierName: String?,
        issueDate: String?,
        totalAmountIls: Double?,
        vatAmountIls: Double?,
        allocationNumber: String?,
        storageUrl: String?,
        storagePath: String?,
        currency: String?,
        exchangeRate: Double?,
        originalAmount: Double?,
        vatExemptSupplier: Bool?,
        withholdingTax: Double?,
        needsReview: Bool?,
        reviewReasons: [String]?,
        status: String?,
        deductibleVatIls: Double?,
        claimEligibility: String?,
        category: String?
    ) {
        self.id = id
        self.transactionType = transactionType
        self.documentType = documentType
        self.supplierName = supplierName
        self.issueDate = issueDate
        self.totalAmountIls = totalAmountIls
        self.vatAmountIls = vatAmountIls
        self.allocationNumber = allocationNumber
        self.storageUrl = storageUrl
        self.storagePath = storagePath
        self.currency = currency
        self.exchangeRate = exchangeRate
        self.originalAmount = originalAmount
        self.vatExemptSupplier = vatExemptSupplier
        self.withholdingTax = withholdingTax
        self.needsReview = needsReview
        self.reviewReasons = reviewReasons
        self.status = status
        self.deductibleVatIls = deductibleVatIls
        self.claimEligibility = claimEligibility
        self.category = category
    }
}
