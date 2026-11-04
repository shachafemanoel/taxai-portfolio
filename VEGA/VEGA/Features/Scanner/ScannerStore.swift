import Foundation
import UIKit

@Observable
@MainActor
final class ScannerStore {
    enum State {
        case idle
        /// On-device OCR + extraction in progress. Shows raw text as immediate feedback.
        case extracting(ocrText: String, isIncome: Bool)
        /// Extraction finished. Ready for user review.
        case result(ExtractionResult)
        case error(Error)
    }

    var state: State = .idle
    var capturedImage: UIImage?

    private let pipeline: ExtractionPipeline

    init(env: AppEnvironment) {
        self.pipeline = ExtractionPipeline(
            ocr: env.ocrService,
            foundationModels: env.foundationModels,
            classifier: DocumentClassifier()
        )
    }

    func processImage(_ image: UIImage, taxSessionId: String? = nil) async {
        capturedImage = image
        state = .extracting(ocrText: "", isIncome: false)

        // Step 1 — fast on-device OCR for immediate preview.
        let (rawText, isIncome) = await pipeline.quickPreview(image: image)
        state = .extracting(ocrText: rawText, isIncome: isIncome)

        // Step 2 — full on-device extraction (no network).
        let result = await pipeline.process(image: image, isIncomeHint: isIncome)
        state = .result(result)
    }

    /// Multi-page entry point: OCRs and extracts all pages fully on-device.
    func processPages(_ images: [UIImage], taxSessionId: String? = nil) async {
        guard !images.isEmpty else { return }
        capturedImage = images.first
        state = .extracting(ocrText: "", isIncome: false)

        // Step 1 — on-device OCR over all pages for preview text + classification.
        let preview = (try? await pipeline.quickPreviewPages(images: images)) ?? (text: "", isIncome: false)
        state = .extracting(ocrText: preview.text, isIncome: preview.isIncome)

        // Step 2 — full on-device extraction.
        let result = await pipeline.process(images: images, isIncomeHint: preview.isIncome)
        state = .result(result)
    }

    func reset() {
        state = .idle
        capturedImage = nil
    }
}
