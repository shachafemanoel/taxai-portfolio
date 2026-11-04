import Foundation

/// All backend API endpoints used by VEGA.
enum APIEndpoint {
    // Auth
    case authSync

    // Dashboard
    case dashboardSummary

    // Review queue (legacy)
    case reviewQueue
    case reviewQueueAction(id: String)
    // Review queue (session-scoped — behind AppConfig.useSessionScopedReviewQueue)
    case sessionCurrentReviewQueue
    case sessionCurrentReviewQueueAction(id: String)

    // VAT (SERVER_LEGACY: local-first VAT screens compute from SwiftData)
    case vatReport(period: String)
    case vatPendingPeriods(reportingPeriod: String)
    case vatConfig
    case vatInsights
    case vatExportToSheet

    // Gmail
    case gmailConnection
    case gmailScan
    case mobileGmailImport
    /// OAuth entry-point for Google account connection (opened in a web sheet, not a REST call).
    case googleAuthWebURL

    // Connectors
    case connectorGoogleStatus
    case connectorGoogleAuthURL
    case connectorGoogleDisconnect
    case connectorGmailSearch(query: String, maxResults: Int)
    case connectorGmailMessage(messageId: String)
    case connectorGmailAttachment(messageId: String, attachmentId: String)
    case connectorDriveFolders(parentId: String?)
    case connectorDriveUpload
    case connectorDriveShare

    // Settings
    case freelancerOpsSummary
    case freelancerOpsProfile
    case freelancerOpsAccountantPackage(period: String?)

    // Sessions
    case sessionCurrent
    case sessionSummary(id: String)
    case sessionDocumentWorkspace(id: String)

    // Mobile — document processing (upload → poll → approve)
    case mobileDocumentProcess
    case mobileDocumentStatus(documentId: String)
    case mobileDocumentApprove(documentId: String)
    case mobileDocumentsWorkspace
    case mobileDocumentsPending
    case mobileDocumentAction(documentId: String)
    case mobileDocumentFile(documentId: String)
    case mobileDocumentProfile(documentId: String)
    case mobileDocumentFields(documentId: String)
    case mobileDocumentFiles(documentId: String)
    case mobileDocumentRelatedFile(documentId: String, fileId: String)
    case mobileDocumentDriveExport(documentId: String)

    // Mobile — sync pull (paginated, entity-scoped)
    // entity: "sessions" | "invoices" | "expenses" | "deleted"
    // force=true bypasses the `since` filter and returns all records (first sync / recovery)
    case mobileSyncPullV2(entity: String, since: String?, cursor: String?, limit: Int, force: Bool)

    // Mobile — sync push
    case mobileSyncPush

    // ── Organizer document/export endpoints (SERVER_LEGACY when local-first export is enabled) ──
    case listDocuments(period: String?)            // GET  /api/v1/documents?period=
    case updateDocument(String)                    // PATCH /api/v1/documents/{id}
    case createAccountantPackage                   // POST /api/v1/exports/accountant-package
    case accountantPackagePreview(period: String, taxSessionId: String?) // GET /api/v1/exports/accountant-package/preview
    case getExportJob(String)                      // GET  /api/v1/exports/{exportId}

    // Tax calculation (SERVER_LEGACY: skipped by TaxSessionStore in local-first mode)
    case vatPeriodSummary(period: String)          // GET  /api/v1/vat/period-summary?period=YYYY-MM
    case documentsBatchExtract                     // POST /api/v1/documents/batch-extract

    // Mobile — VAT session (SERVER_LEGACY: local-first uses LocalVATSessionBuilder)
    case mobileVatSession(period: String)           // GET  /api/v1/vat/session?period=YYYY-MM/YYYY-MM
    case mobileVatSessionRecalculate(period: String) // POST /api/v1/vat/session/recalculate?period=…

    // Automation
    case automationPreferences                       // GET/PATCH /api/v1/automation/preferences
    case automationFeed(limit: Int, cursor: String?) // GET  /api/v1/automation/feed
    case vatDeductionConfig                          // GET/PATCH /api/v1/vat/deduction-config

    // Category review
    case categoryReview(period: String)              // GET  /api/v1/documents/category-review?period=
    case categoryReviewBulk                          // POST /api/v1/documents/category-review/bulk
    case documentCategory(id: String)               // PATCH /api/v1/documents/{id}/category

    // Session approval / reopen / share
    case sessionApprove(id: String)                  // POST /api/v1/sessions/{id}/approve
    case sessionReopen(id: String)                   // POST /api/v1/sessions/{id}/reopen
    case sessionShare(id: String)                    // POST/DELETE /api/v1/sessions/{id}/share
    case sessionShareEmail(id: String)               // POST /api/v1/sessions/{id}/share/email

