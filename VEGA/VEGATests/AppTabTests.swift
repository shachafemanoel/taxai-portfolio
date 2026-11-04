import Testing
@testable import VEGA

@Suite("AppTab")
struct AppTabTests {

    // 5 tabs — vatSession moved to ExportView toolbar to avoid UIMoreNavigationController on iOS 18.
    // This test documents the intentional count so accidental additions are caught.
    @Test("tab count is exactly 5")
    func tabCountIs5() {
        #expect(AppTab.allCases.count == 5)
    }

    @Test("all tabs have non-empty labels")
    func labelsAreNonEmpty() {
        for tab in AppTab.allCases {
            #expect(!tab.label.isEmpty, "\(tab.rawValue) label is empty")
        }
    }

    @Test("all tabs have non-empty system images")
    func systemImagesAreNonEmpty() {
        for tab in AppTab.allCases {
            #expect(!tab.systemImage.isEmpty, "\(tab.rawValue) systemImage is empty")
        }
    }
}
