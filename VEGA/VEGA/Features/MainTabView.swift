import SwiftData
import SwiftUI

struct MainTabView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(AppRouter.self) private var router

    // Review badge: count from local SwiftData pending review items + any workspace needs_review docs.
    @Query(filter: #Predicate<DocumentEntity> { doc in
        doc.needsReview == true && doc.isDeleted == false
    })
    private var localNeedsReview: [DocumentEntity]

    var body: some View {
        @Bindable var router = router
        // Badge shows items that need user action across income + expense.
        let reviewBadge = localNeedsReview.count

        TabView(selection: $router.selectedTab) {
            Tab(AppTab.dashboard.label, systemImage: AppTab.dashboard.systemImage, value: AppTab.dashboard) {
                DashboardView()
            }

            Tab(AppTab.scanner.label, systemImage: AppTab.scanner.systemImage, value: AppTab.scanner) {
                AddDocumentView()
            }

            Tab(AppTab.vat.label, systemImage: AppTab.vat.systemImage, value: AppTab.vat) {
                VATHubView()
            }

            Tab(AppTab.income.label, systemImage: AppTab.income.systemImage, value: AppTab.income) {
                IncomeView()
            }
            .badge(reviewBadge > 0 ? reviewBadge : 0)

            Tab(AppTab.settings.label, systemImage: AppTab.settings.systemImage, value: AppTab.settings) {
                SettingsView()
            }
        }
        .tint(Color.vegaGold)
        .onAppear {
            NotificationRouter.shared.router = router
        }
    }
}

#Preview {
    MainTabView()
        .environment(AppEnvironment.preview)
        .environment(AppRouter())
        .modelContainer(ModelContainerFactory.makeInMemoryContainer())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.light)
}
