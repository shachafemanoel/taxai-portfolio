import SwiftUI

/// Documents tab — wraps DocumentsView with income/expense/review filters.
struct IncomeView: View {
    @Environment(AppRouter.self) private var router

    var body: some View {
        @Bindable var router = router
        DocumentsView(
            tab: .all,
            path: $router.incomePath,
            showReviewQueue: $router.incomeShowReviewQueue,
            title: String(localized: "session.documents.title")
        )
    }
}
