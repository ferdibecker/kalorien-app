import XCTest
@testable import Reelfrei

final class NavigationPolicyTests: XCTestCase {
    private func decide(_ s: String, mainFrame: Bool = true) -> NavigationPolicy.Decision {
        NavigationPolicy.decide(url: URL(string: s)!, isMainFrame: mainFrame)
    }

    func testReelsFeedIsBlocked() {
        XCTAssertEqual(decide("https://www.instagram.com/reels/"), .blockReelsFeed)
        XCTAssertEqual(decide("https://www.instagram.com/reels"), .blockReelsFeed)
        XCTAssertEqual(decide("https://www.instagram.com/reels/audio/123456789/"), .blockReelsFeed)
        XCTAssertEqual(decide("https://instagram.com/reel/"), .blockReelsFeed)
    }

    func testSingleReelIsLeftToTheScript() {
        // Ob ein einzelnes Reel erlaubt ist (aus DM?), entscheidet reelguard.js.
        XCTAssertEqual(decide("https://www.instagram.com/reel/C1aBcD2eFgH/"), .allowInApp)
        XCTAssertEqual(decide("https://www.instagram.com/reels/C1aBcD2eFgH/"), .allowInApp)
    }

    func testNormalInstagramPagesStayInApp() {
        for s in ["https://www.instagram.com/", "https://www.instagram.com/direct/inbox/",
                  "https://www.instagram.com/anna.m/", "https://www.instagram.com/accounts/login/",
                  "https://www.facebook.com/login/"] {
            XCTAssertEqual(decide(s), .allowInApp, s)
        }
    }

    func testExternalLinksOpenInSafariView() {
        let shim = "https://l.instagram.com/?u=https%3A%2F%2Fexample.org%2Fartikel&e=abc"
        XCTAssertEqual(decide(shim), .openExternally(URL(string: "https://example.org/artikel")!))
        XCTAssertEqual(decide("https://example.org/"), .openExternally(URL(string: "https://example.org/")!))
    }

    func testOriginalAppAndAppStoreAreNotOpened() {
        XCTAssertEqual(decide("instagram://reels"), .cancel)
        XCTAssertEqual(decide("itms-apps://apps.apple.com/app/id389801252"), .cancel)
    }

    func testSubframesAreNotTouched() {
        XCTAssertEqual(decide("https://www.fbsbx.com/captcha/", mainFrame: false), .allowInApp)
    }

    func testSettingsConfigScriptIsValidAssignment() {
        let script = GuardSettings.defaults.configScript()
        XCTAssertTrue(script.hasPrefix("window.__REELFREI_CONFIG = Object.freeze({"))
        XCTAssertTrue(script.contains("\"returnAfterReelEnds\":true"))
    }
}
