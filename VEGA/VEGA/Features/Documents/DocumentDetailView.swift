import PDFKit
import SwiftData
import SwiftUI
import UIKit
import os

/// Local-first document profile card: full field set, source preview (image or PDF,
/// tap to expand), and actions (edit / approve / delete) — all backed by SwiftData,
/// no network call for local documents.
struct DocumentDetailView: View {
    let documentID: String
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppEnvironment.self) private var env
    @Environment(AppRouter.self) private var router
    @Query(filter: #Predicate<DocumentEntity> { doc in doc.isDeleted == false })
    private var docs: [DocumentEntity]
    @Query private var relatedFiles: [DocumentFileEntity]

    @State private var showSourceViewer = false
    @State private var showDeleteConfirm = false
    @State private var reviewSheet: LocalReviewSheet?

    init(documentID: String) {
        self.documentID = documentID
        _relatedFiles = Query(
            filter: #Predicate<DocumentFileEntity> { $0.documentID == documentID },
            sort: \DocumentFileEntity.createdAt
        )
    }

    private var doc: DocumentEntity? { docs.first(where: { $0.id == documentID }) }
    private let formatter = MoneyFormatter.shared
    private let vat = VATCalculator()

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()
            if let doc {
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        preview(doc)
                        relatedFilesCard(doc)
                        statusCard(doc)
                        detailsCard(doc)
                        amountsCard(doc)
                        actions(doc)
                    }
                    .padding(16)
                }
            } else {
                Text(String(localized: "detail.notFound"))
                    .foregroundStyle(.secondary)
            }
        }
        .navigationTitle(String(localized: "detail.title"))
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showSourceViewer) {
            if let doc {
                LocalSourceViewerSheet(source: doc.sourceThumbnail)
            }
        }
        .confirmationDialog(
            "למחוק את המסמך?",
            isPresented: $showDeleteConfirm,
            titleVisibility: .visible
        ) {
            Button("מחק", role: .destructive) {
                if let doc { delete(doc) }
            }
            Button("ביטול", role: .cancel) {}
        }
        .sheet(item: $reviewSheet) { sheet in
            switch sheet {
            case .exclude:
                LocalExclusionSheet { reason, note in
                    if let doc { exclude(doc: doc, reason: reason, note: note) }
                    reviewSheet = nil
                }
            }
        }
        .task(id: documentID) {
            guard doc != nil else {
                Logger.documents.warning("document detail load missing localId=\(documentID, privacy: .public)")
                DocumentNavigationLog.write("document detail load missing localId=\(documentID)")
                return
            }
            Logger.documents.info("document detail loaded localId=\(documentID, privacy: .public)")
            DocumentNavigationLog.write("document detail loaded localId=\(documentID)")
        }
    }

    @ViewBuilder
    private func preview(_ doc: DocumentEntity) -> some View {
        if case .none = doc.sourceThumbnail {
            EmptyView()
        } else {
            Button {
                showSourceViewer = true
            } label: {
                SourceThumbnailView(
                    source: doc.sourceThumbnail,
                    fallbackSystemImage: "doc.text",
                    tint: Color.vegaGold,
                    size: 180,
                    cornerRadius: 16
                )
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private func statusCard(_ doc: DocumentEntity) -> some View {
        let reasons = DocumentReviewReason.hebrew(DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw))
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(doc.excludedAt != nil ? "מוחרג מהנהלת חשבונות" : doc.needsReview ? "דורש בדיקה" : "מאושר")
                    .font(.vegaCaption)
                    .foregroundStyle(doc.needsReview ? Color.warning : Color.income)
                Spacer()
                Text(doc.typeLabelHe)
                    .font(.vegaCaption)
                    .foregroundStyle(.secondary)
            }
            ForEach(reasons, id: \.self) { reason in
                HStack(spacing: 4) {
                    Image(systemName: "flag.fill")
                        .font(.caption2)
                        .foregroundStyle(Color.warning)
                    Text(reason)
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaInkSub)
                }
            }
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private func relatedFilesCard(_ doc: DocumentEntity) -> some View {
        if !relatedFiles.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("קבצים קשורים").font(.vegaCaption).foregroundStyle(.secondary)
                ForEach(relatedFiles) { file in
                    HStack {
                        Image(systemName: file.mimeType == "application/pdf" ? "doc.richtext" : "photo")
                        VStack(alignment: .leading) {
                            Text(file.originalFileName).lineLimit(1)
                            Text(file.role).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if file.isPrimary { Image(systemName: "star.fill").foregroundStyle(Color.vegaGold) }
                        Menu {
                            ForEach(["tax_document", "payment_receipt", "withholding_certificate", "supporting", "unknown"], id: \.self) { role in
                                Button(role) { file.role = role; markFilesChanged(doc) }
                            }
                            if !file.isPrimary { Button("הגדר כראשי") { selectPrimary(file, document: doc) } }
                        } label: { Image(systemName: "ellipsis.circle") }
                    }
                }
            }
            .padding(16)
            .background(Color.vegaSurface)
            .clipShape(RoundedRectangle(cornerRadius: 16))
        }
    }

    @ViewBuilder
    private func detailsCard(_ doc: DocumentEntity) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            detailRow(label: String(localized: "detail.supplier"),
                      value: doc.supplierName ?? String(localized: "document.unknownSupplier"))
            if let invoiceNumber = doc.invoiceNumber, !invoiceNumber.isEmpty {
                detailRow(label: "מספר חשבונית", value: invoiceNumber)
            }
            if let supplierTaxId = doc.supplierTaxId, !supplierTaxId.isEmpty {
                detailRow(label: "מספר עוסק ספק", value: supplierTaxId)
            }
            if let customerTaxId = doc.customerTaxId, !customerTaxId.isEmpty {
                detailRow(label: "מספר עוסק לקוח", value: customerTaxId)
            }
            if let allocationNumber = doc.allocationNumber, !allocationNumber.isEmpty {
                detailRow(label: "מספר הקצאה", value: allocationNumber)
            }
            detailRow(label: String(localized: "detail.date"),
                      value: formatter.formatDate(doc.issueDate))
            detailRow(label: String(localized: "detail.period"),
                      value: formatter.periodLabel(for: doc.taxPeriod))
            detailRow(label: String(localized: "detail.category"),
                      value: doc.category ?? "—")
            detailRow(
                label: String(localized: "detail.vatDeduction"),
                value: formatter.formatPercent(vat.deductionRatio(for: doc.category))
            )
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private func amountsCard(_ doc: DocumentEntity) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            detailRow(label: "לפני מע״מ", value: formatter.formatILS(doc.amount))
            detailRow(label: String(localized: "detail.vat"), value: formatter.formatILS(doc.vatAmount))
            detailRow(label: "סה״כ", value: formatter.formatILS(Double(doc.totalAmountMinor) / 100))
            if doc.withholdingTaxAmountMinor != 0 {
                detailRow(label: "ניכוי מס במקור", value: formatter.formatILS(Double(doc.withholdingTaxAmountMinor) / 100))
                let netPaymentMinor = doc.totalAmountMinor - doc.withholdingTaxAmountMinor
                detailRow(label: "סכום סופי לתשלום", value: formatter.formatILS(Double(netPaymentMinor) / 100))
            }
            if doc.currency != "ILS" {
                detailRow(label: "מטבע", value: doc.currency)
            }
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private func actions(_ doc: DocumentEntity) -> some View {
        VStack(spacing: 12) {
            PrimaryButton(
                title: String(localized: "detail.edit"),
                action: { router.push(.documentEdit(id: documentID), to: router.selectedTab) }
            )
            if doc.needsReview {
                Button {
                    approve(doc)
                } label: {
                    Label(String(localized: "review.approve"), systemImage: "checkmark.circle.fill")
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                }
                .buttonStyle(.bordered)
                .tint(Color.income)
            }
            if doc.excludedAt != nil {
                Button("החזר לבדיקה") { restore(doc) }
                    .buttonStyle(.bordered)
            } else {
                Button("החרג מהנהלת חשבונות") { reviewSheet = .exclude }
                    .buttonStyle(.bordered)
                    .tint(Color.warning)
            }
            Button(role: .destructive) {
                showDeleteConfirm = true
            } label: {
                Label(String(localized: "documents.delete"), systemImage: "trash")
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
            }
            .buttonStyle(.bordered)
        }
    }

    private func exclude(doc: DocumentEntity, reason: String, note: String?) {
        doc.exclusionReason = reason
        doc.exclusionNote = note
        doc.excludedAt = .now
        doc.needsReview = false
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = .now
        save()
        Task { await env.syncPendingChangesAndRefresh() }
    }

    private func restore(_ doc: DocumentEntity) {
        doc.exclusionReason = nil
        doc.exclusionNote = nil
        doc.excludedAt = nil
        doc.needsReview = true
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = .now
        save()
        Task { await env.syncPendingChangesAndRefresh() }
    }

    private func markFilesChanged(_ doc: DocumentEntity) {
        doc.needsReview = true
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = .now
        save()
    }

    private func selectPrimary(_ selected: DocumentFileEntity, document: DocumentEntity) {
        for file in relatedFiles { file.isPrimary = file.id == selected.id }
        markFilesChanged(document)
    }

    private func approve(_ doc: DocumentEntity) {
        doc.needsReview = false
        doc.reviewReasonsRaw = nil
        doc.validationStatus = "valid"
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = .now
        save()
        Task { await env.syncPendingChangesAndRefresh() }
    }

    private func delete(_ doc: DocumentEntity) {
        DocumentDeletion.markDeleted(doc)
        save()
        Task { await env.syncPendingChangesAndRefresh() }
        dismiss()
    }

    private func save() {
        do {
            try context.save()
        } catch {
            Logger.documents.error("document detail save failed id=\(documentID, privacy: .public) error=\(error.localizedDescription, privacy: .public)")
        }
    }

    @ViewBuilder
    private func detailRow(label: String, value: String) -> some View {
        HStack {
            Text(label)
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            Spacer()
            Text(value)
                .font(.vegaBody)
                .multilineTextAlignment(.trailing)
        }
    }
}

