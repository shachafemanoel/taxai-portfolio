import Foundation
import PDFKit
import Testing
import UIKit
@testable import VEGA

@Suite("PDFGenerator")
struct PDFGeneratorTests {

    private func makeImage(size: CGSize = CGSize(width: 612, height: 792), color: UIColor = .white) -> UIImage {
        let renderer = UIGraphicsImageRenderer(size: size)
        return renderer.image { ctx in
            color.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
        }
    }

    @Test("Empty input throws")
    func emptyThrows() {
        #expect(throws: PDFGenerator.Error.self) {
            _ = try PDFGenerator.combine([])
        }
    }

    @Test("Single image produces 1-page PDF")
    func singlePage() throws {
        let data = try PDFGenerator.combine([makeImage()])
        let doc = PDFDocument(data: data)
        #expect(doc != nil)
        #expect(doc?.pageCount == 1)
    }

    @Test("Five images produce 5-page PDF")
    func fivePages() throws {
        let images = (0..<5).map { _ in makeImage() }
        let data = try PDFGenerator.combine(images, title: "Test")
        let doc = PDFDocument(data: data)
        #expect(doc?.pageCount == 5)
    }
}
