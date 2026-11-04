import Foundation

/// Domain error type for all VEGA network and business-logic errors.
enum VEGAError: LocalizedError, Sendable {
    case notFound
    case unauthorized
    case gmailUnauthorized
    case serverError(String)
    /// The requested resource (e.g. VAT session) does not yet exist on the backend.
    case sessionMissing
    case networkUnavailable
    case decodingFailed(String)
    case vatCalculationFailed(period: String)
    case uploadFailed(fileName: String)
    case unknown(Error)

    var errorDescription: String? {
        switch self {
        case .notFound:            return "הפריט לא נמצא"
        case .unauthorized:        return "נדרשת הזדהות מחדש"
        case .gmailUnauthorized:   return "נדרש חיבור מחדש ל-Gmail"
        case .serverError(let m):  return "שגיאת שרת: \(m)"
        case .sessionMissing:      return "הפגישה טרם חושבה — לחץ לחישוב ראשוני"
        case .networkUnavailable:  return "אין חיבור לאינטרנט"
        case .decodingFailed(let m): return "שגיאת פענוח נתונים: \(m)"
        case .vatCalculationFailed(let p): return "שגיאה בחישוב מע\"מ לתקופה \(p)"
        case .uploadFailed(let f): return "שגיאה בהעלאת \(f)"
        case .unknown(let e):      return e.localizedDescription
        }
    }
}
