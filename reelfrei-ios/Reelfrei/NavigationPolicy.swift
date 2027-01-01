import Foundation

/// Native Navigationsregeln für vollständige Seitenladungen im WKWebView.
///
/// Instagram ist eine Single-Page-App: die meisten Seitenwechsel passieren per
/// `history.pushState` und erreichen den `WKNavigationDelegate` gar nicht. Diese laufen
/// durch `reelguard.js`. Hier wird nur geregelt, was nativ sicher entscheidbar ist:
///  * welche Hosts in der App geladen werden (Instagram + Meta-Login),
///  * welche Links extern (Safari-Ansicht) geöffnet werden,
///  * dass der Reels-Feed nie per Vollnavigation geladen wird,
///  * dass `instagram://`-Links die Original-App nicht öffnen.
enum NavigationPolicy {
    enum Decision: Equatable {
        case allowInApp
        case openExternally(URL)
        case openSystem(URL)      // mailto:, tel:, sms:
        case blockReelsFeed
        case cancel
    }

    static let home = URL(string: "https://www.instagram.com/")!

    /// Unterpfade von /reels/, die Feeds sind (Spiegel der Liste in reelguard.js).
    static let reelsFeedSegments: Set<String> = [
        "audio", "tags", "explore", "effect", "effects", "topics", "trending",
        "remix", "templates", "create", "drafts", "for_you", "following",
    ]

    static func decide(url: URL, isMainFrame: Bool) -> Decision {
        guard let scheme = url.scheme?.lowercased() else { return .cancel }
        switch scheme {
        case "about", "blob", "data":
            return .allowInApp
        case "http", "https":
            break
        case "mailto", "tel", "sms":
            return .openSystem(url)
        default:
            // instagram://, itms-apps:// usw.: keine Weiterleitung in die Original-App oder den App Store
            return .cancel
        }

        guard let host = url.host?.lowercased() else { return .cancel }

        // Unterframes (z. B. Captcha/Login-Helfer) nicht anfassen.
        if !isMainFrame { return .allowInApp }

        if isInstagramHost(host) {
            if host == "l.instagram.com" {
                // Instagrams Weiterleitung für externe Links: Ziel direkt extern öffnen.
                if let target = linkShimTarget(url) { return .openExternally(target) }
                return .allowInApp
            }
            if isReelsFeedPath(url.path) { return .blockReelsFeed }
            return .allowInApp
        }

        if isMetaLoginHost(host) { return .allowInApp }

        return .openExternally(url)
    }

    static func isInstagramHost(_ host: String?) -> Bool {
        guard let host = host?.lowercased() else { return false }
        return host == "instagram.com" || host.hasSuffix(".instagram.com")
    }

    /// "Mit Facebook anmelden" und Meta-Kontenübersicht laufen über diese Domains.
    static func isMetaLoginHost(_ host: String) -> Bool {
        let allowed = ["facebook.com", "meta.com"]
        return allowed.contains { host == $0 || host.hasSuffix("." + $0) }
    }

    static func isReelsFeedPath(_ path: String) -> Bool {
        let segments = path.split(separator: "/").map(String.init)
        guard let first = segments.first?.lowercased() else { return false }
        switch first {
        case "reels":
            guard segments.count >= 2 else { return true }
            let second = segments[1]
            return reelsFeedSegments.contains(second.lowercased()) || !isCode(second)
        case "reel", "tv":
            return segments.count < 2 || !isCode(segments[1])
        default:
            return false
        }
    }

    static func isCode(_ s: String) -> Bool {
        s.count >= 5 && s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") }
    }

    static func linkShimTarget(_ url: URL) -> URL? {
        guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let raw = items.first(where: { $0.name == "u" })?.value,
              let target = URL(string: raw),
              let scheme = target.scheme?.lowercased(), scheme == "https" || scheme == "http"
        else { return nil }
        return target
    }
}
