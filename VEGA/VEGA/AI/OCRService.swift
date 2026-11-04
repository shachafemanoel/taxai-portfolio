import Foundation
import UIKit
import Vision

struct OCRResult: Sendable {
    let lines: [String]
    let fullText: String

    init(lines: [String]) {
        self.lines = lines
        self.fullText = lines.joined(separator: "\n")
    }
}

/// Vision-based OCR service supporting Hebrew + English.
/// Uses the modern async Vision API on iOS 18+; falls back to the legacy handler on earlier versions.
actor OCRService {

    // MARK: - Multi-page

    /// Runs OCR on every image concurrently and returns ordered results (one per input page).
    func recognizePages(_ images: [UIImage]) async throws -> [OCRResult] {
        try await withThrowingTaskGroup(of: (Int, OCRResult).self) { group in
            for (index, image) in images.enumerated() {
                group.addTask { [self] in
                    let result = try await self.recognizeText(in: image)
                    return (index, result)
                }
            }
            var collected: [(Int, OCRResult)] = []
            for try await item in group { collected.append(item) }
            return collected.sorted { $0.0 < $1.0 }.map(\.1)
        }
    }

    /// Joins multi-page OCR output into a single string with page separators.
    static func joinPages(_ results: [OCRResult]) -> String {
        results.map(\.fullText).joined(separator: "\n\n---\n\n")
    }

    // MARK: - Single image

    func recognizeText(in image: UIImage) async throws -> OCRResult {
        guard let cgImage = image.cgImage else { throw OCRError.invalidImage }

        if #available(iOS 18, *) {
            return try await recognizeModern(cgImage)
        } else {
            return try await recognizeLegacy(cgImage)
        }
    }

    // MARK: - Modern API (iOS 18+)

    @available(iOS 18, *)
    private func recognizeModern(_ cgImage: CGImage) async throws -> OCRResult {
        var request = RecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = [
            Locale.Language(identifier: "he-IL"),
            Locale.Language(identifier: "en-US"),
        ]
        request.usesLanguageCorrection = true

        let observations = try await request.perform(on: cgImage)
        let lines = observations.compactMap { $0.topCandidates(1).first?.string }
        return OCRResult(lines: lines)
    }

    // MARK: - Legacy API (pre-iOS 18)

    private func recognizeLegacy(_ cgImage: CGImage) async throws -> OCRResult {
        try await Task.detached(priority: .userInitiated) {
            try await withCheckedThrowingContinuation { continuation in
                let request = VNRecognizeTextRequest { req, error in
                    if let error {
                        continuation.resume(throwing: error)
                        return
                    }
                    let observations = req.results as? [VNRecognizedTextObservation] ?? []
                    let lines = observations.compactMap { $0.topCandidates(1).first?.string }
                    continuation.resume(returning: OCRResult(lines: lines))
                }
                request.recognitionLevel = .accurate
                request.recognitionLanguages = ["he-IL", "en-US"]
                request.usesLanguageCorrection = true
                request.minimumTextHeight = 0.02

                do {
                    try VNImageRequestHandler(cgImage: cgImage).perform([request])
                } catch {
                    continuation.resume(throwing: error)
                }
            }
        }.value
    }
}

enum OCRError: LocalizedError {
    case invalidImage

    var errorDescription: String? {
        String(localized: "ocr.error.invalidImage")
    }
}
