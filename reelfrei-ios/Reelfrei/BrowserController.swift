import Foundation
import SafariServices
import UIKit
import WebKit

/// Besitzt den WKWebView mit instagram.com und setzt die Schutzschichten um.
///
/// Sicherheit beim Login:
///  * Die Anmeldung erfolgt ausschließlich auf Instagrams eigener Login-Seite (HTTPS).
///  * Die App liest, speichert oder überträgt niemals Benutzername oder Passwort.
///    Sie injiziert kein Skript, das Formularfelder anfasst.
///  * Die Sitzung besteht nur aus Instagrams Cookies im persistenten
///    `WKWebsiteDataStore.default()` – im App-Sandbox-Container, durch die
///    iOS-Datenschutzklasse verschlüsselt.
///  * Passwort-AutoFill aus dem iOS-Schlüsselbund bietet iOS, nicht die App.
@MainActor
final class BrowserController: NSObject, ObservableObject {
    @Published private(set) var isShielded = false
    @Published private(set) var notice: String?
    @Published private(set) var loadError: String?

    let webView: WKWebView
    private var appliedSettings: GuardSettings
    private var shieldTimeout: Task<Void, Never>?
    private var noticeTask: Task<Void, Never>?

    override init() {
        let settings = GuardSettings.load()
        appliedSettings = settings

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.applicationNameForUserAgent = UserAgent.safariSuffix
        configuration.defaultWebpagePreferences.preferredContentMode = .mobile

        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()

        configuration.userContentController.add(WeakScriptMessageHandler(self), name: "reelfrei")
        installUserScripts(settings)

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false // keine Vorschau-Popups, die an den Regeln vorbeiladen
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true } // Safari-Webinspektor zum Anpassen der Filter
        #endif

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pullToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        if UserDefaults.standard.bool(forKey: GuardSettings.Key.resetWebsiteData) {
            resetWebsiteData()
        } else {
            webView.load(URLRequest(url: NavigationPolicy.home))
        }
    }

    // MARK: - Skripte

    private func installUserScripts(_ settings: GuardSettings) {
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        controller.addUserScript(WKUserScript(source: settings.configScript(),
                                              injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
        guard let url = Bundle.main.url(forResource: "reelguard", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8) else {
            assertionFailure("reelguard.js fehlt im App-Bundle")
            return
        }
        controller.addUserScript(WKUserScript(source: source,
                                              injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
    }

    /// Wird beim Zurückkehren in die App aufgerufen (Einstellungen könnten geändert worden sein).
    func applySettingsIfChanged() {
        if UserDefaults.standard.bool(forKey: GuardSettings.Key.resetWebsiteData) {
            resetWebsiteData()
            return
        }
        let settings = GuardSettings.load()
        guard settings != appliedSettings else { return }
        appliedSettings = settings
        installUserScripts(settings)
        webView.reload()
    }

    // MARK: - Aktionen

    func reload() {
        loadError = nil
        if webView.url == nil { webView.load(URLRequest(url: NavigationPolicy.home)) } else { webView.reload() }
    }

    @objc private func pullToRefresh(_ sender: UIRefreshControl) {
        reload()
    }

    /// Abmelden: löscht Cookies, Speicher und Cache der Web-Ansicht vollständig.
    func resetWebsiteData() {
        UserDefaults.standard.set(false, forKey: GuardSettings.Key.resetWebsiteData)
        let store = WKWebsiteDataStore.default()
        store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) { [weak self] in
            Task { @MainActor in
                self?.webView.load(URLRequest(url: NavigationPolicy.home))
                self?.show(notice: "Abgemeldet – alle Website-Daten wurden gelöscht.")
            }
        }
    }

    // MARK: - Schild & Hinweise

    private func setShield(_ on: Bool) {
        isShielded = on
        shieldTimeout?.cancel()
        guard on else { return }
        shieldTimeout = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            guard let self, !Task.isCancelled, self.isShielded else { return }
            // Sicherheitsnetz: JavaScript hat nicht rechtzeitig umgeleitet.
            self.webView.load(URLRequest(url: NavigationPolicy.home))
            self.isShielded = false
        }
    }

    func show(notice text: String) {
        notice = text
        noticeTask?.cancel()
        noticeTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            guard !Task.isCancelled else { return }
            self?.notice = nil
        }
    }

    static func noticeText(for reason: String) -> String {
        switch reason {
        case "reels-feed":
            return "Der Reels-Feed ist deaktiviert."
        case "reel-not-from-dm":
            return "Reels öffnen sich nur, wenn sie dir per Nachricht geschickt wurden."
        case "reel-to-reel", "reel-swipe":
            return "Weitere Reels sind deaktiviert – zurück zum Chat."
        case "profile-reels-tab":
            return "Der Reels-Tab in Profilen ist deaktiviert."
        default:
            return "Dieser Bereich ist deaktiviert."
        }
    }

    // MARK: - Externe Links

    private func openExternally(_ url: URL) {
        guard let presenter = topViewController() else { return }
        let safari = SFSafariViewController(url: url)
        safari.dismissButtonStyle = .close
        presenter.present(safari, animated: true)
    }

    private func topViewController() -> UIViewController? {
        var top = webView.window?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }

    private func handle(_ decision: NavigationPolicy.Decision, request: URLRequest, inCurrentWebView: Bool) -> WKNavigationActionPolicy {
        switch decision {
        case .allowInApp:
            if !inCurrentWebView { webView.load(request) }
            return inCurrentWebView ? .allow : .cancel
        case .openExternally(let url):
            openExternally(url)
            return .cancel
        case .openSystem(let url):
            UIApplication.shared.open(url)
            return .cancel
        case .blockReelsFeed:
            show(notice: Self.noticeText(for: "reels-feed"))
            if webView.url == nil { webView.load(URLRequest(url: NavigationPolicy.home)) }
            return .cancel
        case .cancel:
            return .cancel
        }
    }
}

