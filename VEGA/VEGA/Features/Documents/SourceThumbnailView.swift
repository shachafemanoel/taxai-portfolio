import PDFKit
import SwiftUI
import UIKit

/// Describes where a document's source preview can be loaded from.
enum SourceThumbnail: Equatable {
    case image(URL)   // signed remote URL or local file:// — rendered with AsyncImage
    case pdf(URL)     // signed remote URL or local file:// — first page rendered
    case none
}

/// In-memory cache of rendered PDF first-page thumbnails, keyed by URL string.
/// Avoids re-downloading/re-rendering while scrolling the transaction list.
@MainActor
final class PDFThumbnailCache {
    static let shared = PDFThumbnailCache()
    private let cache = NSCache<NSString, UIImage>()

    func image(for key: String) -> UIImage? { cache.object(forKey: key as NSString) }
    func set(_ image: UIImage, for key: String) { cache.setObject(image, forKey: key as NSString) }
}

/// Renders the first page of a PDF into a thumbnail off the main thread.
private func renderPDFThumbnail(url: URL, maxPixel: CGFloat) async -> UIImage? {
    await Task.detached(priority: .utility) {
        guard let doc = PDFDocument(url: url), let page = doc.page(at: 0) else { return nil }
        let bounds = page.bounds(for: .mediaBox)
        guard bounds.width > 0, bounds.height > 0 else { return nil }
        let scale = maxPixel / max(bounds.width, bounds.height)
        let size = CGSize(width: bounds.width * scale, height: bounds.height * scale)
        return page.thumbnail(of: size, for: .mediaBox)
    }.value
}

/// A small source-document preview (image or PDF first page) with an SF Symbol fallback.
/// Used as the leading element of a transaction row and (larger) in the document profile.
struct SourceThumbnailView: View {
    let source: SourceThumbnail
    let fallbackSystemImage: String
    let tint: Color
    var size: CGFloat = 36
    var cornerRadius: CGFloat = 8

    @State private var pdfImage: UIImage?

    var body: some View {
        ZStack {
            switch source {
            case .image(let url):
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFill()
                    } else if phase.error != nil {
                        fallback
                    } else {
                        ProgressView().tint(tint)
                    }
                }
            case .pdf(let url):
                if let pdfImage {
                    Image(uiImage: pdfImage).resizable().scaledToFill()
                } else {
                    ProgressView()
                        .tint(tint)
                        .task(id: url) { await loadPDF(url) }
                }
            case .none:
                fallback
            }
        }
        .frame(width: size, height: size)
        .background(tint.opacity(0.12))
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
    }

    private var fallback: some View {
        Image(systemName: fallbackSystemImage)
            .font(.body.weight(.semibold))
            .foregroundStyle(tint)
    }

    private func loadPDF(_ url: URL) async {
        let key = url.absoluteString
        if let cached = PDFThumbnailCache.shared.image(for: key) {
            pdfImage = cached
            return
        }
        if let rendered = await renderPDFThumbnail(url: url, maxPixel: max(size * 3, 240)) {
            PDFThumbnailCache.shared.set(rendered, for: key)
            pdfImage = rendered
        }
    }
}
