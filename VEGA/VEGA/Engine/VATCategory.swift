import Foundation

/// The canonical set of VAT input-deduction categories used across the app
/// (category review, scan result, and the VAT-by-category breakdown).
///
/// Centralizes the Hebrew labels + SF Symbols that were previously duplicated in
/// `CategoryReviewView` and `ScanResultView`, and normalizes the many free-text
/// category strings the extractor may produce into these display buckets.
/// Deduction ratios themselves live in the single source of truth, `DeductionRules`.
struct VATCategory: Identifiable, Hashable, Sendable {
    let key: String
    let hebrewLabel: String
    let systemImage: String

    var id: String { key }

    /// The six display buckets, in the order shown in pickers and breakdowns.
    static let all: [VATCategory] = [
        VATCategory(key: "vehicle",           hebrewLabel: "רכב",        systemImage: "car.fill"),
        VATCategory(key: "meals",             hebrewLabel: "אירוח",      systemImage: "fork.knife"),
        VATCategory(key: "office",            hebrewLabel: "משרד",       systemImage: "building.2.fill"),
        VATCategory(key: "software",          hebrewLabel: "תוכנה",      systemImage: "laptopcomputer"),
        VATCategory(key: "professional_fees", hebrewLabel: "שכר מקצועי", systemImage: "briefcase.fill"),
        VATCategory(key: "other",             hebrewLabel: "אחר",        systemImage: "tag.fill"),
    ]

    /// Ordered list of the canonical keys.
    static let allKeys: [String] = all.map(\.key)

    private static let byKey: [String: VATCategory] = Dictionary(
        uniqueKeysWithValues: all.map { ($0.key, $0) }
    )

    /// Maps an arbitrary (English or Hebrew) category string onto one of the six
    /// canonical keys. Mirrors the synonym groups in `DeductionRules`.
    static func normalize(_ raw: String?) -> String {
        guard let key = raw?
            .lowercased()
            .trimmingCharacters(in: .whitespacesAndNewlines),
            !key.isEmpty else { return "other" }

        switch key {
        case "vehicle", "car", "fuel", "transport", "gas",
             "רכב", "דלק", "תחבורה", "נסיעה ברכב":
            return "vehicle"
        case "food", "meals", "entertainment", "hospitality", "gifts",
             "ארוחות", "אוכל", "מזון", "אירוח", "בידור", "מתנות":
            return "meals"
        case "office", "rent", "communications", "utilities", "supplies",
             "משרד", "שכירות", "תקשורת", "ציוד", "חשמל", "מים":
            return "office"
        case "software", "saas", "subscription",
             "תוכנה", "מנוי", "ענן":
            return "software"
        case "professional_fees", "legal", "accounting", "consulting", "professional",
             "שכר מקצועי", "ייעוץ", "עורך דין", "רואה חשבון", "שכר טרחה":
            return "professional_fees"
        default:
            return byKey[key] != nil ? key : "other"
        }
    }

    static func label(for key: String) -> String {
        byKey[normalize(key)]?.hebrewLabel ?? "אחר"
    }

    static func systemImage(for key: String) -> String {
        byKey[normalize(key)]?.systemImage ?? "tag.fill"
    }
}