// MARK: - WKNavigationDelegate

extension BrowserController: WKNavigationDelegate {
    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        let decision = NavigationPolicy.decide(url: url, isMainFrame: isMainFrame)
        decisionHandler(handle(decision, request: navigationAction.request, inCurrentWebView: true))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loadError = nil
        webView.scrollView.refreshControl?.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        handleLoadError(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handleLoadError(error)
    }

    private func handleLoadError(_ error: Error) {
        webView.scrollView.refreshControl?.endRefreshing()
        let nsError = error as NSError
        // Abbrüche durch eigene Navigationsentscheidungen sind keine Fehler.
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }
        if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 { return } // Frame load interrupted
        loadError = nsError.localizedDescription
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

// MARK: - WKUIDelegate

extension BrowserController: WKUIDelegate {
    /// Links mit target=_blank / window.open: in derselben Ansicht laden oder extern öffnen.
    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            _ = handle(NavigationPolicy.decide(url: url, isMainFrame: true),
                       request: navigationAction.request, inCurrentWebView: false)
        }
        return nil
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        guard let presenter = topViewController() else { completionHandler(); return }
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        guard let presenter = topViewController() else { completionHandler(false); return }
        presenter.present(alert, animated: true)
    }
}

// MARK: - Nachrichten aus reelguard.js

extension BrowserController: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Nur Nachrichten aus dem Instagram-Hauptframe akzeptieren.
        guard message.frameInfo.isMainFrame,
              NavigationPolicy.isInstagramHost(message.frameInfo.securityOrigin.host),
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }
        let reason = body["reason"] as? String ?? ""

        switch type {
        case "blocked":
            setShield(true)
            show(notice: Self.noticeText(for: reason))
        case "route":
            if isShielded { setShield(false) }
        case "notice":
            show(notice: Self.noticeText(for: reason))
        default:
            break // "reelEnded", "error": derzeit nur für den Webinspektor relevant
        }
    }
}

/// Verhindert den Retain-Cycle WKUserContentController → Handler → WebView.
final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

enum UserAgent {
    /// Instagram liefert die volle mobile Web-Version nur an Safari-ähnliche User-Agents.
    /// WKWebView setzt "Mozilla/5.0 (iPhone; …) AppleWebKit/… (KHTML, like Gecko)" selbst;
    /// hier wird nur der Safari-Teil ergänzt.
    static var safariSuffix: String {
        let major = UIDevice.current.systemVersion.split(separator: ".").first.map(String.init) ?? "18"
        return "Version/\(major).0 Mobile/15E148 Safari/604.1"
    }
}
