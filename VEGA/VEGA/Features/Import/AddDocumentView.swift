import PhotosUI
import SwiftUI
import UniformTypeIdentifiers
import UIKit

struct AddDocumentView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(AppRouter.self) private var router

    @State private var store: ScannerStore?
    @State private var presentScanner = false
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var presentFileImporter = false
    @State private var importState: ImportState = .idle

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        header
                        actionGrid
                        importStatusCard
                    }
                    .padding(24)
                }

                if case .extracting(let ocrText, _) = store?.state {
                    processingOverlay(ocrText: ocrText)
                }
            }
            .navigationTitle("הוספת מסמך")
            .navigationBarTitleDisplayMode(.large)
            .task {
                if store == nil {
                    store = ScannerStore(env: env)
                }
            }
            .sheet(isPresented: Binding(
                get: { router.showGmailImport },
                set: { router.showGmailImport = $0 }
            )) {
                NavigationStack {
                    GmailImportView()
                }
            }
            .sheet(isPresented: $presentScanner) {
                DocumentScannerView(
                    onFinish: { images in
                        presentScanner = false
                        Task { await store?.processPages(images, taxSessionId: nil) }
                    },
                    onCancel: { presentScanner = false },
                    onError: { _ in presentScanner = false }
                )
                .ignoresSafeArea()
            }
            .fileImporter(
                isPresented: $presentFileImporter,
                allowedContentTypes: [.pdf, .image],
                allowsMultipleSelection: false
            ) { result in
                handleFileImport(result)
            }
            .onChange(of: selectedPhoto) { _, item in
                guard let item else { return }
                Task { await importPhoto(item) }
            }
            .navigationDestination(isPresented: Binding(
                get: { if case .result = store?.state { return true }; return false },
                set: { if !$0 { store?.reset() } }
            )) {
                if case .result(let result) = store?.state {
                    ScanResultView(result: result, capturedImage: store?.capturedImage)
                }
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("חשבונית, קבלה או PDF")
                .font(.vegaTitle)
                .foregroundStyle(Color.vegaInk)

            Text("בחרו מקור, והמסמך יעובד על המכשיר ויוצמד לתקופת המע״מ המתאימה.")
                .font(.vegaBody)
                .foregroundStyle(Color.vegaInkSub)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var actionGrid: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
            AddDocumentActionCard(
                title: "סריקה במצלמה",
                subtitle: "צילום מסמך חדש",
                systemImage: "camera.viewfinder",
                tint: Color.vegaGold
            ) {
                presentScanner = true
            }

            PhotosPicker(selection: $selectedPhoto, matching: .images) {
                AddDocumentActionContent(
                    title: "בחירת תמונה",
                    subtitle: "מתוך התמונות",
                    systemImage: "photo.on.rectangle",
                    tint: Color.income
                )
            }
            .buttonStyle(.plain)

            AddDocumentActionCard(
                title: "ייבוא PDF או קובץ",
                subtitle: "קובץ מהמכשיר",
                systemImage: "doc.badge.plus",
                tint: Color.warning
            ) {
                presentFileImporter = true
            }

            AddDocumentActionCard(
                title: "ייבוא מ-Gmail",
                subtitle: "חשבוניות מהמייל",
                systemImage: "envelope.fill",
                tint: Color.expense
            ) {
                router.showGmailImport = true
            }
        }
    }

    @ViewBuilder
    private var importStatusCard: some View {
        switch importState {
        case .idle:
            Text("אחרי הסריקה אפשר לעבור למסמכים כדי לבדוק ולאשר את התוצאה.")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 12))

        case .failed(let message):
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "xmark.circle.fill")
                    .foregroundStyle(Color.expense)
                VStack(alignment: .leading, spacing: 6) {
                    Text("הייבוא נכשל")
                        .font(.vegaHeadline)
                        .foregroundStyle(Color.vegaInk)
                    Text(message)
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaInkSub)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.vegaSurface)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
    }

    private func processingOverlay(ocrText: String) -> some View {
        Color.black.opacity(0.7).ignoresSafeArea()
            .overlay {
                VStack(spacing: 20) {
                    ProgressView()
                        .progressViewStyle(.circular)
                        .tint(Color.vegaGold)
                        .scaleEffect(1.5)
                    Text(ocrText.isEmpty ? "מעבד צילום" : "מכין תוצאה לבדיקה")
                        .font(.vegaBody)
                        .foregroundStyle(.white)
                    if !ocrText.isEmpty {
                        Text(String(ocrText.prefix(120)))
                            .font(.vegaCaption)
                            .foregroundStyle(.white.opacity(0.6))
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 32)
                            .lineLimit(4)
                    }
                }
            }
    }

    private func handleFileImport(_ result: Result<[URL], Error>) {
        switch result {
        case .success(let urls):
            guard let url = urls.first else { return }
            Task { await importFile(url) }
        case .failure(let error):
            importState = .failed(error.localizedDescription)
        }
    }

    private func importPhoto(_ item: PhotosPickerItem) async {
        do {
            guard let data = try await item.loadTransferable(type: Data.self),
                  let image = UIImage(data: data) else {
                importState = .failed("לא ניתן לקרוא את התמונה שנבחרה")
                return
            }
            selectedPhoto = nil
            await store?.processImage(image)
        } catch {
            importState = .failed(error.localizedDescription)
        }
    }

    private func importFile(_ url: URL) async {
        let didAccess = url.startAccessingSecurityScopedResource()
        defer {
            if didAccess {
                url.stopAccessingSecurityScopedResource()
            }
        }

        do {
            let data = try Data(contentsOf: url)
            let contentType = UTType(filenameExtension: url.pathExtension)
            if contentType == .pdf || url.pathExtension.lowercased() == "pdf" {
                let images = try InvoiceFieldExtractor.renderPDFPages(data)
                guard !images.isEmpty else {
                    importState = .failed("לא ניתן לקרוא את קובץ ה-PDF שנבחר")
                    return
                }
                await store?.processPages(images)
            } else {
                guard let image = UIImage(data: data) else {
                    importState = .failed("לא ניתן לקרוא את הקובץ שנבחר")
                    return
                }
                await store?.processImage(image)
            }
        } catch {
            importState = .failed(error.localizedDescription)
        }
    }
}

private enum ImportState {
    case idle
    case failed(String)
}

private struct AddDocumentActionCard: View {
    let title: String
    let subtitle: String
    let systemImage: String
    let tint: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            AddDocumentActionContent(
                title: title,
                subtitle: subtitle,
                systemImage: systemImage,
                tint: tint
            )
        }
        .buttonStyle(.plain)
    }
}

private struct AddDocumentActionContent: View {
    let title: String
    let subtitle: String
    let systemImage: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Image(systemName: systemImage)
                .font(.title2.weight(.semibold))
                .foregroundStyle(tint)
                .frame(width: 36, height: 36)
                .background(tint.opacity(0.12))
                .clipShape(RoundedRectangle(cornerRadius: 10))

            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.vegaHeadline)
                    .foregroundStyle(Color.vegaInk)
                Text(subtitle)
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 132, alignment: .topLeading)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}
