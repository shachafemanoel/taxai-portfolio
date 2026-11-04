import PDFKit
import PhotosUI
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct DocumentProfileView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var store: DocumentProfileStore?
    @State private var activeSheet: ProfileSheet?
    @State private var isFileImporterPresented = false
    @State private var selectedPhoto: PhotosPickerItem?
    let documentId: String

    var body: some View {
        Group {
            if let store {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if let err = store.errorMessage {
                            Text(err).font(.vegaCaption).foregroundStyle(Color.expense)
                        }
                        if let p = store.profile {
                            DocumentSourcePreview(documentId: documentId, title: p.supplierName ?? "מסמך מקור")

                            relatedFilesSection(p, store: store)

                            profileRow("סה״כ כולל מע״מ", MoneyFormatter.shared.formatILS(p.totalAmount ?? 0), evidence: evidence("total_amount", in: p))
                            profileRow("סכום לפני מע״מ", MoneyFormatter.shared.formatILS(p.subtotalAmount ?? 0), evidence: evidence("subtotal_amount", in: p))
                            profileRow("מע״מ", MoneyFormatter.shared.formatILS(p.vatAmount ?? 0), evidence: evidence("vat_amount", in: p))
                            profileRow("ניכוי מס במקור", MoneyFormatter.shared.formatILS(p.withholdingTax ?? 0), evidence: evidence("withholding_tax", in: p))
                            profileRow("שם ספק", p.supplierName ?? "—")
                            profileRow("ח.פ / ע.מ", p.supplierTaxId ?? "—")
                            profileRow("תאריך מסמך", p.documentDate ?? "—")

                            Text("מספרי מעקב")
                                .font(.vegaCaption)
                                .foregroundStyle(.secondary)
                                .padding(.top, 4)
                            profileRow("מספר מסמך / אסמכתא", p.invoiceNumber ?? "—")
                            profileRow("מספר הקצאה", p.allocationNumber ?? "—")

                            let warnings = profileWarnings(for: p)
                            if !warnings.isEmpty {
                                VStack(alignment: .leading, spacing: 4) {
                                    Label("דברים לבדיקה", systemImage: "exclamationmark.triangle.fill")
                                        .font(.vegaCaption)
                                        .foregroundStyle(Color.warning)
                                    ForEach(warnings, id: \.self) { reason in
                                        Text("• \(reason)")
                                            .font(.vegaCaption)
                                            .foregroundStyle(Color.warning)
                                    }
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(10)
                                .background(Color.warning.opacity(0.12))
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                            }

                            HStack(spacing: 8) {
                                if p.capabilities.canEdit {
                                    Button("ערוך נתונים") { activeSheet = .edit }
                                }
                                if p.capabilities.canApprove {
                                    Button("אשר") { Task { await store.sendAction("approve") } }
                                        .tint(.income)
                                }
                                if p.isExcluded {
                                    Button("החזר לבדיקה") { Task { await store.sendAction("restore_to_review") } }
                                } else {
                                    Button("החרג") { activeSheet = .exclude }
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            if p.capabilities.canSoftDelete {
                                Button("מחק") { Task { await store.sendAction("soft_delete") } }
                                    .buttonStyle(.bordered)
                                    .tint(.expense)
                            }
                            if !p.isExcluded, ["processed", "approved"].contains(p.status?.lowercased() ?? "") {
                                Button("שמור ב-Google Drive") { Task { await store.exportToDrive() } }
                                    .buttonStyle(.bordered)
                            }
                            if let message = store.driveExportMessage {
                                Text(message).font(.vegaCaption).foregroundStyle(Color.income)
                            }
                            if store.isWorking { ProgressView().tint(.vegaGold) }
                        } else if store.isLoading {
                            ProgressView().tint(.vegaGold)
                        } else {
                            Text("המסמך לא נמצא").font(.vegaCaption)
                        }
                    }
                    .padding(16)
                }
                .background(Color.vegaDark.ignoresSafeArea())
                .sheet(item: $activeSheet) { sheet in
                    switch sheet {
                    case .edit:
                        if let profile = store.profile {
                        DocumentFieldsEditSheet(profile: profile) { payload in
                            await store.save(fields: payload)
                            activeSheet = nil
                        }
                        }
                    case .exclude:
                        ExclusionReasonSheet { reason, note in
                            await store.sendAction("exclude_from_accounting", exclusionReason: reason, exclusionNote: note)
                            activeSheet = nil
                        }
                    case .evidence(let evidence):
                        FieldEvidenceSheet(evidence: evidence, file: store.profile?.relatedFiles.first { $0.id == evidence.fileId })
                    case .file(let file):
                        RelatedFileViewer(file: file, documentId: documentId)
                    case .camera:
                        CameraPicker { image in
                            activeSheet = nil
                            guard let data = image.jpegData(compressionQuality: 0.9) else { return }
                            Task { await store.addFile(data: data, filename: "camera.jpg", mimeType: "image/jpeg") }
                        }
                    }
                }
                .fileImporter(
                    isPresented: $isFileImporterPresented,
                    allowedContentTypes: [.pdf, .jpeg, .png, .heic, .html, .data],
                    allowsMultipleSelection: false
                ) { result in
                    guard case .success(let urls) = result, let url = urls.first else { return }
                    let didAccess = url.startAccessingSecurityScopedResource()
                    defer { if didAccess { url.stopAccessingSecurityScopedResource() } }
                    guard let data = try? Data(contentsOf: url) else { return }
                    Task { await store.addFile(data: data, filename: url.lastPathComponent, mimeType: UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream") }
                }
                .onChange(of: selectedPhoto) { _, item in
                    guard let item else { return }
                    Task {
                        guard let data = try? await item.loadTransferable(type: Data.self) else { return }
                        await store.addFile(data: data, filename: "photo.jpg", mimeType: "image/jpeg")
                        selectedPhoto = nil
                    }
                }
            } else {
                ProgressView().task {
                    let next = DocumentProfileStore(env: env, documentId: documentId)
                    await next.load()
                    store = next
                }
            }
        }
        .navigationTitle("פרופיל מסמך")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func profileRow(_ title: String, _ value: String, evidence: MobileDocumentFieldEvidenceDTO? = nil) -> some View {
        HStack {
            Text(title).font(.vegaCaption).foregroundStyle(.secondary)
            if let evidence {
                Button { activeSheet = .evidence(evidence) } label: {
                    Image(systemName: "doc.text.magnifyingglass").accessibilityLabel("הצג מקור ל-\(title)")
                }
                .buttonStyle(.plain)
            }
            Spacer()
            Text(value).font(.vegaBody)
        }
        .padding(10)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func evidence(_ field: String, in profile: MobileDocumentProfileDTO) -> MobileDocumentFieldEvidenceDTO? {
        profile.fieldEvidence.first { $0.field == field }
    }

    @ViewBuilder
    private func relatedFilesSection(_ profile: MobileDocumentProfileDTO, store: DocumentProfileStore) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("קבצים קשורים").font(.vegaCaption).foregroundStyle(.secondary)
                Spacer()
                Menu {
                    Button("בחר קובץ") { isFileImporterPresented = true }
                    PhotosPicker(selection: $selectedPhoto, matching: .images) { Text("בחר תמונה") }
                    Button("צלם") { activeSheet = .camera }
                } label: {
                    Label("הוסף", systemImage: "plus")
                }
            }
            ForEach(profile.relatedFiles) { file in
                HStack(spacing: 10) {
                    Button { activeSheet = .file(file) } label: {
                        Image(systemName: file.mimeType == "application/pdf" ? "doc.richtext" : "photo")
                        VStack(alignment: .leading) {
                            Text(file.originalFileName).lineLimit(1)
                            Text(roleLabel(file.role)).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .buttonStyle(.plain)
                    Spacer()
                    if file.isPrimary { Image(systemName: "star.fill").foregroundStyle(Color.vegaGold).accessibilityLabel("קובץ ראשי") }
                    Menu {
                        ForEach(["tax_document", "payment_receipt", "withholding_certificate", "supporting", "unknown"], id: \.self) { role in
                            Button(roleLabel(role)) { Task { await store.updateFile(file.id, role: role) } }
                        }
                        if !file.isPrimary { Button("הגדר כראשי") { Task { await store.updateFile(file.id, isPrimary: true) } } }
                    } label: { Image(systemName: "ellipsis.circle") }
                }
                .padding(10)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
    }

    private func roleLabel(_ role: String) -> String {
        switch role {
        case "tax_document": "מסמך מס"
        case "payment_receipt": "אישור תשלום"
        case "withholding_certificate": "אישור ניכוי מס"
        case "supporting": "מסמך תומך"
        default: "לא סווג"
        }
    }

    /// Union of client-side number checks and backend review reasons, in Hebrew (deduped).
    private func profileWarnings(for p: MobileDocumentProfileDTO) -> [String] {
        let input = DocumentNumberValidation.Input(
            subtotal: p.subtotalAmount,
            vat: p.vatAmount,
            total: p.totalAmount,
            withholding: p.withholdingTax,
            invoiceNumber: p.invoiceNumber,
            allocationNumber: p.allocationNumber,
            isInvoice: p.recordType == "invoice"
        )
        let codes = DocumentNumberValidation.warnings(for: input) + p.reviewReasons
        var seen = Set<String>()
        return codes.compactMap { code in
            guard seen.insert(code).inserted else { return nil }
            return DocumentReviewReason.hebrew(code)
        }
    }
}

private enum ProfileSheet: Identifiable {
    case edit
    case exclude
    case evidence(MobileDocumentFieldEvidenceDTO)
    case file(MobileDocumentRelatedFileDTO)
    case camera

    var id: String {
        switch self {
        case .edit: "edit"
        case .exclude: "exclude"
        case .evidence(let value): "evidence-\(value.id)"
        case .file(let value): "file-\(value.id)"
        case .camera: "camera"
        }
    }
}

private struct FieldEvidenceSheet: View {
    @Environment(\.dismiss) private var dismiss
    let evidence: MobileDocumentFieldEvidenceDTO
    let file: MobileDocumentRelatedFileDTO?

    var body: some View {
        NavigationStack {
            List {
                LabeledContent("שדה", value: evidence.field)
                LabeledContent("ערך", value: evidence.value)
                if let confidence = evidence.confidence {
                    LabeledContent("ביטחון", value: confidence.formatted(.percent.precision(.fractionLength(0))))
                }
                if let file { LabeledContent("קובץ", value: file.originalFileName) }
                if let page = evidence.page { LabeledContent("עמוד", value: String(page)) }
                if let snippet = evidence.snippet, !snippet.isEmpty {
                    Section("קטע מקור") { Text(snippet) }
                }
            }
            .navigationTitle("ראיית שדה")
            .toolbar { Button("סגור") { dismiss() } }
        }
    }
}

private struct ExclusionReasonSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var note = ""
    let onSubmit: @MainActor (String, String?) async -> Void

    private let reasons = [
        ("personal", "אישי"),
        ("duplicate", "כפול"),
        ("not_tax_relevant", "לא רלוונטי למס"),
        ("wrong_business", "עסק שגוי"),
        ("other", "אחר")
    ]

    var body: some View {
        NavigationStack {
            Form {
                Picker("סיבה", selection: $reason) {
                    Text("בחר סיבה").tag("")
                    ForEach(reasons, id: \.0) { Text($0.1).tag($0.0) }
                }
                if reason == "other" { TextField("הערה נדרשת", text: $note, axis: .vertical) }
                Text("העסקה והקבצים יישמרו, אך לא ייכללו בחישובי הנהלת חשבונות ומע״מ.")
                    .font(.vegaCaption)
                    .foregroundStyle(.secondary)
            }
            .navigationTitle("החרגת עסקה")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("החרג") { Task { await onSubmit(reason, note.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty) } }
                        .disabled(reason.isEmpty || (reason == "other" && note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty))
                }
            }
        }
    }
}

private struct RelatedFileViewer: View {
    @Environment(AppEnvironment.self) private var env
    let file: MobileDocumentRelatedFileDTO
    let documentId: String
    @State private var data: Data?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Group {
                if let data, file.mimeType == "application/pdf", let document = PDFDocument(data: data) {
                    SimplePDFView(document: document)
                } else if let data, let image = UIImage(data: data) {
                    ScrollView { Image(uiImage: image).resizable().scaledToFit() }
                } else if let error {
                    ContentUnavailableView("לא ניתן לפתוח את הקובץ", systemImage: "exclamationmark.triangle", description: Text(error))
                } else {
                    ProgressView().tint(.vegaGold)
                }
            }
            .navigationTitle(file.originalFileName)
            .navigationBarTitleDisplayMode(.inline)
            .task {
                do { data = try await env.apiClient.downloadData(.mobileDocumentRelatedFile(documentId: documentId, fileId: file.id)) }
                catch { self.error = error.localizedDescription }
            }
        }
    }
}

