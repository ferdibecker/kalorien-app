import Foundation

/// Einstellungen des Reel-Schutzes. Sie liegen in den iOS-Einstellungen
/// (Einstellungen → Apps → Reelfrei), damit die Instagram-Oberfläche unverändert bleibt.
struct GuardSettings: Codable, Equatable {
    var hideAllFeedReels: Bool
    var hideSuggestedPosts: Bool
    var hideExploreGrid: Bool
    var allowProfileReelsTab: Bool
    var allowSingleReelsOutsideDM: Bool
    var returnAfterReelEnds: Bool

    enum Key {
        static let hideAllFeedReels = "hideAllFeedReels"
        static let hideSuggestedPosts = "hideSuggestedPosts"
        static let hideExploreGrid = "hideExploreGrid"
        static let allowProfileReelsTab = "allowProfileReelsTab"
        static let allowSingleReelsOutsideDM = "allowSingleReelsOutsideDM"
        static let returnAfterReelEnds = "returnAfterReelEnds"
        /// Aktions-Schalter: beim nächsten Öffnen abmelden und alle Website-Daten löschen.
        static let resetWebsiteData = "resetWebsiteData"
    }

    static let defaults = GuardSettings(
        hideAllFeedReels: false,
        hideSuggestedPosts: false,
        hideExploreGrid: false,
        allowProfileReelsTab: false,
        allowSingleReelsOutsideDM: false,
        returnAfterReelEnds: true
    )

    /// Settings.bundle-Standardwerte werden von iOS nicht automatisch übernommen.
    static func registerDefaults(in store: UserDefaults = .standard) {
        store.register(defaults: [
            Key.hideAllFeedReels: defaults.hideAllFeedReels,
            Key.hideSuggestedPosts: defaults.hideSuggestedPosts,
            Key.hideExploreGrid: defaults.hideExploreGrid,
            Key.allowProfileReelsTab: defaults.allowProfileReelsTab,
            Key.allowSingleReelsOutsideDM: defaults.allowSingleReelsOutsideDM,
            Key.returnAfterReelEnds: defaults.returnAfterReelEnds,
            Key.resetWebsiteData: false,
        ])
    }

    static func load(from store: UserDefaults = .standard) -> GuardSettings {
        GuardSettings(
            hideAllFeedReels: store.bool(forKey: Key.hideAllFeedReels),
            hideSuggestedPosts: store.bool(forKey: Key.hideSuggestedPosts),
            hideExploreGrid: store.bool(forKey: Key.hideExploreGrid),
            allowProfileReelsTab: store.bool(forKey: Key.allowProfileReelsTab),
            allowSingleReelsOutsideDM: store.bool(forKey: Key.allowSingleReelsOutsideDM),
            returnAfterReelEnds: store.bool(forKey: Key.returnAfterReelEnds)
        )
    }

    /// JavaScript, das vor reelguard.js läuft und die Konfiguration bereitstellt.
    func configScript() -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let json = (try? encoder.encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        return "window.__REELFREI_CONFIG = Object.freeze(\(json));"
    }
}
