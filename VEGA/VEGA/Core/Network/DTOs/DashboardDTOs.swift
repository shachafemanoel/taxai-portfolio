import Foundation

// MARK: - Dashboard Summary
// Matches GET /api/dashboard/summary response shape (withTaxContext)

// The backend returns this object via NextResponse.json() which preserves
// TypeScript camelCase property names — no CodingKeys needed.
struct DashboardSummaryDTO: Codable, Sendable {
    let generatedAt: String?
    let periodStart: String?
    let periodEnd: String?
    let currency: String?
    let documentsThisMonth: Int?
    let processedToday: Int?
    let reviewPending: Int
    let failedToday: Int?
    let incomeMonth: Double
    let expenseMonth: Double
    let vatEstimated: Double

    var totalIncome: Double { incomeMonth }
    var totalExpenses: Double { expenseMonth }
    var vatBalance: Double { vatEstimated }
    var pendingReviewCount: Int { reviewPending }
}

// MARK: - Copilot Briefing
// Matches GET /api/copilot/briefing response

struct CopilotBriefingDTO: Codable, Sendable {
    let briefing: BriefingBody?
    let generatedAt: String?

    struct BriefingBody: Codable, Sendable {
        let todayTasks: [String]?
        let thisMonthSummary: String?
        let risks: [String]?
        let recommendations: [String]?

        enum CodingKeys: String, CodingKey {
            case todayTasks = "today_tasks"
            case thisMonthSummary = "this_month_summary"
            case risks
            case recommendations
        }
    }

    var summaryText: String { briefing?.thisMonthSummary ?? "" }

    enum CodingKeys: String, CodingKey {
        case briefing
        case generatedAt = "generated_at"
    }
}

// MARK: - Copilot Suggestions
// Matches GET /api/copilot/suggestions response

struct CopilotSuggestionsDTO: Codable, Sendable {
    let suggestions: [CopilotSuggestionItem]?
    let generatedAt: String?

    enum CodingKeys: String, CodingKey {
        case suggestions
        case generatedAt = "generated_at"
    }
}

struct CopilotSuggestionItem: Codable, Sendable {
    let id: String?
    let label: String
    let prompt: String
}

// MARK: - Copilot Chat
// Matches POST /api/copilot/chat  request/response

struct CopilotChatRequest: Codable, Sendable {
    let message: String
    let period: String?           // optional; maps to backend `period` field
}

struct CopilotChatResponse: Codable, Sendable {
    let intent: String?
    let answer: CopilotAnswer?
    let preferences: CopilotPreferences?

    var text: String { answer?.text ?? "" }
}

struct CopilotAnswer: Codable, Sendable {
    let text: String
    let timeRange: String?
    let confidence: String?       // "high" | "medium" | "low"
    let isEstimate: Bool?
    let sourceMetrics: [CopilotMetric]?
    let disclaimer: String?

    enum CodingKeys: String, CodingKey {
        case text
        case timeRange = "time_range"
        case confidence
        case isEstimate = "is_estimate"
        case sourceMetrics = "source_metrics"
        case disclaimer
    }
}

struct CopilotMetric: Codable, Sendable {
    let name: String
    let value: String          // always a string for display; server sends mixed types
}

struct CopilotPreferences: Codable, Sendable {
    let preferredLanguage: String?
    let accountantName: String?

    enum CodingKeys: String, CodingKey {
        case preferredLanguage = "preferred_language"
        case accountantName = "accountant_name"
    }
}