private enum LocalReviewSheet: String, Identifiable {
    case exclude
    var id: String { rawValue }
}

private struct LocalExclusionSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var note = ""
    let onSubmit: @MainActor (String, String?) -> Void
    private let reasons = [("personal", "אישי"), ("duplicate", "כפול"), ("not_tax_relevant", "לא רלוונטי למס"), ("wrong_business", "עסק שגוי"), ("other", "אחר")]

    var body: some View {
        NavigationStack {
            Form {
                Picker("סיבה", selection: $reason) {
                    Text("בחר סיבה").tag("")
                    ForEach(reasons, id: \.0) { Text($0.1).tag($0.0) }
                }
                if reason == "other" { TextField("הערה נדרשת", text: $note, axis: .vertical) }
            }
            .navigationTitle("החרגת עסקה")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("החרג") {
                        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
                        onSubmit(reason, trimmed.isEmpty ? nil : trimmed)
                    }
                    .disabled(reason.isEmpty || (reason == "other" && note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty))
                }
            }
        }
    }
}

/// Full-screen local viewer for a document's source image or PDF — reads straight
/// from the sandbox file already cached on-device, no network call.
private struct LocalSourceViewerSheet: View {
    let source: SourceThumbnail
    @Environment(\.dismiss) private var dismiss
    @State private var image: UIImage?
    @State private var loadFailed = false

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()
                switch source {
                case .pdf(let url):
                    LocalPDFKitView(url: url)
                case .image(let url):
                    if let image {
                        ZoomableImageView(image: image)
                    } else if loadFailed {
                        ContentUnavailableView("לא ניתן לפתוח את הקובץ", systemImage: "doc.questionmark")
                    } else {
                        ProgressView()
                            .tint(Color.vegaGold)
                            .task { await load(url) }
                    }
                case .none:
                    ContentUnavailableView("אין קובץ מקור", systemImage: "doc.questionmark")
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("סגור") { dismiss() }
                }
            }
        }
    }

    private func load(_ url: URL) async {
        let loaded = await Task.detached(priority: .utility) {
            (try? Data(contentsOf: url)).flatMap(UIImage.init(data:))
        }.value
        if let loaded {
            image = loaded
        } else {
            loadFailed = true
        }
    }
}

