import Foundation
import UIKit
import StoreKit
import Capacitor

/// Mensalidade da empresa comprada dentro da app (In-App Purchase, StoreKit 2).
///
/// O site (subscrever.html, em modo app) usa este módulo como `Capacitor.Plugins.Compras`:
///   produtos({ids})        → preços e nomes como a App Store os mostra
///   comprar({id, conta})   → abre a folha de compra da Apple; `conta` = id da conta da Feira Comercial,
///                            guardado na compra (appAccountToken) para o servidor saber de quem é
///   terminar({transacao})  → fecha a transação depois de o servidor a confirmar (função compras-loja)
///   restaurar()            → sincroniza com a App Store e devolve as subscrições em vigor
///   gerir()                → abre a gestão de subscrições da Apple (cancelar, mudar de plano)
/// Evento "transacao": renovações e compras aprovadas mais tarde (ex.: "Pedir para comprar").
@objc(ComprasPlugin)
public class ComprasPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ComprasPlugin"
    public let jsName = "Compras"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "produtos", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "comprar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "terminar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restaurar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gerir", returnType: CAPPluginReturnPromise),
    ]

    private var escuta: Task<Void, Never>?

    override public func load() {
        // transações que chegam fora de uma compra (renovações, compras aprovadas mais tarde)
        escuta = Task.detached { [weak self] in
            for await resultado in Transaction.updates {
                guard case .verified(let t) = resultado else { continue }
                self?.notifyListeners("transacao", data: ComprasPlugin.dados(t), retainUntilConsumed: true)
            }
        }
    }

    deinit { escuta?.cancel() }

    static func dados(_ t: Transaction) -> [String: Any] {
        var d: [String: Any] = [
            "transacao": String(t.id),
            "original": String(t.originalID),
            "produto": t.productID,
        ]
        if let e = t.expirationDate { d["expira"] = ISO8601DateFormatter().string(from: e) }
        if t.revocationDate != nil { d["revogada"] = true }
        return d
    }

    @objc func produtos(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let lista = try await Product.products(for: ids)
                call.resolve(["produtos": lista.map { p -> [String: Any] in
                    var d: [String: Any] = ["id": p.id, "titulo": p.displayName, "descricao": p.description, "preco": p.displayPrice]
                    if let s = p.subscription {
                        d["periodo"] = s.subscriptionPeriod.value
                        d["unidade"] = String(describing: s.subscriptionPeriod.unit)
                    }
                    return d
                }])
            } catch {
                call.reject("Não foi possível obter os produtos da App Store.", nil, error)
            }
        }
    }

    @objc func comprar(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Falta o produto."); return }
        guard let conta = call.getString("conta").flatMap(UUID.init(uuidString:)) else { call.reject("Falta a conta."); return }
        Task {
            do {
                guard let produto = try await Product.products(for: [id]).first else {
                    call.reject("Produto indisponível na App Store."); return
                }
                let resultado = try await produto.purchase(options: [.appAccountToken(conta)])
                switch resultado {
                case .success(let verificacao):
                    guard case .verified(let t) = verificacao else {
                        call.reject("A App Store não conseguiu confirmar esta compra."); return
                    }
                    var d = ComprasPlugin.dados(t)
                    d["estado"] = "comprado"
                    call.resolve(d)
                case .userCancelled:
                    call.resolve(["estado": "cancelado"])
                case .pending:
                    call.resolve(["estado": "pendente"])
                @unknown default:
                    call.resolve(["estado": "desconhecido"])
                }
            } catch {
                call.reject("A compra não foi concluída.", nil, error)
            }
        }
    }

    @objc func terminar(_ call: CAPPluginCall) {
        guard let txt = call.getString("transacao"), let id = UInt64(txt) else { call.reject("Falta a transação."); return }
        Task {
            for await resultado in Transaction.unfinished {
                if case .verified(let t) = resultado, t.id == id { await t.finish() }
            }
            call.resolve()
        }
    }

    @objc func restaurar(_ call: CAPPluginCall) {
        Task {
            try? await AppStore.sync()
            var lista: [[String: Any]] = []
            for await resultado in Transaction.currentEntitlements {
                if case .verified(let t) = resultado, t.productType == .autoRenewable { lista.append(ComprasPlugin.dados(t)) }
            }
            call.resolve(["transacoes": lista])
        }
    }

    @objc func gerir(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let cena = UIApplication.shared.connectedScenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
                    ?? UIApplication.shared.connectedScenes.first as? UIWindowScene else {
                call.reject("Sem ecrã ativo."); return
            }
            do {
                try await AppStore.showManageSubscriptions(in: cena)
                call.resolve()
            } catch {
                call.reject("Não foi possível abrir as subscrições.", nil, error)
            }
        }
    }
}
