import AVFoundation
import SwiftUI

@main
struct ReelfreiApp: App {
    init() {
        GuardSettings.registerDefaults()
        // Ton von Reels/Stories auch bei aktiviertem Stummschalter abspielen (wie bei Video-Apps üblich).
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