private struct SimplePDFView: UIViewRepresentable {
    let document: PDFDocument
    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.document = document
        return view
    }
    func updateUIView(_ uiView: PDFView, context: Context) { uiView.document = document }
}

@MainActor
private struct CameraPicker: UIViewControllerRepresentable {
    let onImage: (UIImage) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(onImage: onImage) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let onImage: (UIImage) -> Void
        init(onImage: @escaping (UIImage) -> Void) { self.onImage = onImage }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage { onImage(image) }
            picker.dismiss(animated: true)
        }
    }
}

/// Inline preview of the source document (image or first PDF page) inside the profile.
/// Tapping opens the full PDF/image viewer. Quietly hides itself when no source exists.
private struct DocumentSourcePreview: View {
    @Environment(AppEnvironment.self) private var env
    let documentId: String
    let title: String

    @State private var store = DocumentPDFStore()

    var body: some View {
        Group {
            switch store.state {
            case .idle, .loading:
                ProgressView()
                    .tint(.vegaGold)
                    .frame(maxWidth: .infinity, minHeight: 160)
                    .background(Color.vegaSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            case .failed:
                EmptyView()
            case .loaded(let document, _):
                preview { PDFFirstPagePreview(document: document) }
            case .loadedImage(let image, _):
                preview { Image(uiImage: image).resizable().scaledToFit() }
            }
        }
        .task(id: documentId) {
            await store.load(documentId: documentId, title: title, apiClient: env.apiClient)
        }
    }

    private func preview<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("מסמך מקור").font(.vegaCaption).foregroundStyle(.secondary)
            NavigationLink(value: AppDestination.documentPDF(id: documentId, title: title)) {
                content()
                    .frame(maxWidth: .infinity, maxHeight: 280)
                    .background(Color.vegaSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
            .buttonStyle(.plain)
        }
    }
}

private struct PDFFirstPagePreview: View {
    let document: PDFDocument
    @State private var image: UIImage?

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().scaledToFit()
            } else {
                ProgressView().tint(.vegaGold).frame(minHeight: 200)
            }
        }
        .task {
            guard let page = document.page(at: 0) else { return }
            let bounds = page.bounds(for: .mediaBox)
            guard bounds.width > 0, bounds.height > 0 else { return }
            let scale = 900 / max(bounds.width, bounds.height)
            let size = CGSize(width: bounds.width * scale, height: bounds.height * scale)
            image = page.thumbnail(of: size, for: .mediaBox)
        }
    }
}

