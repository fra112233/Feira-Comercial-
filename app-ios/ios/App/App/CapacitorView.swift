import SwiftUI
import UIKit
import WebKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FeiraBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Ecrã principal da app: o site da Feira Comercial com gestos nativos do iPhone.
/// - deslizar do canto esquerdo para voltar à página anterior
/// - puxar para baixo para atualizar (só nas páginas de lista; não no chat, vídeos e Lives,
///   onde o gesto de deslizar é usado pela própria página)
class FeiraBridgeViewController: CAPBridgeViewController {
    private var observadorUrl: NSKeyValueObservation?
    private var observadorAtalho: NSObjectProtocol?
    private let atualizar = UIRefreshControl()
    private let semAtualizar = ["mensagen", "videos", "live", "admin", "pagar", "mensalidade"]

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        // mensalidade comprada dentro da app (App Store): ver ComprasPlugin.swift
        bridge?.registerPluginInstance(ComprasPlugin())
        guard let web = webView else { return }
        web.allowsBackForwardNavigationGestures = true
        web.scrollView.backgroundColor = UIColor(red: 11 / 255, green: 11 / 255, blue: 12 / 255, alpha: 1)

        atualizar.tintColor = UIColor(red: 243 / 255, green: 198 / 255, blue: 78 / 255, alpha: 1)
        atualizar.addTarget(self, action: #selector(recarregar), for: .valueChanged)
        web.scrollView.refreshControl = atualizar

        // atalhos do ícone da app (ver SceneDelegate.swift): abrir a página escolhida
        observadorAtalho = NotificationCenter.default.addObserver(forName: AtalhosApp.abrir, object: nil, queue: .main) { [weak self] nota in
            if let url = nota.object as? URL { self?.webView?.load(URLRequest(url: url)) }
        }
        if let url = AtalhosApp.pendente {
            AtalhosApp.pendente = nil
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in self?.webView?.load(URLRequest(url: url)) }
        }

        observadorUrl = web.observe(\.url, options: [.new]) { [weak self] web, _ in
            guard let self = self else { return }
            let caminho = web.url?.path.lowercased() ?? ""
            let permitir = !self.semAtualizar.contains { caminho.contains($0) }
            DispatchQueue.main.async {
                web.scrollView.refreshControl = permitir ? self.atualizar : nil
            }
        }
    }

    @objc private func recarregar() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        webView?.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
            self?.atualizar.endRefreshing()
        }
    }

    deinit {
        observadorUrl?.invalidate()
        if let o = observadorAtalho { NotificationCenter.default.removeObserver(o) }
    }
}
