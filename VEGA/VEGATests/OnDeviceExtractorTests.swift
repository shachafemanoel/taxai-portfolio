import Foundation
import Testing
@testable import VEGA

@Suite("OnDeviceExtractor — provider injection")
struct OnDeviceExtractorTests {

    @Test("Injected provider is called on extract")
    func injectedProviderCalled() async {
        let provider = MockDocumentFieldExtractionProvider()
        let extractor = OnDeviceExtractor(ocr: OCRService(), extractionProvider: provider)
        _ = await extractor.extract(rawText: "חשבונית מס", isIncomeHint: nil)
        #expect(provider.callCount == 1)
    }

    @Test("rawLLMJSON is propagated from provider rawJSON")
    func rawLLMJSONPropagated() async {
        let stub = DocumentExtractionSuggestion(
            totalAmountMinor: 118_000,
            confidence: 0.9,
            rawJSON: "{\"test\":true}"
        )
        let provider = MockDocumentFieldExtractionProvider(result: stub)
        let extractor = OnDeviceExtractor(ocr: OCRService(), extractionProvider: provider)
        let result = await extractor.extract(rawText: "חשבונית", isIncomeHint: nil)
        #expect(result.rawLLMJSON == "{\"test\":true}")
    }

    @Test("supplierName from provider is used in result")
    func supplierNameFromProvider() async {
        let stub = DocumentExtractionSuggestion(
            supplierName: "ACME Corp",
            totalAmountMinor: 118_000,
            confidence: 0.9
        )
        let provider = MockDocumentFieldExtractionProvider(result: stub)
        let extractor = OnDeviceExtractor(ocr: OCRService(), extractionProvider: provider)
        let result = await extractor.extract(rawText: "חשבונית", isIncomeHint: nil)
        #expect(result.supplierName == "ACME Corp")
    }

    @Test("LLM income hint overrides classifier when caller passes nil")
    func llmIncomeHintOverridesClassifier() async {
        let stub = DocumentExtractionSuggestion(
            totalAmountMinor: 118_000,
            confidence: 0.9,
            isIncomeHint: true
        )
        let provider = MockDocumentFieldExtractionProvider(result: stub)
        let extractor = OnDeviceExtractor(ocr: OCRService(), extractionProvider: provider)
        let result = await extractor.extract(rawText: "קבלה", isIncomeHint: nil)
        #expect(result.isIncome == true)
    }

    @Test("Caller hint overrides LLM hint")
    func callerHintOverridesLLMHint() async {
        // Provider says expense (isIncomeHint = false), caller says income.
        let stub = DocumentExtractionSuggestion(
            totalAmountMinor: 118_000,
            confidence: 0.9,
            isIncomeHint: false
        )
        let provider = MockDocumentFieldExtractionProvider(result: stub)
        let extractor = OnDeviceExtractor(ocr: OCRService(), extractionProvider: provider)
        let result = await extractor.extract(rawText: "קבלה", isIncomeHint: true)
        #expect(result.isIncome == true)
    }

    @Test("Provider throwing does not crash — returns safe on-device result")
    func providerThrowingDoesNotCrash() async {
        let provider = MockDocumentFieldExtractionProvider()
        provider.shouldThrow = true
        let extractor = OnDeviceExtractor(ocr: OCRService(), extractionProvider: provider)
        let result = await extractor.extract(rawText: "חשבונית", isIncomeHint: nil)
        #expect(result.source == .onDevice)
    }
}
