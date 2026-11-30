# Publicação Android do Docente em Dia

O aplicativo Android abre a PWA em uma Trusted Web Activity. O pacote escolhido é `br.com.docenteemdia.app` e o destino é `https://docente-em-dia.vercel.app/app.html`. Confirme o identificador antes do primeiro envio à loja, pois ele passa a identificar o aplicativo e suas atualizações.

## 1. Build e assinatura

O fluxo **Android release files** do GitHub Actions é disparado por cada push em `main`, tag `v*` ou execução manual. Cada execução usa um `versionCode` crescente baseado no número do workflow. Preserve esse fluxo e o mesmo identificador de pacote. Se já houver AABs enviados por fora, configure `PLAY_VERSION_OFFSET` para que o próximo código fique acima do maior publicado. Para gerar um novo código, inicie uma nova execução em vez de reexecutar a anterior.

No repositório, em **Settings → Secrets and variables → Actions**, configure os segredos:

- `PLAY_KEYSTORE_BASE64` — conteúdo em Base64 do keystore da chave de upload.
- `PLAY_KEYSTORE_PASSWORD` — senha do keystore.
- `PLAY_KEY_ALIAS` — alias da chave.
- `PLAY_KEY_PASSWORD` — senha da chave.

Guarde a chave de upload com segurança e mantenha uma cópia de recuperação. O workflow gera um AAB marcado como sem assinatura quando os segredos não estão presentes. Depois de configurados, gere uma nova execução e baixe o AAB assinado em **Actions → execução → Artifacts**.

Para compilar localmente, instale JDK 17, Gradle 8.13, SDK Android 36 e Build Tools 35.0.0. Configure `ANDROID_HOME` e rode, na raiz:

```bash
gradle -p android bundleRelease -PplayVersionCode=1 -PplayVersionName=1.0.0
```

O AAB fica em `android/app/build/outputs/bundle/release/app-release.aab`. Para assinar localmente, configure `PLAY_KEYSTORE_PATH` e as três variáveis da chave usadas no Gradle. O caminho do keystore deve ser absoluto.

## 2. Criar o aplicativo e vincular o domínio

1. No Google Play Console, crie **Docente em Dia** com idioma **Português do Brasil** e confirme o identificador definitivo.
2. Ative o Play App Signing e use a chave de upload para assinar o AAB, conforme solicitado pelo Console.
3. Em **Integridade do app**, copie o SHA-256 do **certificado de assinatura do aplicativo**, e não o da chave de upload.
4. Configure `PLAY_CERT_SHA256` nas variáveis do GitHub. A próxima execução incluirá `assetlinks.json`. Publique esse arquivo em `dist/.well-known/assetlinks.json` na Vercel. Também é possível gerá-lo localmente com:

   ```bash
   node android/play-store/digital-asset-links.mjs dist/.well-known/assetlinks.json "$PLAY_CERT_SHA256"
   ```

5. Confirme resposta HTTP 200, conteúdo JSON e ausência de redirecionamentos em `https://docente-em-dia.vercel.app/.well-known/assetlinks.json`. Instale uma versão distribuída pelo Play e verifique a abertura em tela cheia.

## 3. Ficha, políticas e testes

- Use a ficha em `FICHA-PT-BR.md` e as artes fornecidas. Capture no Android telas reais do app com dados de demonstração.
- Preencha classificação indicativa, público-alvo, declaração de anúncios, segurança dos dados e acesso para análise. Se o revisor precisar entrar, forneça pelo Console uma conta de demonstração com acesso aos recursos.
- Antes de enviar para revisão, publique uma política de privacidade que corresponda à coleta de usuário, e-mail, dados acadêmicos e sincronização na Netlify. Implemente e teste a solicitação de exclusão da conta e de dados dentro do app e na web, e informe a URL ao Console.
- Resolva o fluxo de pagamentos para a distribuição Android antes de enviar. O site atual pode apresentar checkouts externos para planos digitais. Verifique a aplicação da política da Play aos países escolhidos e implemente o faturamento exigido ou o fluxo permitido para a distribuição planejada.
- Use **Teste interno** para verificar instalação por Play, login, cadastro, navegação, câmera, envio de foto, impressão e links externos. A disponibilidade do Gemini Nano para desktop não está incluída na descrição da loja.
- Para contas pessoais criadas após 13 de novembro de 2023, confira a exigência aplicável de teste fechado com pelo menos 12 participantes inscritos por 14 dias consecutivos antes de solicitar acesso à produção.
- Depois de completar as declarações e os testes, carregue o AAB assinado na faixa apropriada, adicione notas em pt-BR e solicite revisão. O workflow prepara arquivos. A submissão e o lançamento são feitos no Play Console.

Referências oficiais: [API de destino](https://support.google.com/googleplay/android-developer/answer/11926878), [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start), [testes para contas pessoais](https://support.google.com/googleplay/android-developer/answer/14151465), [exclusão de conta](https://support.google.com/googleplay/android-developer/answer/13327111), [pagamentos](https://support.google.com/googleplay/android-developer/answer/10281818).
