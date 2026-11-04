import Foundation
import UIKit

/// Combines an array of UIImages into a single PDF document.
/// Each image becomes one PDF page; each page sized to the source image to preserve aspect ratio.
enum PDFGenerator {
    enum Error: Swift.Error { case emptyPageList }

    /// Render `images` as a multi-page PDF.
    /// - Parameters:
    ///   - images: Ordered page images. Must contain at least one image.
    ///   - title: Optional metadata title embedded in the PDF.
    /// - Returns: PDF file contents as `Data`.
    static func combine(_ images: [UIImage], title: String? = nil) throws -> Data {
        guard !images.isEmpty else { throw Error.emptyPageList }

        let format = UIGraphicsPDFRendererFormat()
        format.documentInfo = [
            kCGPDFContextCreator as String: "VEGA iOS",
            kCGPDFContextTitle as String: title ?? "Scanned Document",
        ]

        // Use the first image's size as the canonical page size; renderer will start a new
        // page per beginPage(withBounds:pageInfo:) call below.
        let firstSize = images[0].size
        let renderer = UIGraphicsPDFRenderer(
            bounds: CGRect(origin: .zero, size: firstSize),
            format: format
        )

        return renderer.pdfData { context in
            for image in images {
                let bounds = CGRect(origin: .zero, size: image.size)
                context.beginPage(withBounds: bounds, pageInfo: [:])
                image.draw(in: bounds)
            }
        }
    }
}
