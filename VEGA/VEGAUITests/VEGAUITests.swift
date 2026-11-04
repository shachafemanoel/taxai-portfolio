import XCTest

final class VEGAUITests: XCTestCase {
    var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["--uitesting", "--mock-api"]
    }

    func testAppLaunches() throws {
        app.launch()
        let signInOrTabs = app.buttons["Continue with Google"]
            .waitForExistence(timeout: 5)
            || app.tabBars.firstMatch.waitForExistence(timeout: 5)
        XCTAssertTrue(signInOrTabs, "App did not reach sign-in or main screen")
    }
}
