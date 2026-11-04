import Foundation

/// All typed push destinations for NavigationStack.
enum AppDestination: Hashable {
    case documentDetail(id: String)
    case documentEdit(id: String)
    case documentPDF(id: String, title: String)
    case documentProfile(id: String)
    case workspaceDocument(id: String)
    case reviewItem(id: String)
    case vatReport(period: String)
    case scanResult(ScanResultPayload)
    case gmailImport
}

struct ScanResultPayload: Hashable {
    let imageLocalPath: String?
    let supplierName: String?
    let amount: Double?
    let vatAmount: Double?
    let issueDateString: String?
    let category: String?
    let isIncome: Bool
    let confidence: Double
    let rawOCRText: String
}

enum AppTab: String, CaseIterable {
    case dashboard = "dashboard"
    case scanner   = "scanner"   // unified "Add document" hub (camera / photo / file / Gmail)
    case vat       = "vat"       // unified VAT-ops hub (summary, by-category, Form 874, approve/share)
    case income    = "income"    // Documents
    case settings  = "settings"
    // Keep to ≤5 tabs — a 6th collapses into a "More" menu (UIMoreNavigationController bug).
    // Export folded into the VAT hub; VATSession/VATReport reachable from the VAT tab.

    var label: String {
        switch self {
        case .dashboard: String(localized: "tab.dashboard")
        case .scanner:   "הוספה"
        case .vat:       String(localized: "tab.vat")
        case .income:    String(localized: "session.documents.title")
        case .settings:  String(localized: "tab.settings")
        }
    }

    var systemImage: String {
        switch self {
        case .dashboard: "house.fill"
        case .scanner:   "plus.circle.fill"
        case .vat:       "chart.bar.doc.horizontal.fill"
        case .income:    "doc.text.fill"
        case .settings:  "gearshape.fill"
        }
    }
}
