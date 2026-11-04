import os
import SwiftData
import SwiftUI
import UIKit

struct ScanResultView: View {
    let result: ExtractionResult
    let capturedImage: UIImage?

    @Environment(AppEnvironment.self) private var env
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppRouter.self) private var router

    @State private var supplierName: String
    @State private var amountText: String
    @State private var vatAmountText: String
    @State private var isIncome: Bool
    @State private var category: String
    @State private var isSaving = false
    @State private var error: Error?

    init(result: ExtractionResult, capturedImage: UIImage?) {
        self.result = result
        self.capturedImage = capturedImage
        _supplierName   = State(initialValue: result.supplierName ?? "")
        _amountText     = State(initialValue: result.amount.map { String($0) } ?? "")
        _vatAmountText  = State(initialValue: result.vatAmount.map { String($0) } ?? "")
        _isIncome       = State(initialValue: result.isIncome)
        _category       = State(initialValue: result.category ?? "other")
    }

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    // Confidence indicator
                    confidenceHeader

                    if let capturedImage {
                        sourcePreview(capturedImage)
                    }

                    summaryCard

                    // Document type / flag badges
                    extractionFlags

                    // Editable fields
                    fieldGroup

                    // Income / Expense toggle
                    classificationToggle

                    if let error {
                        Text(error.localizedDescription)
                            .font(.vegaCaption)
                            .foregroundStyle(Color.expense)
                    }

                    PrimaryButton(
                        title: String(localized: "scanResult.confirm"),
                        action: save,
                        isLoading: isSaving
                    )
                }
                .padding(24)
            }
        }
        .navigationTitle(String(localized: "scanResult.title"))
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private var extractionFlags: some View {
        VStack(alignment: .leading, spacing: 10) {
            // Document type + allocation number
            HStack(spacing: 8) {
                if let docType = result.documentType {
                    documentTypeBadge(docType)
                }
                if let alloc = result.allocationNumber {
                    Text("הקצאה: \(alloc)")
                        .font(.vegaCaption.monospacedDigit())
                        .foregroundStyle(Color.vegaInkSub)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Color.vegaSurfaceAlt)
                        .clipShape(Capsule())
                }
            }

            // VAT exempt supplier warning
            if result.vatExemptSupplier {
                HStack(spacing: 6) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.caption)
                        .foregroundStyle(Color.warning)
                    Text("עוסק פטור — אין קיזוז מע״מ")
                        .font(.vegaCaption)
                        .foregroundStyle(Color.warning)
                }
                .padding(10)
                .background(Color.vegaAmberSoft)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }

            // Review reasons
            if !result.reviewReasons.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(result.reviewReasons, id: \.self) { reason in
                        HStack(spacing: 6) {
                            Image(systemName: "flag.fill")
                                .font(.caption2)
                                .foregroundStyle(Color.warning)
                            Text(DocumentReviewReason.hebrew(reason))
                                .font(.vegaCaption)
                                .foregroundStyle(Color.vegaInkSub)
                        }
                    }
                }
                .padding(10)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        }
    }

    @ViewBuilder
    private func documentTypeBadge(_ type: String) -> some View {
        let (label, color): (String, Color) = switch type {
        case "tax_invoice":         ("חשבונית מס", .income)
        case "receipt":             ("קבלה", .vegaGold)
        case "tax_invoice_receipt": ("חשבונית מס/קבלה", .income)
        case "credit_note":         ("חשבונית זיכוי", .expense)
        case "proforma":            ("חשבונית עסקה", .vegaInkSub)
        default:                    (type, .vegaInkSub)
        }
        Text(label)
            .font(.vegaCaption)
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }

    private func sourcePreview(_ image: UIImage) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("מקור המסמך")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)

            Image(uiImage: image)
                .resizable()
                .scaledToFit()
                .frame(maxHeight: 220)
                .frame(maxWidth: .infinity)
                .background(Color.vegaSurfaceAlt)
                .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var summaryCard: some View {
        let issueDate = result.issueDate ?? .now
        let period = IsraeliVATEngine.period(for: issueDate, frequency: .bimonthly)
        let summary = DocumentSummary.transactionSummary(
            isIncome: isIncome,
            supplierName: supplierName,
            total: Double(amountText),
            vat: Double(vatAmountText),
            date: issueDate
        )

        return VStack(alignment: .leading, spacing: 8) {
            Text(summary)
                .font(.vegaBody)
                .foregroundStyle(Color.vegaInk)
                .fixedSize(horizontal: false, vertical: true)

            Text("נוסף לתקופה \(MoneyFormatter.shared.periodLabel(for: period))")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var confidenceHeader: some View {
        HStack {
            Image(systemName: result.source == .onDevice ? "iphone" : "cloud")
                .foregroundStyle(Color.vegaGold)
            Text(String(localized: result.source == .onDevice ? "scanResult.source.device" : "scanResult.source.server"))
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            Spacer()
            confidenceBadge
        }
    }

    private var confidenceBadge: some View {
        let color: Color = result.confidence >= 0.7 ? .highConfidence :
                           result.confidence >= 0.5 ? .midConfidence : .lowConfidence
        return Text("\(Int(result.confidence * 100))%")
            .font(.vegaCaption)
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(color.opacity(0.15))
            .clipShape(Capsule())
    }

    private var fieldGroup: some View {
        VStack(alignment: .leading, spacing: 16) {
            editableField(label: String(localized: "scanResult.supplier"), text: $supplierName)
            editableField(label: String(localized: "scanResult.amount"), text: $amountText, keyboard: .decimalPad)
            editableField(label: String(localized: "scanResult.vatAmount"), text: $vatAmountText, keyboard: .decimalPad)
        }
    }

    private var classificationToggle: some View {
        HStack {
            Text(String(localized: isIncome ? "scanResult.income" : "scanResult.expense"))
                .font(.vegaHeadline)
                .foregroundStyle(isIncome ? Color.income : Color.expense)
            Spacer()
            Toggle("", isOn: $isIncome)
                .labelsHidden()
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder
    private func editableField(label: String, text: Binding<String>, keyboard: UIKeyboardType = .default) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            TextField("", text: text)
                .keyboardType(keyboard)
                .padding(14)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private func save() {
        guard !isSaving else { return }
        isSaving = true
        error = nil

        Task {
            do {
                try saveLocally()
                env.triggerDocumentRefresh()
                router.switchTab(.income)
                dismiss()
            } catch {
                self.error = error
                Logger.scanner.error("saveLocally failed: \(error.localizedDescription, privacy: .public)")
            }
            isSaving = false
        }
    }

    private func saveLocally() throws {
        // Local-first MVP writes `localOnly` records. Optional server promotion belongs in
        // an explicit sync/publish flow, not in the scan confirmation path.
        let subtotal = Double(amountText) ?? 0
        let vat = Double(vatAmountText) ?? 0
        let businessType: BusinessType = result.vatExemptSupplier ? .osekPatur : .osekMorshe
        let deductionRatio = isIncome ? 1.0 : DeductionRules.ratio(for: category, businessType: businessType)
        let issueDate = result.issueDate ?? .now
        // Canonical bimonthly period key: "YYYY-MM/YYYY-MM" (TaxPeriodResolver is sole authority).
        let taxPeriod = TaxPeriodResolver.bimonthlyPeriod(for: issueDate)
        let doc = DocumentEntity(
            isIncome: isIncome,
            subtotalAmountMinor: Int64(subtotal * 100),
            vatAmountMinor: Int64(vat * 100),
            totalAmountMinor: Int64((subtotal + vat) * 100),
            vatDeductionRatio: deductionRatio,
            currency: "ILS",
            category: category,
            supplierName: supplierName.isEmpty ? nil : supplierName,
            issueDate: issueDate,
            taxPeriod: taxPeriod,
            syncState: "localOnly"
        )
        doc.rawOCRText = result.rawOCRText.isEmpty ? nil : result.rawOCRText
        doc.rawLLMJSON = result.rawLLMJSON
        doc.documentType = result.documentType
        doc.invoiceNumber = result.invoiceNumber
        doc.supplierTaxId = result.supplierTaxId
        doc.customerTaxId = result.customerTaxId
        doc.allocationNumber = result.allocationNumber
        doc.vatPeriod = taxPeriod
        doc.vatExemptSupplier = result.vatExemptSupplier ? true : nil
        doc.reviewReasonsRaw = result.reviewReasons.isEmpty ? nil :
            DocumentReviewValidation.encodeReasons(result.reviewReasons)
        doc.needsReview = !result.reviewReasons.isEmpty
        doc.validationStatus = result.reviewReasons.isEmpty ? "valid" : "pending"
        doc.sourceType = "scanner"
        context.insert(doc)
        try context.save()
    }
}
