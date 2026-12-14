import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // O site fica dentro da zona segura do ecrã (não passa por baixo da hora/bateria
            // nem da barra inferior); essas faixas mostram o fundo escuro da Feira Comercial.
            CapacitorView()
                .background(Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255).ignoresSafeArea())
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
