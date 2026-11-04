import Foundation

// MARK: - Business Type

/// Israeli business registration type, relevant to VAT input deduction.
/// - `osekMorshe` (עוסק מורשה): charges and deducts VAT per category rules.
/// - `osekPatur` (עוסק פטור): below the threshold; charges no VAT and cannot
///   deduct any input VAT.
enum BusinessType: String, Sendable, Codable, CaseIterable {
    case osekMorshe = "osek_morshe"
    case osekPatur = "osek_patur"

    var hebrewName: String {
        switch self {
        case .osekMorshe: "עוסק מורשה"
        case .osekPatur: "עוסק פטור"
        }
    }
}

// MARK: - Deduction Rules

/// Canonical Israeli VAT input-deduction ratios — the single source of truth for
/// the whole app. Matches the server `VAT_DEDUCTION_RULES` and the
/// `israeli-vat-reporting` / `il-invoice-organizer` skills.
///
/// Rules (חוק מע"מ / תקנות מע"מ):
/// - Vehicle / fuel / transport: ⅔ deductible (private-use portion non-deductible).
/// - Meals / entertainment / gifts: 0 (not deductible).
/// - Salary / depreciation: 0 (no VAT involved).
/// - Everything else: fully deductible (1.0).
/// `osekPatur` overrides everything to 0.
enum DeductionRules {

    /// Deductible fraction (0.0–1.0) of input VAT for a category key (English or Hebrew).
    static func ratio(for category: String?, businessType: BusinessType = .osekMorshe) -> Double {
        if businessType == .osekPatur { return 0.0 }
        guard let key = category?
            .lowercased()
            .trimmingCharacters(in: .whitespacesAndNewlines),
            !key.isEmpty else { return 1.0 }

        switch key {
        // ⅔ deductible — vehicle / fuel / transport
        case "vehicle", "car", "fuel", "transport", "gas",
             "רכב", "דלק", "תחבורה", "נסיעה ברכב":
            return 2.0 / 3.0

        // Not deductible — meals / entertainment / gifts
        case "food", "meals", "entertainment", "hospitality", "gifts",
             "ארוחות", "אוכל", "מזון", "אירוח", "בידור", "מתנות":
            return 0.0

        // No VAT on these lines — salary / depreciation
        case "salary", "wages", "depreciation",
             "שכר", "שכר עבודה", "פחת":
            return 0.0

        // Fully deductible — office, software, communications, rent, professional, etc.
        default:
            return 1.0
        }
    }

    /// Deductible input VAT amount for a purchase, rounded to agorot.
    static func deductibleVat(
        vat: Double,
        category: String?,
        businessType: BusinessType = .osekMorshe
    ) -> Double {
        (vat * ratio(for: category, businessType: businessType)).vatRounded(2)
    }
}

// MARK: - Rounding (module-internal)

extension Double {
    /// Rounds to `places` decimal places. Internal helper shared across the Engine.
    func vatRounded(_ places: Int) -> Double {
        let divisor = pow(10.0, Double(places))
        return (self * divisor).rounded() / divisor
    }
}
