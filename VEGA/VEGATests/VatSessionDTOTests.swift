import Testing
import Foundation
@testable import VEGA

@Suite("VatSessionDTO Decoding")
struct VatSessionDTOTests {

    private let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }()

    // MARK: - Full session response

    @Test("decodes full session response")
    func decodesFullSession() throws {
        let json = """
        {
            "period": "2026-01/2026-02",
            "period_start": "2026-01-01",
            "period_end": "2026-02-28",
            "income_total_ils": 50000.0,
            "expense_total_ils": 20000.0,
            "output_vat_ils": 7627.12,
            "input_vat_ils": 3050.85,
            "net_vat_payable_ils": 4576.27,
            "withholding_tax_ils": 1500.0,
            "transaction_count": 12,
            "review_count": 2,
            "last_calculated_at": "2026-02-28T18:00:00Z",
            "transactions": [],
            "warnings": []
        }
        """.data(using: .utf8)!

        let wrapped = #"{"success":true,"data":\#(String(data: json, encoding: .utf8)!)}"#
        struct Wrap: Decodable { let success: Bool; let data: VatSessionDTO }
        let result = try decoder.decode(Wrap.self, from: wrapped.data(using: .utf8)!)

        #expect(result.data.period == "2026-01/2026-02")
        #expect(result.data.incomeTotalIls == 50000.0)
        #expect(result.data.netVatPayableIls == 4576.27)
        #expect(result.data.reviewCount == 2)
        #expect(result.data.transactions?.isEmpty == true)
    }

    // MARK: - Missing optional fields

    @Test("decodes session with missing optional fields")
    func decodesMissingOptionals() throws {
        let json = #"{"period": "2026-03/2026-04"}"#.data(using: .utf8)!
        let session = try decoder.decode(VatSessionDTO.self, from: json)
        #expect(session.period == "2026-03/2026-04")
        #expect(session.incomeTotalIls == nil)
        #expect(session.transactions == nil)
        #expect(session.warnings == nil)
    }

    // MARK: - Credit note transaction

    @Test("decodes credit note transaction")
    func decodesCreditNoteTransaction() throws {
        let json = """
        {
            "id": "tx-001",
            "transaction_type": "outgoing",
            "document_type": "credit_note",
            "supplier_name": "Supplier Ltd",
            "issue_date": "2026-01-15",
            "total_amount_ils": -1170.0,
            "vat_amount_ils": -170.0,
            "needs_review": false
        }
        """.data(using: .utf8)!
        let tx = try decoder.decode(VatSessionTransactionDTO.self, from: json)
        #expect(tx.id == "tx-001")
        #expect(tx.documentType == "credit_note")
        #expect(tx.totalAmountIls == -1170.0)
        #expect(tx.needsReview == false)
    }

    // MARK: - Foreign currency transaction

    @Test("decodes foreign currency transaction")
    func decodesForeignCurrencyTransaction() throws {
        let json = """
        {
            "id": "tx-002",
            "transaction_type": "incoming",
            "document_type": "tax_invoice",
            "currency": "USD",
            "exchange_rate": 3.75,
            "original_amount": 1000.0,
            "total_amount_ils": 3750.0,
            "vat_amount_ils": 0.0
        }
        """.data(using: .utf8)!
        let tx = try decoder.decode(VatSessionTransactionDTO.self, from: json)
        #expect(tx.currency == "USD")
        #expect(tx.exchangeRate == 3.75)
        #expect(tx.originalAmount == 1000.0)
        #expect(tx.totalAmountIls == 3750.0)
    }

    // MARK: - Review warning

    @Test("decodes review warning with amount")
    func decodesReviewWarning() throws {
        let json = """
        {
            "id": "warn-001",
            "document_title": "חשבונית ספק בע״מ",
            "reason": "missing_tax_id",
            "amount_ils": 2340.0,
            "document_id": "doc-abc"
        }
        """.data(using: .utf8)!
        let warning = try decoder.decode(VatSessionWarningDTO.self, from: json)
        #expect(warning.id == "warn-001")
        #expect(warning.reason == "missing_tax_id")
        #expect(warning.amountIls == 2340.0)
        #expect(warning.documentId == "doc-abc")
    }

    // MARK: - Storage URL

    @Test("decodes transaction with storageUrl")
    func decodesTransactionWithStorageUrl() throws {
        let json = """
        {
            "id": "tx-003",
            "storage_url": "https://storage.googleapis.com/bucket/file.pdf",
            "storage_path": "users/uid/invoices/file.pdf",
            "allocation_number": "1234567890",
            "total_amount_ils": 5000.0
        }
        """.data(using: .utf8)!
        let tx = try decoder.decode(VatSessionTransactionDTO.self, from: json)
        #expect(tx.storageUrl == "https://storage.googleapis.com/bucket/file.pdf")
        #expect(tx.storagePath == "users/uid/invoices/file.pdf")
        #expect(tx.allocationNumber == "1234567890")
    }

    // MARK: - VAT exempt supplier

    @Test("decodes vat exempt supplier flag")
    func decodesVatExemptSupplier() throws {
        let json = """
        {
            "id": "tx-004",
            "vat_exempt_supplier": true,
            "total_amount_ils": 800.0,
            "vat_amount_ils": 0.0
        }
        """.data(using: .utf8)!
        let tx = try decoder.decode(VatSessionTransactionDTO.self, from: json)
        #expect(tx.vatExemptSupplier == true)
        #expect(tx.vatAmountIls == 0.0)
    }

    // MARK: - Unknown extra fields

    @Test("does not crash on unknown backend fields")
    func ignoresUnknownFields() throws {
        let json = """
        {
            "period": "2026-05/2026-06",
            "income_total_ils": 10000.0,
            "future_field_1": "unknown_value",
            "future_field_2": 42,
            "nested_unknown": {"key": "value"}
        }
        """.data(using: .utf8)!
        let session = try decoder.decode(VatSessionDTO.self, from: json)
        #expect(session.period == "2026-05/2026-06")
        #expect(session.incomeTotalIls == 10000.0)
    }

    // MARK: - Period helpers

    @Test("bimonthly period navigation forward")
    func periodNavigationForward() {
        let period = "2026-01/2026-02"
        let next = VATSessionStore.bimonthlyPeriod(from: period, offset: 1)
        #expect(next == "2026-03/2026-04")
    }

    @Test("bimonthly period navigation backward")
    func periodNavigationBackward() {
        let period = "2026-03/2026-04"
        let prev = VATSessionStore.bimonthlyPeriod(from: period, offset: -1)
        #expect(prev == "2026-01/2026-02")
    }

    @Test("bimonthly period wraps year forward")
    func periodNavigationYearWrapForward() {
        let period = "2025-11/2025-12"
        let next = VATSessionStore.bimonthlyPeriod(from: period, offset: 1)
        #expect(next == "2026-01/2026-02")
    }

    @Test("bimonthly period wraps year backward")
    func periodNavigationYearWrapBackward() {
        let period = "2026-01/2026-02"
        let prev = VATSessionStore.bimonthlyPeriod(from: period, offset: -1)
        #expect(prev == "2025-11/2025-12")
    }
}
