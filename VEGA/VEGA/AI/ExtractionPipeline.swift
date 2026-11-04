import Foundation
import os
import UIKit

/// Result of extracting a single document. With the on-device refactor this is always
/// produced locally (`source == .onDevice`); the server fields remain on the struct for
/// backwards compatibility with screens that still render them.
struct ExtractionResult {
    enum Source { case onDevice, server, manual }

    let source: Source
    let supplierName: String?
    let supplierTaxId: String?
    let customerName: String?
    let customerTaxId: String?
    let invoiceNumber: String?
    let amount: Double?
    let vatAmount: Double?
    let issueDate: Date?
    let category: String?
    let isIncome: Bool
    let confidence: Double
    let rawOCRText: String
    let rawLLMJSON: String?
    /// Non-nil only for legacy server-backed results; on-device results are saved locally.
    let documentId: String?
    let allocationNumber: String?
    let documentType: String?
    let reviewReasons: [String]
    let vatExemptSupplier: Bool
}

/// Orchestrates document extraction fully on-device:
/// 1. Vision OCR (Hebrew + English).
/// 2. Foundation Models (iOS 26+) / regex field extraction.
/// 3. Israeli tax engine for VAT normalization, categorization, and validation.
///
/// No network access — scanning works offline.
actor ExtractionPipeline {
    private let ocr: OCRService
    private let classifier: DocumentClassifier
    private let extractor: OnDeviceExtractor

    /// Primary init — accepts any `DocumentFieldExtractionProvider` (used in tests with mock injection).
    init(
        ocr: OCRService,
        extractionProvider: any DocumentFieldExtractionProvider,
        classifier: DocumentClassifier = DocumentClassifier()
    ) {
        self.ocr = ocr
        self.classifier = classifier
        self.extractor = OnDeviceExtractor(
            ocr: ocr,
            extractionProvider: extractionProvider,
            classifier: classifier
        )
    }

    /// Bridge init — wraps `FoundationModelsService` so `ScannerStore` needs no changes.
    init(
        ocr: OCRService,
        foundationModels: FoundationModelsService,
        classifier: DocumentClassifier = DocumentClassifier()
    ) {
        self.init(
            ocr: ocr,
            extractionProvider: AppleFoundationModelsExtractionProvider(foundationModels: foundationModels),
            classifier: classifier
        )
    }

    /// Fast on-device OCR + classification for an immediate UI preview.
    func quickPreview(image: UIImage) async -> (rawText: String, isIncome: Bool) {
        guard let ocrResult = try? await ocr.recognizeText(in: image) else {
            return ("", false)
        }
        let classification = await classifier.classify(ocrText: ocrResult.fullText)
        return (ocrResult.fullText, classification.isIncome)
    }

    /// Multi-page on-device OCR preview.
    func quickPreviewPages(images: [UIImage]) async throws -> (text: String, isIncome: Bool) {
        let results = try await ocr.recognizePages(images)
        let joined = OCRService.joinPages(results)
        let classification = await classifier.classify(ocrText: joined)
        return (joined, classification.isIncome)
    }

    /// Full on-device extraction for a single captured image.
    func process(image: UIImage, isIncomeHint: Bool?) async -> ExtractionResult {
        await extractor.extract(images: [image], isIncomeHint: isIncomeHint)
    }

    /// Full on-device extraction for a multi-page capture.
    func process(images: [UIImage], isIncomeHint: Bool?) async -> ExtractionResult {
        await extractor.extract(images: images, isIncomeHint: isIncomeHint)
    }
}

enum ExtractionError: LocalizedError {
    case imageEncodingFailed
    case ocrFailed

    var errorDescription: String? {
        switch self {
        case .imageEncodingFailed: "Failed to encode image"
        case .ocrFailed: "On-device text recognition failed"
        }
    }
}
