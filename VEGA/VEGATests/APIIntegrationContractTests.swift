import Foundation
import Testing
@testable import VEGA

@Suite("API integration contract")
struct APIIntegrationContractTests {
    @Test("Gmail import endpoint targets v1 App Hosting route")
    func mobileGmailImportEndpoint() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!
        let url = APIEndpoint.mobileGmailImport.url(base: base)

        #expect(url.absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/gmail/import")
    }

    @Test("Document workspace endpoints target v1 App Hosting routes")
    func mobileDocumentWorkspaceEndpoints() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!

        #expect(APIEndpoint.mobileDocumentsWorkspace.url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/documents/workspace")
        #expect(APIEndpoint.mobileDocumentAction(documentId: "scanJob:abc").url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/documents/scanJob:abc/action")
        #expect(APIEndpoint.mobileDocumentProfile(documentId: "invoice:1").url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/documents/invoice:1/profile")
        #expect(APIEndpoint.mobileDocumentFields(documentId: "invoice:1").url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/documents/invoice:1/fields")
    }

    @Test("Freelancer ops endpoints target v1 App Hosting routes")
    func freelancerOpsEndpoints() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!

        #expect(APIEndpoint.freelancerOpsSummary.url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/freelancer-ops/summary")
        #expect(APIEndpoint.freelancerOpsProfile.url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/freelancer-ops/profile")
        #expect(APIEndpoint.freelancerOpsAccountantPackage(period: "2026-05").url(base: base).absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/freelancer-ops/accountant-package?period=2026-05")
    }

    @Test("Accountant package preview targets v1 and preserves snake_case contract")
    func accountantPackageContract() throws {
        let base = URL(string: "https://example.test")!
        let url = APIEndpoint.accountantPackagePreview(
            period: "2026-05/2026-06",
            taxSessionId: "session-1"
        ).url(base: base)
        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        #expect(url.path == "/api/v1/exports/accountant-package/preview")
        #expect(components?.queryItems?.contains(URLQueryItem(name: "tax_session_id", value: "session-1")) == true)

        let request = CreateExportRequest(
            period: "2026-05/2026-06",
            taxSessionId: "session-1",
            mode: "final",
            destinations: ["google_drive", "zip"]
        )
        let encoded = try JSONSerialization.jsonObject(with: JSONEncoder().encode(request)) as? [String: Any]
        #expect(encoded?["tax_session_id"] as? String == "session-1")
        #expect(encoded?["mode"] as? String == "final")

        let json = """
        {
          "period": "2026-05/2026-06",
          "tax_session_id": "session-1",
          "folder_name": "דיווח מס מאי-יוני 2026",
          "ready_for_final": false,
          "blockers": [{"code":"source_missing","message":"חסר מקור","document_id":"invoice:1"}],
          "warnings": [],
          "counts": {"income":1,"expenses":1,"supporting":1,"needs_review":1,"duplicates":0,"outside_period":1,"missing_documents":0},
          "totals": {"income_net":100,"income_vat":18,"income_gross":118,"expense_net":50,"expense_vat":9,"expense_gross":59,"withholding_tax":5,"net_vat":9}
        }
        """.data(using: .utf8)!
        let preview = try JSONDecoder().decode(AccountantPackagePreviewDTO.self, from: json)
        #expect(preview.counts.supporting == 1)
        #expect(preview.blockers.first?.documentId == "invoice:1")
        #expect(preview.totals.netVat == 9)
    }

    @Test("Sync endpoints target v1 App Hosting routes")
    func syncEndpointsTargetV1() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!
        let pull = APIEndpoint.mobileSyncPullV2(entity: "invoices", since: "2026-01-01T00:00:00Z", cursor: "abc", limit: 50, force: true).url(base: base)
        let push = APIEndpoint.mobileSyncPush.url(base: base)

        #expect(pull.path == "/api/v1/sync/pull")
        #expect(URLComponents(url: pull, resolvingAgainstBaseURL: false)?.queryItems?.contains(URLQueryItem(name: "entity", value: "invoices")) == true)
        #expect(push.absoluteString == "https://shachaf--taxai-1d1b4.us-east4.hosted.app/api/v1/sync/push")
    }

    @Test("VEGA endpoints no longer construct legacy mobile routes")
    func endpointsDoNotConstructLegacyMobileRoutes() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!
        let endpoints: [APIEndpoint] = [
            .mobileGmailImport,
            .mobileDocumentsWorkspace,
            .mobileDocumentsPending,
            .mobileDocumentProcess,
            .mobileDocumentStatus(documentId: "job-1"),
            .mobileDocumentApprove(documentId: "job-1"),
            .mobileDocumentAction(documentId: "invoice:1"),
            .mobileDocumentFile(documentId: "invoice:1"),
            .mobileDocumentProfile(documentId: "invoice:1"),
            .mobileDocumentFields(documentId: "invoice:1"),
            .mobileSyncPullV2(entity: "invoices", since: nil, cursor: nil, limit: 50, force: false),
            .mobileSyncPush,
            .mobileVatSession(period: "2026-05/2026-06"),
            .mobileVatSessionRecalculate(period: "2026-05/2026-06")
        ]

        for endpoint in endpoints {
            #expect(!endpoint.url(base: base).path.contains("/api/mobile"))
        }
    }

    @Test("Mobile Gmail import request encodes snake_case body")
    func mobileGmailImportRequestEncoding() throws {
        let start = Date(timeIntervalSince1970: 1_767_225_600) // 2026-01-01T00:00:00Z
        let end = Date(timeIntervalSince1970: 1_779_321_600) // 2026-05-21T00:00:00Z
        let request = MobileGmailImportRequest(
            startDate: start,
            endDate: end,
            selectedMessageIds: ["msg-1", "msg-2"]
        )

        let data = try JSONEncoder().encode(request)
        let object = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(object["start_date"] as? String == "2026-01-01")
        #expect(object["end_date"] as? String == "2026-05-21")
        #expect(object["selected_message_ids"] as? [String] == ["msg-1", "msg-2"])
        #expect(object["startDate"] == nil)
    }

    @Test("Mobile Gmail import response decodes App Hosting snake_case payload")
    func mobileGmailImportResponseDecoding() throws {
        let json = """
        {
          "status": "ok",
          "tax_session_id": "session-1",
          "scan_job_ids": ["job-1"],
          "summary": {
            "scanned": 4,
            "queued": 1,
            "processed_messages": 1,
            "failed": 0,
            "already_imported": 2
          },
          "warnings": [],
          "retryable": true
        }
        """.data(using: .utf8)!

        let response = try JSONDecoder().decode(MobileGmailImportResponse.self, from: json)

        #expect(response.taxSessionId == "session-1")
        #expect(response.scanJobIds == ["job-1"])
        #expect(response.summary.processedMessages == 1)
        #expect(response.summary.alreadyImported == 2)
        #expect(response.retryable == true)
    }

    @Test("Freelancer ops summary decodes mobile snake_case payload")
    func freelancerOpsSummaryDecoding() throws {
        let json = """
        {
          "generated_at": "2026-05-23T00:00:00Z",
          "profile": {
            "business_type": "osek_patur",
            "is_esek_zair": false,
            "vat_filing_frequency": "annual",
            "annual_turnover_estimate": 90000,
            "accountant_name": "CPA",
            "accountant_email": "cpa@example.com",
            "accountant_package_cadence": "bimonthly",
            "deadline_alerts_enabled": true,
            "invoice_reminders_enabled": true,
            "utility_bill_tracking_enabled": true
          },
          "annual_revenue": 86000,
          "detailed_vat_required": false,
          "threshold_monitor": {
            "applies": true,
            "annual_revenue": 86000,
            "ceiling": 122833,
            "percentage": 70,
            "band": "info_70",
            "projected_annual_revenue": null,
            "projection_status": "projection_unavailable"
          },
          "deadlines": [
            {
              "type": "osek_patur_declaration",
              "period": "2026",
              "due_date": "2027-01-31",
              "severity": "info",
              "preparation_notes": ["prepare turnover"],
              "source_rule": "osek_patur_declaration_jan_31"
            }
          ],
          "invoice_aging": {
            "current": { "count": 1, "total_outstanding": 100 },
            "days30": { "count": 0, "total_outstanding": 0 },
            "days60": { "count": 0, "total_outstanding": 0 },
            "days90_plus": { "count": 0, "total_outstanding": 0 },
            "total_outstanding": 100,
            "overdue_total": 0,
            "by_client": [],
            "allocation_issues": []
          },
          "utility_bills": [
            { "provider": "חשמל", "status": "tracked", "missing_count": 0, "messages": [] }
          ],
          "accountant_package": {
            "period": "2026-05",
            "missing_documents_count": 0,
            "invoice_count": 2,
            "expense_count": 3,
            "total_income": 1000,
            "total_expenses": 500,
            "vat_to_pay": 90
          }
        }
        """.data(using: .utf8)!

        let response = try JSONDecoder().decode(FreelancerOpsSummaryDTO.self, from: json)

        #expect(response.profile.businessType == "osek_patur")
        #expect(response.thresholdMonitor.ceiling == 122833)
        #expect(response.deadlines.first?.dueDate == "2027-01-31")
        #expect(response.invoiceAging.days90Plus.count == 0)
        #expect(response.utilityBills.first?.provider == "חשמל")
    }

    @Test("Freelancer ops profile request encodes canonical snake_case fields")
    func freelancerOpsProfileRequestEncoding() throws {
        let request = UpdateFreelancerOpsProfileRequest(
            businessType: "osek_murshe",
            isEsekZair: false,
            vatFilingFrequency: "bimonthly",
            annualTurnoverEstimate: 185000,
            accountantName: "CPA",
            accountantEmail: "cpa@example.com",
            accountantPackageCadence: "bimonthly",
            deadlineAlertsEnabled: true,
            invoiceRemindersEnabled: true,
            utilityBillTrackingEnabled: true
        )

        let data = try JSONEncoder().encode(request)
        let object = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(object["business_type"] as? String == "osek_murshe")
        #expect(object["vat_filing_frequency"] as? String == "bimonthly")
        #expect(object["accountant_email"] as? String == "cpa@example.com")
        #expect(object["businessType"] == nil)
    }

    @Test("Mobile document workspace decodes scan jobs and snake_case action flags")
    func mobileDocumentWorkspaceDecoding() throws {
        let json = """
        {
          "tax_session_id": "session-1",
          "counts": {
            "invoices": 0,
            "expenses": 0,
            "scan_jobs": 1,
            "review_queue": 0
          },
          "import_status": {
            "active": 0,
            "needs_review": 0,
            "failed": 1,
            "total": 1
          },
          "documents": [
            {
              "id": "scanJob:job-1",
              "kind": "scanJob",
              "entity_id": "job-1",
              "stage": "failed",
              "title": "receipt.pdf",
              "subtitle": null,
              "status": "transient_failure",
              "amount": null,
              "vat": null,
              "total_amount": null,
              "currency": "ILS",
              "document_date": null,
              "created_at": "2026-05-23T00:00:00Z",
              "source": {
                "label": "סריקה / העלאה",
                "source_file_url": null,
                "original_file_name": "receipt.pdf",
                "mime_type": "application/pdf"
              },
              "vat_impact": {
                "direction": "unknown",
                "vat_amount": 0,
                "included_in_report": false,
                "summary": "אין השפעת מע״מ מזוהה עדיין"
              },
              "review": null,
              "actions": {
                "can_approve": false,
                "can_edit": false,
                "can_rescan": true,
                "can_delete": true,
                "can_retry": true,
                "can_manually_complete": false,
                "blocking_reasons": ["סריקה נכשלה — השלם ידנית לפני אישור"],
                "recovery_actions": ["retry_scan", "retry_ai_agent"]
              }
            }
          ]
        }
        """.data(using: .utf8)!
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601

        let response = try decoder.decode(DocumentWorkspaceResponse.self, from: json)

        #expect(response.taxSessionId == "session-1")
        #expect(response.counts.scanJobs == 1)
        #expect(response.importStatus.failed == 1)
        #expect(response.documents.first?.id == "scanJob:job-1")
        #expect(response.documents.first?.stage == "failed")
        #expect(response.documents.first?.actions.canRescan == true)
        #expect(response.documents.first?.actions.canRetry == true)
        #expect(response.documents.first?.actions.canManuallyComplete == false)
        #expect(response.documents.first?.actions.blockingReasons.isEmpty == false)
        #expect(response.documents.first?.actions.recoveryActions.contains("retry_scan") == true)
    }

    @Test("Mobile document preview decodes legacy and persisted statuses with nullable fields")
    func mobileDocumentPreviewStatusAndNullableFieldsDecoding() throws {
        let json = """
        {
          "ok": true,
          "document_id": "job-1",
          "scan_job_id": "job-1",
          "status": "persisted",
          "extracted": null,
          "confidence": null,
          "review_reasons": null,
          "duplicate_candidates": null,
          "linked_record_id": "invoice-1",
          "linked_record_type": "invoice"
        }
        """.data(using: .utf8)!

        let response = try JSONDecoder().decode(MobileDocumentPreviewDTO.self, from: json)

        #expect(response.processingStatus == .persisted)
        #expect(response.isReadyToApprove == false)
        #expect(response.linkedRecordId == "invoice-1")
        #expect(response.overallConfidence == 0)
        #expect(DocumentProcessingStatus(normalizing: "pending") == .draft)
        #expect(DocumentProcessingStatus(normalizing: "review") == .readyForUserApproval)
        #expect(DocumentProcessingStatus(normalizing: "processed") == .readyForUserApproval)
        #expect(DocumentProcessingStatus(normalizing: "completed") == .persisted)
    }

    @Test("Mobile document action request encodes snake_case editable fields")
    func mobileDocumentActionRequestEncoding() throws {
        let request = MobileDocumentActionRequest(
            action: "approve",
            counterpartyName: "Vendor",
            totalAmount: 118,
            invoiceNumber: "INV-1",
            taxId: "123456789",
            documentType: "expense",
            correctionReason: "manual review"
        )

        let data = try JSONEncoder().encode(request)
        let object = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(object["counterparty_name"] as? String == "Vendor")
        #expect(object["total_amount"] as? Double == 118)
        #expect(object["invoice_number"] as? String == "INV-1")
        #expect(object["tax_id"] as? String == "123456789")
        #expect(object["document_type"] as? String == "expense")
        #expect(object["correction_reason"] as? String == "manual review")
        #expect(object["counterpartyName"] == nil)
    }

    @Test("Mobile document fields update request encodes confirmed true and snake_case fields")
    func mobileDocumentFieldsUpdateRequestEncoding() throws {
        let payload = MobileDocumentFieldsUpdateRequest(
            confirmed: true,
            fields: MobileDocumentFieldsUpdatePayload(
                supplierName: "Vendor",
                supplierTaxId: "123456789",
                customerName: nil,
                customerTaxId: nil,
                invoiceNumber: "INV-1",
                documentDate: "2026-05-01",
                subtotalAmount: 100,
                vatAmount: 18,
                totalAmount: 118,
                withholdingTax: 0,
                documentType: "tax_invoice",
                transactionType: "outgoing",
                category: "office",
                allocationNumber: "A1",
                currency: "ILS",
                originalAmount: nil,
                exchangeRate: nil,
                amountIls: 118
            )
        )

        let data = try JSONEncoder().encode(payload)
        let object = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect(object["confirmed"] as? Bool == true)
        let fields = try #require(object["fields"] as? [String: Any])
        #expect(fields["supplier_name"] as? String == "Vendor")
        #expect(fields["total_amount"] as? Double == 118)
        #expect(fields["transaction_type"] as? String == "outgoing")
    }

    @Test("Mobile error envelope decodes nested backend error message")
    func mobileErrorEnvelopeDecoding() throws {
        let json = """
        {
          "success": false,
          "error": {
            "code": "UNAUTHORIZED",
            "message": "Missing or invalid Firebase bearer token"
          }
        }
        """.data(using: .utf8)!

        let envelope = try JSONDecoder().decode(MobileErrorEnvelope.self, from: json)

        #expect(envelope.success == false)
        #expect(envelope.error?.code == "UNAUTHORIZED")
        #expect(envelope.error?.displayMessage == "Missing or invalid Firebase bearer token")
    }

    @Test("Mobile error envelope remains compatible with legacy string error")
    func legacyMobileErrorEnvelopeDecoding() throws {
        let json = """
        {
          "success": false,
          "error": "Gmail access token expired"
        }
        """.data(using: .utf8)!

        let envelope = try JSONDecoder().decode(MobileErrorEnvelope.self, from: json)

        #expect(envelope.error?.displayMessage == "Gmail access token expired")
    }

    @Test("Gmail connection response decodes App Hosting connected field")
    func gmailConnectionResponseDecoding() throws {
        let json = """
        {
          "connected": true,
          "email": "user@example.com",
          "ok": true,
          "status": "ok"
        }
        """.data(using: .utf8)!

        let response = try JSONDecoder().decode(GmailConnectionResponse.self, from: json)

        #expect(response.isLinked == true)
        #expect(response.email == "user@example.com")
    }

    @Test("Full pull is first-sync, manual refresh, or the daily reconcile — not every foreground")
    func fullPullPolicyIsPeriodicReconcile() {
        let now = Date(timeIntervalSince1970: 1_767_225_600)
        let existingSync = now.addingTimeInterval(-3_600)
        let recentFullPull = now.addingTimeInterval(-3_600)                 // 1h ago
        let staleFullPull = now.addingTimeInterval(-25 * 60 * 60)           // 25h ago

        // First sync ever and explicit user refresh always reconcile.
        #expect(SyncEngine.shouldForceFullPull(trigger: .background, lastSyncAt: nil, lastFullPullAt: nil, now: now))
        #expect(SyncEngine.shouldForceFullPull(trigger: .manual, lastSyncAt: existingSync, lastFullPullAt: recentFullPull, now: now))

        // A device that has synced but never recorded a full pull (pre-upgrade) reconciles once.
        #expect(SyncEngine.shouldForceFullPull(trigger: .foreground, lastSyncAt: existingSync, lastFullPullAt: nil, now: now))

        // Recent reconcile → foreground/background/postUpload stay incremental.
        #expect(!SyncEngine.shouldForceFullPull(trigger: .foreground, lastSyncAt: existingSync, lastFullPullAt: recentFullPull, now: now))
        #expect(!SyncEngine.shouldForceFullPull(trigger: .background, lastSyncAt: existingSync, lastFullPullAt: recentFullPull, now: now))
        #expect(!SyncEngine.shouldForceFullPull(trigger: .postUpload, lastSyncAt: existingSync, lastFullPullAt: recentFullPull, now: now))

        // Reconcile interval elapsed → any trigger performs the full pull.
        #expect(SyncEngine.shouldForceFullPull(trigger: .background, lastSyncAt: existingSync, lastFullPullAt: staleFullPull, now: now))
    }

    // MARK: - VAT Session Endpoint Contract

    @Test("VAT session GET uses query param, not path segment")
    func vatSessionGetUsesQueryParam() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!
        let url = APIEndpoint.mobileVatSession(period: "2026-05/2026-06").url(base: base)

        // Path must be exactly /api/v1/vat/session — the slash in the period
        // cannot go in the path segment or Next.js [period] routing breaks.
        #expect(url.path == "/api/v1/vat/session")

        // Period arrives as a query param.
        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        let periodParam = components?.queryItems?.first(where: { $0.name == "period" })
        #expect(periodParam?.value == "2026-05/2026-06")
    }

    @Test("VAT session GET period with slash does not break the URL path")
    func vatSessionPeriodSlashNotInPath() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!
        let url = APIEndpoint.mobileVatSession(period: "2026-01/2026-02").url(base: base)
        let absolute = url.absoluteString

        // The path component must not contain the period slash.
        #expect(absolute.contains("/api/v1/vat/session?period="))
        // There must be no extra path segments after 'session'.
        #expect(!absolute.contains("/api/v1/vat/session/2026"))
    }

    @Test("VAT session recalculate POST targets /recalculate with query param")
    func vatSessionRecalculateUsesQueryParam() {
        let base = URL(string: "https://shachaf--taxai-1d1b4.us-east4.hosted.app")!
        let url = APIEndpoint.mobileVatSessionRecalculate(period: "2026-05/2026-06").url(base: base)

        #expect(url.path == "/api/v1/vat/session/recalculate")

        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        let periodParam = components?.queryItems?.first(where: { $0.name == "period" })
        #expect(periodParam?.value == "2026-05/2026-06")
    }

    @Test("VAT session period format is bimonthly YYYY-MM/YYYY-MM")
    func vatSessionPeriodFormat() {
        // Current period must match YYYY-MM/YYYY-MM pattern.
        let period = VATSessionStore.currentBimonthlyPeriod()
        let parts = period.split(separator: "/")
        #expect(parts.count == 2)
        #expect(parts[0].count == 7) // YYYY-MM
        #expect(parts[1].count == 7) // YYYY-MM
    }
}
