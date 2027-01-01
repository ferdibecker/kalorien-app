import SwiftUI
import WebKit

/// Bewusst minimal: die Oberfläche ist Instagrams eigene mobile Website.
/// Die App legt nur ein Schild (während einer Umleitung) und kurze Hinweise darüber.
struct ContentView: View {
    @StateObject private var browser = BrowserController()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack(alignment: .bottom) {
            Color(.systemBackground).ignoresSafeArea()

            WebViewContainer(webView: browser.webView)

            if browser.isShielded {
                ShieldView()
                    .transition(.opacity)
            }

            if let error = browser.loadError {
                ErrorView(message: error) { browser.reload() }
            }

            if let notice = browser.notice {
                NoticeToast(text: notice)
                    .padding(.bottom, 76) // über Instagrams unterer Navigationsleiste
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.18), value: browser.isShielded)
        .animation(.easeInOut(duration: 0.22), value: browser.notice)
        .onChange(of: scenePhase) { phase in
            if phase == .active { browser.applySettingsIfChanged() }
        }
    }
}

struct WebViewContainer: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// Verdeckt den kurzen Moment, in dem Instagram bereits zum Reels-Feed wechseln wollte.
struct ShieldView: View {
    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()
            VStack(spacing: 12) {
                Image(systemName: "hand.raised")
                    .font(.system(size: 34, weight: .regular))
                    .foregroundStyle(.secondary)
                Text("Reels-Feed deaktiviert")
                    .font(.headline)
                ProgressView()
            }
        }
    }
}

struct NoticeToast: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.subheadline)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.regularMaterial, in: Capsule())
            .padding(.horizontal, 24)
            .accessibilityAddTraits(.isStaticText)
    }
}

struct ErrorView: View {
    let message: String
    let retry: () -> Void
    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()
            VStack(spacing: 14) {
                Image(systemName: "wifi.exclamationmark")
                    .font(.system(size: 34))
                    .foregroundStyle(.secondary)
                Text("Instagram konnte nicht geladen werden")
                    .font(.headline)
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                Button("Erneut versuchen", action: retry)
                    .buttonStyle(.borderedProminent)
            }
            .padding(32)
        }
    }
}
