import SwiftUI

@main
struct CloakApp: App {
    @StateObject private var cloak = CloakEngine()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(cloak)
                .preferredColorScheme(.dark)
                .tint(Color(red: 0.51, green: 0.55, blue: 0.97))
        }
        .onChange(of: phase) { p in
            // leaving the app: take the video off Cloak's own screen so it keeps playing on the TV
            cloak.showVideo = p == .active
            if p == .active { cloak.refreshRoute() }
        }
    }
}