private struct LocalPDFKitView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.document = PDFDocument(url: url)
        return view
    }

    func updateUIView(_ uiView: PDFView, context: Context) {}
}

struct DocumentEditView: View {
    let documentID: String

    @Environment(AppEnvironment.self) private var env
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<DocumentEntity> { doc in doc.isDeleted == false })
    private var docs: [DocumentEntity]

    @State private var supplierName = ""
    @State private var invoiceNumber = ""
    @State private var supplierTaxId = ""
    @State private var subtotal = ""
    @State private var vat = ""
    @State private var total = ""
    @State private var category = ""
    @State private var currency = "ILS"
    @State private var isIncome = false
    @State private var loadedDocumentID: String?
    @State private var error: String?

    private var doc: DocumentEntity? { docs.first(where: { $0.id == documentID }) }

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()
            if let doc {
                Form {
                    Section("VAT AI coworker") {
                        HStack {
                            Text(doc.needsReview ? "דורש בדיקה" : "מוכן לאישור")
                                .foregroundStyle(doc.needsReview ? Color.expense : Color.income)
                            Spacer()
                            Text(doc.syncState)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Text(vatImpactSummary)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }

                    Section("פרטי מסמך") {
                        TextField("ספק / לקוח", text: $supplierName)
                        TextField("מספר חשבונית", text: $invoiceNumber)
                        TextField("מספר עוסק", text: $supplierTaxId)
                        Toggle(isIncome ? "הכנסה" : "הוצאה", isOn: $isIncome)
                    }

                    Section("סכומים") {
                        TextField("לפני מע״מ", text: $subtotal)
                            .keyboardType(.decimalPad)
                        TextField("מע״מ", text: $vat)
                            .keyboardType(.decimalPad)
                        TextField("סה״כ", text: $total)
                            .keyboardType(.decimalPad)
                        TextField("מטבע", text: $currency)
                    }

                    Section("סיווג") {
                        TextField("קטגוריה", text: $category)
                    }

                    if let error {
                        Section {
                            Text(error)
                                .foregroundStyle(Color.expense)
                                .font(.footnote)
                        }
                    }

                    Section {
                        Button("שמור לאישור וסנכרון") {
                            Task { await save(doc) }
                        }
                        .frame(maxWidth: .infinity, alignment: .center)
                    }
                }
                .scrollContentBackground(.hidden)
            } else {
                ContentUnavailableView(String(localized: "detail.notFound"), systemImage: "doc.text")
            }
        }
            .navigationTitle(String(localized: "detail.edit"))
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { loadIfNeeded() }
            .onChange(of: documentID) { _, _ in loadIfNeeded(force: true) }
    }

    private var vatImpactSummary: String {
        let vatValue = Double(vat.replacingOccurrences(of: ",", with: ".")) ?? 0
        if isIncome {
            return "מע״מ עסקאות שיופיע בדוח: ₪\(Int(vatValue))"
        }
        return "מע״מ תשומות לבדיקה/ניכוי: ₪\(Int(vatValue))"
    }

    private func loadIfNeeded(force: Bool = false) {
        guard force || loadedDocumentID != documentID, let doc else { return }
        supplierName = doc.supplierName ?? ""
        invoiceNumber = doc.invoiceNumber ?? ""
        supplierTaxId = doc.supplierTaxId ?? ""
        subtotal = String(doc.amount)
        vat = String(doc.vatAmount)
        total = String(Double(doc.totalAmountMinor) / 100)
        category = doc.category ?? ""
        currency = doc.currency
        isIncome = doc.isIncome
        loadedDocumentID = documentID
    }

    private func parseAmount(_ value: String) -> Double? {
        let normalized = value.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        guard !normalized.isEmpty else { return nil }
        return Double(normalized)
    }

    @MainActor
    private func save(_ doc: DocumentEntity) async {
        guard let subtotalValue = parseAmount(subtotal),
              let vatValue = parseAmount(vat) else {
            error = "נא להזין סכומים תקינים"
            return
        }

        doc.supplierName = supplierName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : supplierName
        doc.invoiceNumber = invoiceNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : invoiceNumber
        doc.supplierTaxId = supplierTaxId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : supplierTaxId
        doc.category = category.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : category
        doc.currency = currency.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "ILS" : currency
        doc.isIncome = isIncome
        doc.subtotalAmountMinor = Int64((subtotalValue * 100).rounded())
        doc.vatAmountMinor = Int64((vatValue * 100).rounded())
        if let totalValue = parseAmount(total) {
            doc.totalAmountMinor = Int64((totalValue * 100).rounded())
        } else {
            doc.totalAmountMinor = doc.subtotalAmountMinor + doc.vatAmountMinor
        }
        DocumentReviewValidation.applyReviewState(to: doc)
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = .now

        do {
            try context.save()
            await env.syncPendingChangesAndRefresh()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
