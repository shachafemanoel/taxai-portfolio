import PDFKit
import SwiftUI

struct DocumentPDFScreen: View {
    let documentId: String
    let title: String

    @Environment(AppEnvironment.self) private var env

    @State private var store = DocumentPDFStore()
    @State private var currentPageIndex = 0
    @State private var pageCount = 0
    @State private var searchText = ""
    @State private var searchResultCount = 0
    @State private var searchResultIndex = 0
    @State private var viewerCommand: PDFViewerCommand?

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()

            switch store.state {
            case .idle, .loading:
                ProgressView()
                    .tint(Color.vegaGold)
            case .failed(let message):
                ContentUnavailableView(message, systemImage: "doc.questionmark")
                    .foregroundStyle(.secondary)
            case .loaded(let document, let fileURL):
                VStack(spacing: 0) {
                    controls(fileURL: fileURL)
                    PDFDocumentCanvas(
                        document: document,
                        currentPageIndex: $currentPageIndex,
                        pageCount: $pageCount,
                        searchResultCount: $searchResultCount,
                        searchResultIndex: $searchResultIndex,
                        command: $viewerCommand
                    )
                }
            case .loadedImage(let image, let fileURL):
                VStack(spacing: 0) {
                    HStack {
                        Spacer()
                        ShareLink(item: fileURL) {
                            Image(systemName: "square.and.arrow.up")
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding(12)
                    ZoomableImageView(image: image)
                }
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: documentId) {
            await store.load(documentId: documentId, title: title, apiClient: env.apiClient)
        }
    }

    private func controls(fileURL: URL) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 12) {
                Button { send(.firstPage) } label: {
                    Image(systemName: "backward.end.fill")
                }
                .disabled(pageCount <= 1)

                Button { send(.previousPage) } label: {
                    Image(systemName: "chevron.up")
                }
                .disabled(currentPageIndex <= 0)

                Text("\(min(currentPageIndex + 1, max(pageCount, 1)))/\(max(pageCount, 1))")
                    .font(.vegaCaption)
                    .monospacedDigit()
                    .frame(minWidth: 58)

                Button { send(.nextPage) } label: {
                    Image(systemName: "chevron.down")
                }
                .disabled(currentPageIndex + 1 >= pageCount)

                Button { send(.lastPage) } label: {
                    Image(systemName: "forward.end.fill")
                }
                .disabled(pageCount <= 1)

                Spacer()

                Button { send(.zoomOut) } label: {
                    Image(systemName: "minus.magnifyingglass")
                }
                Button { send(.zoomIn) } label: {
                    Image(systemName: "plus.magnifyingglass")
                }
                ShareLink(item: fileURL) {
                    Image(systemName: "square.and.arrow.up")
                }
            }
            .buttonStyle(.bordered)

            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.secondary)
                TextField("חיפוש במסמך", text: $searchText)
                    .textInputAutocapitalization(.never)
                    .submitLabel(.search)
                    .onSubmit { send(.searchNext(searchText)) }

                if searchResultCount > 0 {
                    Text("\(searchResultIndex + 1)/\(searchResultCount)")
                        .font(.vegaCaption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                }

                Button { send(.searchPrevious(searchText)) } label: {
                    Image(systemName: "chevron.up.circle")
                }
                .disabled(searchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                Button { send(.searchNext(searchText)) } label: {
                    Image(systemName: "chevron.down.circle")
                }
                .disabled(searchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                Button { searchText = ""; send(.clearSearch) } label: {
                    Image(systemName: "xmark.circle.fill")
                }
                .disabled(searchText.isEmpty && searchResultCount == 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(Color.vegaSurface)
            .clipShape(RoundedRectangle(cornerRadius: 8))
        }
        .padding(12)
        .background(Color.vegaDark)
    }

    private func send(_ kind: PDFViewerCommand.Kind) {
        viewerCommand = PDFViewerCommand(kind: kind)
    }
}

/// Pinch-to-zoom image viewer for scanned (non-PDF) source documents.
struct ZoomableImageView: View {
    let image: UIImage

    @State private var scale: CGFloat = 1
    @State private var lastScale: CGFloat = 1

    var body: some View {
        ScrollView([.horizontal, .vertical]) {
            Image(uiImage: image)
                .resizable()
                .scaledToFit()
                .scaleEffect(scale)
                .gesture(
                    MagnifyGesture()
                        .onChanged { value in
                            scale = min(max(lastScale * value.magnification, 1), 5)
                        }
                        .onEnded { _ in lastScale = scale }
                )
                .onTapGesture(count: 2) {
                    scale = scale > 1 ? 1 : 2.5
                    lastScale = scale
                }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct PDFViewerCommand: Equatable {
    enum Kind: Equatable {
        case firstPage
        case previousPage
        case nextPage
        case lastPage
        case zoomIn
        case zoomOut
        case searchNext(String)
        case searchPrevious(String)
        case clearSearch
    }

    let id = UUID()
    let kind: Kind

    static func == (lhs: PDFViewerCommand, rhs: PDFViewerCommand) -> Bool {
        lhs.id == rhs.id
    }
}

struct PDFDocumentCanvas: UIViewRepresentable {
    let document: PDFDocument
    @Binding var currentPageIndex: Int
    @Binding var pageCount: Int
    @Binding var searchResultCount: Int
    @Binding var searchResultIndex: Int
    @Binding var command: PDFViewerCommand?

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> UIView {
        let container = UIView()
        container.backgroundColor = .clear
        container.semanticContentAttribute = .forceLeftToRight

        let pdfView = PDFView()
        pdfView.translatesAutoresizingMaskIntoConstraints = false
        pdfView.autoScales = true
        pdfView.displayMode = .singlePageContinuous
        pdfView.displayDirection = .vertical
        pdfView.displaysPageBreaks = true
        pdfView.pageShadowsEnabled = true
        pdfView.interpolationQuality = .high
        pdfView.isFindInteractionEnabled = true
        pdfView.document = document

        let thumbnails = PDFThumbnailView()
        thumbnails.translatesAutoresizingMaskIntoConstraints = false
        thumbnails.pdfView = pdfView
        thumbnails.thumbnailSize = CGSize(width: 44, height: 60)
        thumbnails.layoutMode = .vertical

        container.addSubview(thumbnails)
        container.addSubview(pdfView)

        NSLayoutConstraint.activate([
            thumbnails.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            thumbnails.topAnchor.constraint(equalTo: container.topAnchor),
            thumbnails.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            thumbnails.widthAnchor.constraint(equalToConstant: 56),

            pdfView.leadingAnchor.constraint(equalTo: thumbnails.trailingAnchor),
            pdfView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            pdfView.topAnchor.constraint(equalTo: container.topAnchor),
            pdfView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])

        context.coordinator.attach(pdfView)
        context.coordinator.updatePageState()
        return container
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        context.coordinator.parent = self
        guard let pdfView = context.coordinator.pdfView else { return }

        if pdfView.document !== document {
            pdfView.document = document
            pdfView.autoScales = true
            context.coordinator.clearSearch()
            context.coordinator.updatePageState()
        }

        if let command, command.id != context.coordinator.lastCommandId {
            context.coordinator.lastCommandId = command.id
            context.coordinator.perform(command.kind)
        }
    }

    @MainActor
    final class Coordinator: NSObject {
        var parent: PDFDocumentCanvas
        weak var pdfView: PDFView?
        var lastCommandId: UUID?
        private var matches: [PDFSelection] = []
        private var currentMatchIndex = 0

        init(_ parent: PDFDocumentCanvas) {
            self.parent = parent
        }

        deinit {
            if let pdfView {
                NotificationCenter.default.removeObserver(self, name: .PDFViewPageChanged, object: pdfView)
            }
        }

        func attach(_ pdfView: PDFView) {
            self.pdfView = pdfView
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(pageChanged),
                name: .PDFViewPageChanged,
                object: pdfView
            )
        }

        @objc private func pageChanged() {
            updatePageState()
        }

        func updatePageState() {
            guard let pdfView, let document = pdfView.document else {
                DispatchQueue.main.async {
                    self.parent.currentPageIndex = 0
                    self.parent.pageCount = 0
                }
                return
            }

            let index = pdfView.currentPage.map { document.index(for: $0) } ?? 0
            DispatchQueue.main.async {
                self.parent.currentPageIndex = max(index, 0)
                self.parent.pageCount = document.pageCount
            }
        }

        func perform(_ kind: PDFViewerCommand.Kind) {
            guard let pdfView else { return }
            switch kind {
            case .firstPage:
                pdfView.goToFirstPage(nil)
            case .previousPage:
                pdfView.goToPreviousPage(nil)
            case .nextPage:
                pdfView.goToNextPage(nil)
            case .lastPage:
                pdfView.goToLastPage(nil)
            case .zoomIn:
                pdfView.scaleFactor = min(pdfView.scaleFactor * 1.2, pdfView.maxScaleFactor)
            case .zoomOut:
                pdfView.scaleFactor = max(pdfView.scaleFactor / 1.2, pdfView.minScaleFactor)
            case .searchNext(let query):
                search(query: query, direction: 1)
            case .searchPrevious(let query):
                search(query: query, direction: -1)
            case .clearSearch:
                clearSearch()
            }
            updatePageState()
        }

        func clearSearch() {
            matches = []
            currentMatchIndex = 0
            pdfView?.highlightedSelections = nil
            parent.searchResultCount = 0
            parent.searchResultIndex = 0
        }

        private func search(query: String, direction: Int) {
            guard let pdfView, let document = pdfView.document else { return }
            let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else {
                clearSearch()
                return
            }

            let freshMatches = document.findString(trimmed, withOptions: [.caseInsensitive])
            for selection in freshMatches {
                selection.color = UIColor.systemYellow.withAlphaComponent(0.45)
            }
            matches = freshMatches
            pdfView.highlightedSelections = freshMatches

            guard !matches.isEmpty else {
                currentMatchIndex = 0
                parent.searchResultCount = 0
                parent.searchResultIndex = 0
                return
            }

            currentMatchIndex = (currentMatchIndex + direction + matches.count) % matches.count
            let selection = matches[currentMatchIndex]
            pdfView.setCurrentSelection(selection, animate: true)
            pdfView.go(to: selection)

            parent.searchResultCount = matches.count
            parent.searchResultIndex = currentMatchIndex
        }
    }
}