private struct DocumentFieldsEditSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var supplierName: String
    @State private var supplierTaxId: String
    @State private var invoiceNumber: String
    @State private var allocationNumber: String
    @State private var documentDate: String
    @State private var subtotalAmount: String
    @State private var vatAmount: String
    @State private var totalAmount: String
    private let isInvoice: Bool
    let onSave: @MainActor (MobileDocumentFieldsUpdatePayload) async -> Void

    init(profile: MobileDocumentProfileDTO, onSave: @escaping @MainActor (MobileDocumentFieldsUpdatePayload) async -> Void) {
        _supplierName = State(initialValue: profile.supplierName ?? "")
        _supplierTaxId = State(initialValue: profile.supplierTaxId ?? "")
        _invoiceNumber = State(initialValue: profile.invoiceNumber ?? "")
        _allocationNumber = State(initialValue: profile.allocationNumber ?? "")
        _documentDate = State(initialValue: profile.documentDate ?? "")
        _subtotalAmount = State(initialValue: profile.subtotalAmount.map { String($0) } ?? "")
        _vatAmount = State(initialValue: profile.vatAmount.map { String($0) } ?? "")
        _totalAmount = State(initialValue: profile.totalAmount.map { String($0) } ?? "")
        self.isInvoice = profile.recordType == "invoice"
        self.onSave = onSave
    }

    /// Live, warn-only validation of the currently typed numbers.
    private var liveWarnings: [String] {
        let input = DocumentNumberValidation.Input(
            subtotal: Double(subtotalAmount),
            vat: Double(vatAmount),
            total: Double(totalAmount),
            withholding: nil,
            invoiceNumber: invoiceNumber,
            allocationNumber: allocationNumber,
            isInvoice: isInvoice
        )
        return DocumentNumberValidation.warnings(for: input).map(DocumentReviewReason.hebrew)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("פרטי ספק") {
                    TextField("שם ספק", text: $supplierName)
                    TextField("ח.פ / ע.מ", text: $supplierTaxId)
                }
                Section("מספרי מעקב") {
                    TextField("מספר מסמך / אסמכתא", text: $invoiceNumber)
                    TextField("מספר הקצאה", text: $allocationNumber)
                        .keyboardType(.numberPad)
                }
                Section("סכומים ותאריך") {
                    TextField("תאריך", text: $documentDate)
                    TextField("סכום לפני מע״מ", text: $subtotalAmount)
                        .keyboardType(.decimalPad)
                    TextField("מע״מ", text: $vatAmount)
                        .keyboardType(.decimalPad)
                    TextField("סה״כ", text: $totalAmount)
                        .keyboardType(.decimalPad)
                }
                if !liveWarnings.isEmpty {
                    Section {
                        ForEach(liveWarnings, id: \.self) { reason in
                            Label(reason, systemImage: "exclamationmark.triangle.fill")
                                .font(.vegaCaption)
                                .foregroundStyle(Color.warning)
                        }
                    } header: {
                        Text("דברים לבדיקה")
                    }
                }
            }
            .navigationTitle("עריכה")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("ביטול") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("שמור") {
                        Task {
                            await onSave(
                                MobileDocumentFieldsUpdatePayload(
                                    supplierName: supplierName.nilIfEmpty,
                                    supplierTaxId: supplierTaxId.nilIfEmpty,
                                    customerName: nil,
                                    customerTaxId: nil,
                                    invoiceNumber: invoiceNumber.nilIfEmpty,
                                    documentDate: documentDate.nilIfEmpty,
                                    subtotalAmount: Double(subtotalAmount),
                                    vatAmount: Double(vatAmount),
                                    totalAmount: Double(totalAmount),
                                    withholdingTax: nil,
                                    documentType: nil,
                                    transactionType: nil,
                                    category: nil,
                                    allocationNumber: allocationNumber.nilIfEmpty,
                                    currency: nil,
                                    originalAmount: nil,
                                    exchangeRate: nil,
                                    amountIls: nil
                                )
                            )
                            dismiss()
                        }
                    }
                }
            }
        }
    }
}

private extension String {
    var nilIfEmpty: String? {
        let t = trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
