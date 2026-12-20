package com.feiracomercial.app;

import com.google.androidbrowserhelper.playbilling.digitalgoods.DigitalGoodsRequestHandler;

/**
 * Serviço que o Chrome usa para falar com a app: notificações do site e, desde as compras na app,
 * a Digital Goods API (preços e compras da Google Play para a mensalidade das empresas).
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
    @Override
    public void onCreate() {
        super.onCreate();
        registerExtraCommandHandler(new DigitalGoodsRequestHandler(getApplicationContext()));
    }
}