    // URL construction
    func url(base: URL) -> URL {
        switch self {
        case .vatReport(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/vat/report"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "period", value: period)]
            return comps.url ?? base.appending(path: "/api/v1/vat/report")

        case .vatPendingPeriods(let reportingPeriod):
            var comps = URLComponents(url: base.appending(path: "/api/v1/vat/report"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [
                URLQueryItem(name: "action", value: "pending"),
                URLQueryItem(name: "reportingPeriod", value: reportingPeriod),
            ]
            return comps.url ?? base.appending(path: "/api/v1/vat/report")

        case .mobileSyncPullV2(let entity, let since, let cursor, let limit, let force):
            var comps = URLComponents(url: base.appending(path: "/api/v1/sync/pull"), resolvingAgainstBaseURL: false)!
            var items: [URLQueryItem] = [
                URLQueryItem(name: "entity", value: entity),
                URLQueryItem(name: "limit", value: String(limit)),
            ]
            if let since { items.append(URLQueryItem(name: "since", value: since)) }
            if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
            if force { items.append(URLQueryItem(name: "force", value: "true")) }
            comps.queryItems = items
            return comps.url ?? base.appending(path: "/api/v1/sync/pull")

        case .freelancerOpsAccountantPackage(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/freelancer-ops/accountant-package"), resolvingAgainstBaseURL: false)!
            if let period, !period.isEmpty {
                comps.queryItems = [URLQueryItem(name: "period", value: period)]
            }
            return comps.url ?? base.appending(path: "/api/v1/freelancer-ops/accountant-package")

        case .listDocuments(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/documents"), resolvingAgainstBaseURL: false)!
            if let period, !period.isEmpty {
                comps.queryItems = [URLQueryItem(name: "period", value: period)]
            }
            return comps.url ?? base.appending(path: "/api/v1/documents")

        case .accountantPackagePreview(let period, let taxSessionId):
            var comps = URLComponents(url: base.appending(path: "/api/v1/exports/accountant-package/preview"), resolvingAgainstBaseURL: false)!
            var items = [URLQueryItem(name: "period", value: period)]
            if let taxSessionId, !taxSessionId.isEmpty {
                items.append(URLQueryItem(name: "tax_session_id", value: taxSessionId))
            }
            comps.queryItems = items
            return comps.url ?? base.appending(path: "/api/v1/exports/accountant-package/preview")

        case .vatPeriodSummary(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/vat/period-summary"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "period", value: period)]
            return comps.url ?? base.appending(path: "/api/v1/vat/period-summary")

        case .mobileVatSession(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/vat/session"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "period", value: period)]
            return comps.url ?? base.appending(path: "/api/v1/vat/session")

        case .mobileVatSessionRecalculate(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/vat/session/recalculate"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "period", value: period)]
            return comps.url ?? base.appending(path: "/api/v1/vat/session/recalculate")

        case .automationFeed(let limit, let cursor):
            var comps = URLComponents(url: base.appending(path: "/api/v1/automation/feed"), resolvingAgainstBaseURL: false)!
            var items = [URLQueryItem(name: "limit", value: String(limit))]
            if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
            comps.queryItems = items
            return comps.url ?? base.appending(path: "/api/v1/automation/feed")

        case .connectorGmailSearch(let query, let maxResults):
            var comps = URLComponents(url: base.appending(path: "/api/connector/gmail/search"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [
                URLQueryItem(name: "q", value: query),
                URLQueryItem(name: "max_results", value: String(maxResults))
            ]
            return comps.url ?? base.appending(path: "/api/connector/gmail/search")

        case .connectorDriveFolders(let parentId):
            var comps = URLComponents(url: base.appending(path: "/api/connector/drive/folders"), resolvingAgainstBaseURL: false)!
            if let parentId, !parentId.isEmpty {
                comps.queryItems = [URLQueryItem(name: "parent_id", value: parentId)]
            }
            return comps.url ?? base.appending(path: "/api/connector/drive/folders")

        case .categoryReview(let period):
            var comps = URLComponents(url: base.appending(path: "/api/v1/documents/category-review"), resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "period", value: period)]
            return comps.url ?? base.appending(path: "/api/v1/documents/category-review")

        case .mobileDocumentAction(let id):
            return base.appending(path: "/api/v1/documents/\(id)/action")

        case .mobileDocumentFile(let id):
            return base.appending(path: "/api/v1/documents/\(id)/file")

        case .mobileDocumentProfile(let id):
            return base.appending(path: "/api/v1/documents/\(id)/profile")

        case .mobileDocumentFields(let id):
            return base.appending(path: "/api/v1/documents/\(id)/fields")
        case .mobileDocumentFiles(let id):
            return base.appending(path: "/api/v1/documents/\(id)/files")
        case .mobileDocumentRelatedFile(let id, let fileId):
            return base.appending(path: "/api/v1/documents/\(id)/files/\(fileId)")
        case .mobileDocumentDriveExport(let id):
            return base.appending(path: "/api/v1/documents/\(id)/drive-export")

        default:
            return base.appending(path: path)
        }
    }

    var path: String {
        switch self {
        case .authSync:                             "/api/auth/sync"
        case .dashboardSummary:                     "/api/v1/dashboard/summary"
        case .reviewQueue:                          "/api/v1/review-queue"
        case .reviewQueueAction(let id):            "/api/v1/review-queue/\(id)/action"
        case .sessionCurrentReviewQueue:            "/api/v1/sessions/current/review-queue"
        case .sessionCurrentReviewQueueAction(let id): "/api/v1/sessions/current/review-queue/\(id)/action"
        case .vatReport:                            "/api/v1/vat/report"
        case .vatPendingPeriods:                    "/api/v1/vat/report"
        case .vatConfig:                            "/api/v1/vat/config"
        case .vatInsights:                          "/api/v1/vat/insights"
        case .vatExportToSheet:                     "/api/v1/vat/export-to-sheet"
        case .gmailConnection:                      "/api/v1/gmail/connection"
        case .gmailScan:                            "/api/v1/gmail/scan"
        case .mobileGmailImport:                    "/api/v1/gmail/import"
        case .googleAuthWebURL:                     "/api/auth/google"
        case .connectorGoogleStatus:                "/api/connector/google/status"
        case .connectorGoogleAuthURL:               "/api/connector/google/auth-url"
        case .connectorGoogleDisconnect:            "/api/connector/google/disconnect"
        case .connectorGmailSearch:                 "/api/connector/gmail/search"
        case .connectorGmailMessage(let id):        "/api/connector/gmail/message/\(id)"
        case .connectorGmailAttachment(let messageId, let attachmentId): "/api/connector/gmail/attachment/\(messageId)/\(attachmentId)"
        case .connectorDriveFolders:                "/api/connector/drive/folders"
        case .connectorDriveUpload:                 "/api/connector/drive/upload"
        case .connectorDriveShare:                  "/api/connector/drive/share"
        case .freelancerOpsSummary:                 "/api/v1/freelancer-ops/summary"
        case .freelancerOpsProfile:                 "/api/v1/freelancer-ops/profile"
        case .freelancerOpsAccountantPackage:       "/api/v1/freelancer-ops/accountant-package"
        case .sessionCurrent:                       "/api/v1/sessions/current"
        case .sessionSummary(let id):               "/api/v1/sessions/\(id)/summary"
        case .sessionDocumentWorkspace(let id):     "/api/v1/sessions/\(id)/document-workspace"
        case .mobileDocumentProcess:                "/api/v1/documents/process"
        case .mobileDocumentStatus(let id):         "/api/v1/documents/process/\(id)"
        case .mobileDocumentApprove(let id):        "/api/v1/documents/process/\(id)/approve"
        case .mobileDocumentsWorkspace:             "/api/v1/documents/workspace"
        case .mobileDocumentsPending:               "/api/v1/documents/pending"
        case .mobileDocumentAction(let id):         "/api/v1/documents/\(id)/action"
        case .mobileDocumentFile(let id):           "/api/v1/documents/\(id)/file"
        case .mobileDocumentProfile(let id):        "/api/v1/documents/\(id)/profile"
        case .mobileDocumentFields(let id):         "/api/v1/documents/\(id)/fields"
        case .mobileDocumentFiles(let id):          "/api/v1/documents/\(id)/files"
        case .mobileDocumentRelatedFile(let id, let fileId): "/api/v1/documents/\(id)/files/\(fileId)"
        case .mobileDocumentDriveExport(let id):    "/api/v1/documents/\(id)/drive-export"
        case .mobileSyncPullV2:                     "/api/v1/sync/pull"
        case .mobileSyncPush:                       "/api/v1/sync/push"
        // Organizer document/export endpoints
        case .listDocuments:                        "/api/v1/documents"
        case .updateDocument(let id):               "/api/v1/documents/\(id)"
        case .createAccountantPackage:              "/api/v1/exports/accountant-package"
        case .accountantPackagePreview:              "/api/v1/exports/accountant-package/preview"
        case .getExportJob(let id):                 "/api/v1/exports/\(id)"
        case .vatPeriodSummary:                     "/api/v1/vat/period-summary"
        case .documentsBatchExtract:                "/api/v1/documents/batch-extract"
        case .mobileVatSession:                     "/api/v1/vat/session"
        case .mobileVatSessionRecalculate:          "/api/v1/vat/session/recalculate"
        // Automation
        case .automationPreferences:                "/api/v1/automation/preferences"
        case .automationFeed:                       "/api/v1/automation/feed"
        case .vatDeductionConfig:                   "/api/v1/vat/deduction-config"
        // Category review
        case .categoryReview:                       "/api/v1/documents/category-review"
        case .categoryReviewBulk:                   "/api/v1/documents/category-review/bulk"
        case .documentCategory(let id):             "/api/v1/documents/\(id)/category"
        // Session approval / reopen / share
        case .sessionApprove(let id):               "/api/v1/sessions/\(id)/approve"
        case .sessionReopen(let id):                "/api/v1/sessions/\(id)/reopen"
        case .sessionShare(let id):                 "/api/v1/sessions/\(id)/share"
        case .sessionShareEmail(let id):            "/api/v1/sessions/\(id)/share/email"
        }
    }
}
