import UIKit
import UserNotifications

// SwiftUI é dono da janela. Este "scene delegate" só trata de coisas que o SwiftUI não mostra:
// - atalhos do ícone da app (tocar e manter o ícone no ecrã principal)
// - limpar o número vermelho do ícone quando a pessoa abre a app
// Não implementa scene(_:openURLContexts:), para não tirar a entrega dos links ao App.swift (.onOpenURL).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // app fechada e aberta por um atalho do ícone: abre essa página assim que o site carregar
        if let atalho = connectionOptions.shortcutItem {
            AtalhosApp.pendente = AtalhosApp.endereco(atalho.type)
        }
    }

    // app já aberta (em segundo plano) e escolhido um atalho do ícone
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        guard let url = AtalhosApp.endereco(shortcutItem.type) else { completionHandler(false); return }
        NotificationCenter.default.post(name: AtalhosApp.abrir, object: url)
        completionHandler(true)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        // a pessoa abriu a app: o número no ícone deixa de fazer sentido (os avisos vê-os lá dentro)
        UNUserNotificationCenter.current().setBadgeCount(0) { _ in }
        AtalhosApp.instalar()
    }
}

/// Atalhos que aparecem ao tocar e manter o ícone da Feira Comercial.
enum AtalhosApp {
    static let abrir = Notification.Name("FeiraAbrirAtalho")
    static var pendente: URL?

    private static let base = "https://www.feira-comercial.com/"
    private static let paginas: [(tipo: String, pagina: String, pt: String, en: String, icone: String)] = [
        ("mensagens", "mensagen.html", "Mensagens", "Messages", "bubble.left.and.bubble.right"),
        ("produtos", "produtos.html", "Procurar produtos", "Search products", "magnifyingglass"),
        ("verificar", "verificar-numero.html", "Verificar um número", "Check a number", "checkmark.shield"),
    ]

    static func endereco(_ tipo: String) -> URL? {
        guard let p = paginas.first(where: { "com.feiracomercial.app." + $0.tipo == tipo }) else { return nil }
        return URL(string: base + p.pagina + "?fc_app=ios")
    }

    /// Os atalhos ficam no idioma do iPhone (português ou inglês).
    static func instalar() {
        let ingles = !(Locale.preferredLanguages.first ?? "pt").lowercased().hasPrefix("pt")
        UIApplication.shared.shortcutItems = paginas.map {
            UIApplicationShortcutItem(type: "com.feiracomercial.app." + $0.tipo,
                                      localizedTitle: ingles ? $0.en : $0.pt,
                                      localizedSubtitle: nil,
                                      icon: UIApplicationShortcutIcon(systemImageName: $0.icone),
                                      userInfo: nil)
        }
    }
}
