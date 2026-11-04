import Foundation
import os
import UIKit

/// Fully on-device document extraction. Combines Vision OCR, a `DocumentFieldExtractionProvider`
/// (Apple Foundation Models on iOS 26+, or regex-only fallback on older OS), then applies the
/// Israeli tax engine for VAT normalization, categorization, and validation. No network calls.
///
/// Implements the `israeli-receipt-scanner` and `il-invoice-organizer` skills on device.
actor OnDeviceExtractor {
    private let ocr: OCRService
    private let extractionProvider: any DocumentFieldExtractionProvider
    private let classifier: DocumentClassifier

    init(
        ocr: OCRService,
        extractionProvider: any DocumentFieldExtractionProvider,
        classifier: DocumentClassifier = DocumentClassifier()
    ) {
        self.ocr = ocr
        self.extractionProvider = extractionProvider
        self.classifier = classifier
    }

    /// Runs OCR over the captured pages, then extracts and validates fields locally.
    func extract(images: [UIImage], isIncomeHint: Bool?) async -> ExtractionResult {
        let ocrResults = (try? await ocr.recognizePages(images)) ?? []
        let rawText = OCRService.joinPages(ocrResults)
        return await extract(rawText: rawText, isIncomeHint: isIncomeHint)
    }

    /// Extracts and validates fields from already-OCR'd text (e.g. a PDF attachment).
    func extract(rawText: String, isIncomeHint: Bool?) async -> ExtractionResult {
        // 1-2. Single provider call (regex baseline + optional Apple AI, merged inside provider).
        let fileContext = DocumentFileContext(isIncomeHint: isIncomeHint, sourceType: nil)
        let suggestion = (try? await extractionProvider.extractFields(from: rawText, fileContext: fileContext))
            ?? DocumentExtractionSuggestion(confidence: 0)

        let supplierName = suggestion.supplierName
        let subtotal: Double? = suggestion.subtotalAmountMinor.map { Double($0) / 100 }
        let vat: Double?     = suggestion.vatAmountMinor.map { Double($0) / 100 }
        let total: Double?   = suggestion.totalAmountMinor.map { Double($0) / 100 }
        let categoryKey      = suggestion.category
        let modelConfidence: Double? = suggestion.confidence > 0 ? suggestion.confidence : nil

        // 3. Classify income/expense: caller hint > LLM hint > classifier.
        let resolvedIsIncome: Bool
        if let hint = isIncomeHint {
            resolvedIsIncome = hint
        } else if let llmHint = suggestion.isIncomeHint {
            resolvedIsIncome = llmHint
        } else {
            resolvedIsIncome = await classifier.classify(ocrText: rawText).isIncome
        }

        // 4. Normalize VAT via the 1/6 rule using the period-correct rate.
        let issueDate = suggestion.issueDate
        let issueDateString: String? = issueDate.map {
            let f = ISO8601DateFormatter()
            f.formatOptions = [.withFullDate]
            return f.string(from: $0)
        }
        let rate = IsraeliVATEngine.rate(forDateString: issueDateString)
        let normalized = IsraeliVATEngine.normalize(
            subtotal: subtotal,
            vat: vat,
            total: total,
            rate: rate
        )

        // 5. Categorize: explicit category → merchant heuristic → other.
        let category: TaxAuthorityCategory
        if let categoryKey, !categoryKey.isEmpty {
            category = TaxAuthorityCategory.resolve(categoryKey)
        } else {
            category = TaxAuthorityCategory.fromMerchant(supplierName) ?? .other
        }

        // 6. Osek patur detection (no input-VAT deduction allowed).
        let isOsekPatur = rawText.contains("עוסק פטור") || rawText.localizedCaseInsensitiveContains("osek patur")

        // 7. Allocation number (מספר הקצאה).
        let allocationNumber = Self.extractAllocationNumber(from: rawText)

        // 8. Validate against Israeli tax rules.
        let validation = ReceiptValidator.validate(
            subtotal: normalized.subtotal,
            vat: normalized.vat,
            total: normalized.total,
            taxId: suggestion.supplierTaxId,
            date: issueDate,
            currency: suggestion.currency ?? "ILS",
            isOsekPatur: isOsekPatur,
            rate: rate
        )

        let baseConfidence = modelConfidence ?? 0
        let confidence = min(baseConfidence, validation.confidence)

        Logger.scanner.info(
            "On-device extraction complete confidence=\(confidence, privacy: .public) reasons=\(validation.reviewReasons.count, privacy: .public)"
        )

        return ExtractionResult(
            source: .onDevice,
            supplierName: supplierName,
            supplierTaxId: suggestion.supplierTaxId,
            customerName: suggestion.customerName,
            customerTaxId: suggestion.customerTaxId,
            invoiceNumber: suggestion.invoiceNumber,
            amount: normalized.subtotal,
            vatAmount: normalized.vat,
            issueDate: issueDate,
            category: category.rawValue,
            isIncome: resolvedIsIncome,
            confidence: confidence,
            rawOCRText: rawText,
            rawLLMJSON: suggestion.rawJSON,
            documentId: nil,
            allocationNumber: allocationNumber,
            documentType: suggestion.documentType,
            reviewReasons: validation.reviewReasons,
            vatExemptSupplier: isOsekPatur
        )
    }

    // MARK: - Helpers

    private static func extractAllocationNumber(from text: String) -> String? {
        let pattern = #"(?:מספר\s+הקצאה|מס'?\s+הקצאה|allocation\s*(?:number|no\.?)?)[:\s]*(\d{6,})"#
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              match.numberOfRanges > 1,
              let range = Range(match.range(at: 1), in: text) else { return nil }
        return String(text[range])
    }
}
