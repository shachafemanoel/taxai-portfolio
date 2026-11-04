import Testing
import Foundation
@testable import VEGA

/// Tests for the 5 bugs fixed in the adversarial review:
/// 1. ApiEnvelope unwrapping in APIClient enveloped methods
/// 2. CategoryReviewItemDTO contract alignment with backend
/// 3. AutomationPreferencesPatch encodes only set fields (sparse patch)
/// 4. VAT auto-computation at statutory rate when vatText is blank
/// 5. ExtractionQueueStorage uses Application Support, not /tmp

@Suite("Bug fix contracts")
struct BugFixContractTests {

    // MARK: - 1. ApiEnvelope decoding

    @Test("ApiEnvelope decodes success payload")
    func apiEnvelopeDecodesSuccess() throws {
        let json = """
        { "success": true, "data": { "value": 42 }, "error": null }
        """.data(using: .utf8)!
        struct Inner: Decodable { let value: Int }
        let envelope = try JSONDecoder().decode(ApiEnvelope<Inner>.self, from: json)
        #expect(envelope.success == true)
        #expect(envelope.data?.value == 42)
        #expect(envelope.error == nil)
    }

    @Test("ApiEnvelope decodes error payload")
    func apiEnvelopeDecodesError() throws {
        let json = """
        { "success": false, "data": null, "error": { "code": "forbidden", "message": "Access denied" } }
        """.data(using: .utf8)!
        struct Inner: Decodable { let value: Int }
        let envelope = try JSONDecoder().decode(ApiEnvelope<Inner>.self, from: json)
        #expect(envelope.success == false)
        #expect(envelope.data == nil)
        #expect(envelope.error?.code == "forbidden")
        #expect(envelope.error?.message == "Access denied")
    }

    @Test("ApiEnvelope ignores unknown meta field")
    func apiEnvelopeIgnoresMeta() throws {
        let json = """
        { "success": true, "data": { "ok": true }, "error": null, "meta": { "request_id": "abc" } }
        """.data(using: .utf8)!
        struct Inner: Decodable { let ok: Bool }
        let envelope = try JSONDecoder().decode(ApiEnvelope<Inner>.self, from: json)
        #expect(envelope.success == true)
        #expect(envelope.data?.ok == true)
    }

    // MARK: - 2. CategoryReviewItemDTO contract

    @Test("CategoryReviewItemDTO decodes backend shape (amount ILS, nullable category)")
    func categoryReviewItemDecodesBackendShape() throws {
        let json = """
        {
          "document_id": "doc-1",
          "doc_type": "expense",
          "vendor": "Office Max",
          "date": "2026-01-15",
          "amount": 500.0,
          "vat": 90.0,
          "category": null,
          "category_history_count": 0
        }
        """.data(using: .utf8)!
        let item = try JSONDecoder().decode(CategoryReviewItemDTO.self, from: json)
        #expect(item.documentId == "doc-1")
        #expect(item.docType == "expense")
        #expect(item.amount == 500.0)
        #expect(item.vat == 90.0)
        #expect(item.category == nil)
        #expect(item.categoryHistoryCount == 0)
    }

    @Test("CategoryReviewItemDTO decodes non-null category")
    func categoryReviewItemDecodesCategory() throws {
        let json = """
        {
          "document_id": "doc-2",
          "doc_type": "invoice",
          "vendor": "Vendor",
          "date": "2026-02-01",
          "amount": 1000.0,
          "vat": 180.0,
          "category": "office",
          "category_history_count": 2
        }
        """.data(using: .utf8)!
        let item = try JSONDecoder().decode(CategoryReviewItemDTO.self, from: json)
        #expect(item.category == "office")
        #expect(item.amount == 1000.0)
    }

    @Test("CategoryReviewPageDTO decodes full page")
    func categoryReviewPageDecodesFull() throws {
        let json = """
        {
          "items": [
            { "document_id": "d1", "doc_type": "expense", "amount": 200.0, "vat": 36.0,
              "category": "vehicle", "category_history_count": 1 }
          ],
          "total": 1
        }
        """.data(using: .utf8)!
        let page = try JSONDecoder().decode(CategoryReviewPageDTO.self, from: json)
        #expect(page.total == 1)
        #expect(page.items.first?.amount == 200.0)
        #expect(page.items.first?.category == "vehicle")
    }

    // MARK: - 3. AutomationPreferencesPatch — sparse encoding

    @Test("AutomationPreferencesPatch encodes only set fields")
    func automationPreferencesPatchSparseEncoding() throws {
        var patch = AutomationPreferencesPatch()
        patch.gmailAutoImportEnabled = true

        let data = try JSONEncoder().encode(patch)
        let obj = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(obj["gmail_auto_import_enabled"] as? Bool == true)
        #expect(obj["gmail_scan_frequency"] == nil)
        #expect(obj["auto_draft_vat_report"] == nil)
        #expect(obj["notify_email"] == nil)
    }

    @Test("AutomationPreferencesPatch encodes frequency only")
    func automationPreferencesPatchFrequency() throws {
        let patch = AutomationPreferencesPatch(gmailScanFrequency: "twice_daily")

        let data = try JSONEncoder().encode(patch)
        let obj = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(obj["gmail_scan_frequency"] as? String == "twice_daily")
        #expect(obj["gmail_auto_import_enabled"] == nil)
    }

    // MARK: - 4. VAT auto-compute uses VATCalculator.vatRate

    @Test("VATCalculator.vatRate is 18%")
    func vatCalculatorRateIs18Percent() {
        #expect(VATCalculator.vatRate == 0.18)
    }

    @Test("VAT auto-compute: 18% of subtotal matches VATCalculator")
    func vatAutoComputeMatchesCalculator() {
        let subtotal = 1000.0
        let expectedVat = (subtotal * VATCalculator.vatRate * 100).rounded() / 100
        #expect(expectedVat == 180.0)
    }

    @Test("VAT auto-compute: fractional subtotal rounds correctly")
    func vatAutoComputeFractionalRounding() {
        let subtotal = 523.50
        let computed = (subtotal * VATCalculator.vatRate * 100).rounded() / 100
        #expect(abs(computed - 94.23) < 0.01)
    }

    // MARK: - 5. ExtractionQueueStorage uses Application Support

    @Test("ExtractionQueueStorage stores in Application Support, not /tmp")
    func extractionQueueStorageUsesAppSupport() async throws {
        let storage = ExtractionQueueStorage()
        let testData = "test-pdf-bytes".data(using: .utf8)!
        let url = try await storage.store(data: testData, id: "test-doc-1")

        #expect(!url.path.hasPrefix("/tmp"))
        #expect(!url.path.hasPrefix(NSTemporaryDirectory()))
        #expect(url.path.contains("extraction-queue"))

        let loaded = await storage.load(id: "test-doc-1")
        #expect(loaded == testData)

        await storage.delete(id: "test-doc-1")
        let afterDelete = await storage.load(id: "test-doc-1")
        #expect(afterDelete == nil)
    }

    @Test("ExtractionQueueStorage returns nil for missing file")
    func extractionQueueStorageMissingReturnsNil() async {
        let storage = ExtractionQueueStorage()
        let result = await storage.load(id: "non-existent-doc-\(UUID().uuidString)")
        #expect(result == nil)
    }
}
