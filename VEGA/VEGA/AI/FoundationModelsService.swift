import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Structured document field extraction using iOS 26 Apple Foundation Models.
/// Falls back gracefully when the model is unavailable.
actor FoundationModelsService {

    // MARK: - Availability

    var isAvailable: Bool {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            return SystemLanguageModel.default.isAvailable
        }
        #endif
        return false
    }

    // MARK: - Document Extraction

#if canImport(FoundationModels)
    @available(iOS 26.0, *)
    @Generable
    struct ExtractedDocument: Sendable {
        @Guide(description: "Supplier or business name in Hebrew or English")
        var supplierName: String?
        @Guide(description: "Total amount in ILS excluding VAT, as a decimal number")
        var amount: Double?
        @Guide(description: "VAT amount in ILS as a decimal number")
        var vatAmount: Double?
        @Guide(description: "Issue date in YYYY-MM-DD format")
        var issueDate: String?
        @Guide(description: "Category: office, meals, transport, professional, vehicle, software, other")
        var category: String?
        @Guide(description: "true if this is an income invoice, false if an expense receipt")
        var isIncome: Bool?
        @Guide(description: "Extraction confidence 0.0–1.0")
        var confidence: Double?
    }
#endif

    func extractFields(from ocrText: String) async throws -> ExtractionFields? {
        guard isAvailable else { return nil }

#if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let session = LanguageModelSession()
            let prompt = """
            Extract structured fields from the following Hebrew or English invoice or receipt text.
            Leave any field as null if not found in the text.

            Text:
            \(ocrText)
            """
            let response = try await session.respond(
                to: prompt,
                generating: ExtractedDocument.self
            )
            let doc = response.content
            return ExtractionFields(
                supplierName: doc.supplierName,
                amount: doc.amount,
                vatAmount: doc.vatAmount,
                issueDate: doc.issueDate,
                category: doc.category,
                isIncome: doc.isIncome,
                confidence: doc.confidence ?? 0.7
            )
        }
#endif
        return nil
    }

    // MARK: - Chat (plain text response)

    func chat(message: String, context: String?) async throws -> String {
        guard isAvailable else {
            throw FoundationModelsError.modelUnavailable
        }
#if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let session = LanguageModelSession()
            let prefix = context.map { "Context:\n\($0)\n\n" } ?? ""
            let response = try await session.respond(to: prefix + message)
            return response.content
        }
#endif
        throw FoundationModelsError.modelUnavailable
    }
}

// MARK: - Shared Types

struct ExtractionFields {
    var supplierName: String?
    var amount: Double?
    var vatAmount: Double?
    var issueDate: String?
    var category: String?
    var isIncome: Bool?
    var confidence: Double
}

enum FoundationModelsError: LocalizedError {
    case modelUnavailable

    var errorDescription: String? {
        String(localized: "ai.error.modelUnavailable")
    }
}
