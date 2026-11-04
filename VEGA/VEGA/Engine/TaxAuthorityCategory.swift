import Foundation

/// Israeli Tax Authority expense categories (סיווג הוצאות) used for bookkeeping and
/// accountant-ready export. Each case carries the closest official expense code and a
/// Hebrew label. VAT deductibility is delegated to `DeductionRules` (single source of
/// truth) so this enum never disagrees with the VAT engine.
///
/// Codes follow the `il-invoice-organizer` skill. Categories without an official code
/// (meals, software, groceries, fuel) map to the nearest standard code, noted inline.
enum TaxAuthorityCategory: String, CaseIterable, Sendable, Codable, Identifiable {
    case salary
    case subcontractors
    case rent
    case office
    case communications
    case software            // → communications (50) per skill note
    case professional
    case vehicle
    case fuel                // → vehicle (70): fuel is a vehicle expense
    case travel
    case marketing
    case insurance
    case depreciation
    case meals               // non-deductible; exported under "other"
    case groceries           // → other (999)
    case other

    var id: String { rawValue }

    /// Tax Authority expense code for accountant export.
    var code: Int {
        switch self {
        case .salary: 10
        case .subcontractors: 20
        case .rent: 30
        case .office: 40
        case .communications, .software: 50
        case .professional: 60
        case .vehicle, .fuel: 70
        case .travel: 80
        case .marketing: 90
        case .insurance: 100
        case .depreciation: 110
        case .meals, .groceries, .other: 999
        }
    }

    var hebrewName: String {
        switch self {
        case .salary: "שכר עבודה"
        case .subcontractors: "קבלני משנה"
        case .rent: "שכירות"
        case .office: "חומרי משרד"
        case .communications: "תקשורת"
        case .software: "תוכנה ושירותי ענן"
        case .professional: "שירותים מקצועיים"
        case .vehicle: "רכב"
        case .fuel: "דלק"
        case .travel: "נסיעות"
        case .marketing: "שיווק ופרסום"
        case .insurance: "ביטוח"
        case .depreciation: "פחת"
        case .meals: "ארוחות ואירוח"
        case .groceries: "מזון ומכולת"
        case .other: "אחר"
        }
    }

    /// Canonical VAT input-deduction ratio for this category.
    var deductionRatio: Double {
        DeductionRules.ratio(for: rawValue)
    }

    // MARK: - Resolution

    /// Resolves a free-text category key (English or Hebrew) into a known category.
    static func resolve(_ key: String?) -> TaxAuthorityCategory {
        guard let raw = key?.lowercased().trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else { return .other }
        if let exact = TaxAuthorityCategory(rawValue: raw) { return exact }
        switch raw {
        case "car", "transport", "רכב", "תחבורה": return .vehicle
        case "gas", "דלק": return .fuel
        case "food", "אוכל", "מזון", "ארוחות", "entertainment", "אירוח", "בידור": return .meals
        case "telecom", "phone", "internet", "תקשורת": return .communications
        case "saas", "cloud", "subscription", "תוכנה": return .software
        case "rent", "שכירות": return .rent
        case "legal", "accounting", "consulting", "שירותים מקצועיים": return .professional
        case "ads", "advertising", "שיווק", "פרסום": return .marketing
        default: return .other
        }
    }

    /// Best-effort category guess from a merchant name (heuristic from the
    /// `israeli-receipt-scanner` skill, Step 5). Returns nil when nothing matches.
    static func fromMerchant(_ name: String?) -> TaxAuthorityCategory? {
        guard let n = name?.lowercased(), !n.isEmpty else { return nil }
        let map: [(TaxAuthorityCategory, [String])] = [
            (.groceries, ["שופרסל", "רמי לוי", "יוחננוף", "אושר עד", "shufersal", "rami levy",
                          "yochananof", "osher ad", "victory", "tiv taam", "מגה", "ויקטורי"]),
            (.fuel, ["פז", "סונול", "דלק", "טן", "paz", "sonol", "delek", "ten", "דור אלון"]),
            (.communications, ["סלקום", "פרטנר", "הוט", "בזק", "cellcom", "partner", "hot",
                               "bezeq", "פלאפון", "012", "yes"]),
            (.software, ["google", "apple", "microsoft", "adobe", "openai", "anthropic", "aws",
                         "github", "notion", "figma", "zoom", "slack", "dropbox"]),
            (.office, ["office depot", "kravitz", "קרביץ", "אופיס דיפו"]),
            (.meals, ["מסעדה", "קפה", "restaurant", "cafe", "coffee", "פיצה", "בורגר", "wolt", "10bis"]),
        ]
        for (category, keywords) in map where keywords.contains(where: { n.contains($0) }) {
            return category
        }
        return nil
    }
}
