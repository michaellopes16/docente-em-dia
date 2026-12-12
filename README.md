# Docente em Dia

Aplicativo web para planejar aulas, acompanhar orientações e projetos, registrar notas e montar provas com cartão-resposta corrigido pela câmera ou por foto.

[Aplicativo publicado](https://docente-em-dia.netlify.app)

## Arquitetura

| Camada | Arquivos | Responsabilidade |
| --- | --- | --- |
| Interface web | `dist/index.html`, `dist/style.css`, `dist/app.js` | Navegação, calendário, disciplinas, orientações, projetos e notas. A interface usa JavaScript com módulos ES. |
| Avaliações | `src/exams.js`, `src/exam-model.js` | Banco de questões, montagem de provas, impressão, pontuação e versionamento do cartão-resposta. |
| Editor de questões | `src/question-format.js` | Formatação visual, conversão de questões antigas em Markdown, sanitização do HTML com DOMPurify e equações em MathML com KaTeX. |
| Cartão-resposta | `src/answer-sheet.js` | Desenha o cartão em Canvas, identifica a versão pelo QR Code e lê as bolhas usando a geometria do cartão. |
| Conta no navegador | `dist/account.js` | Cadastro, login, logout e sincronização com a função de conta. |
| API e persistência | `netlify/functions/account.mjs` | Sessões, validação de origem e gravação dos dados por conta usando Netlify Blobs. |
| Publicação e PWA | `netlify.toml`, `dist/sw.js`, `dist/app.webmanifest` | Configuração de build e funções, manifesto instalável e cache dos arquivos da interface. |

No build, o esbuild gera `dist/exams.js` a partir de `src/exams.js`. Altere o módulo em `src/` e regenere o bundle. Os demais arquivos da interface em `dist/` são fontes editadas diretamente.

### Autenticação e armazenamento

A função `/.netlify/functions/account` registra usuários com nome de usuário e senha. As senhas são derivadas com scrypt e sal individual. O navegador recebe um cookie de sessão com atributos `HttpOnly`, `Secure` e `SameSite=Lax`. A API lê e grava os dados usando a identidade da sessão, e controla gravações concorrentes com ETags.

| Requisição | Operação |
| --- | --- |
| `POST ?action=register` | Cria conta e inicia sessão. |
| `POST ?action=login` | Valida as credenciais e inicia sessão. |
| `POST ?action=logout` | Encerra a sessão. |
| `GET` | Recupera a conta, o espaço de trabalho e a revisão corrente. |
| `PUT` | Grava o espaço de trabalho se a revisão enviada ainda for a atual. |

### Fluxo da prova

1. O professor cadastra questões na disciplina e monta uma prova com as questões selecionadas.
2. O editor imprime a prova com a logo opcional e o cartão-resposta no cabeçalho ou no final. O QR do cartão identifica a prova e a versão.
3. A leitura decodifica o QR com jsQR, alinha a imagem e mede as marcas em cada bolha. Respostas em branco ou duvidosas ficam disponíveis para revisão.
4. Alterações no banco atualizam as provas vinculadas. Se a ordem, o número de alternativas ou a resposta correta mudar, o sistema preserva a referência usada para corrigir cartões de versões anteriores.

## Como rodar localmente

1. Instale **Git** e **Node.js 24** com npm.
2. Abra o repositório no GitHub, copie o endereço HTTPS no botão **Code** e rode `git clone <URL-DO-REPOSITORIO>`. Depois entre na pasta:

   ```bash
   cd docente-em-dia
   npm ci
   ```

3. Gere o bundle das avaliações:

   ```bash
   npm run build
   ```

4. Inicie a interface e a função de conta com o Netlify Dev:

   ```bash
   npx netlify-cli dev --offline --dir dist --port 8888 --no-open
   ```

5. Abra [http://localhost:8888](http://localhost:8888). Use **Criar uma conta** com dados fictícios e uma senha de pelo menos 8 caracteres. O ambiente local usa armazenamento de desenvolvimento.
6. Cadastre uma disciplina, adicione questões em **Provas → Banco de questões** e monte uma prova. Edite **Cabeçalho e instruções** para selecionar a logo e a posição do cartão. Use **Imprimir prova** e confira a leitura em **Corrigir com QR**.

## Como implementar e validar mudanças

1. Identifique no quadro de arquitetura o módulo responsável. Para alterações em avaliações, edite `src/`; para autenticação, verifique `dist/account.js` e `netlify/functions/account.mjs`.
2. Rode `npm run build` após alterações em `src/`. Reinicie o Netlify Dev se alterar a configuração ou as funções.
3. Teste o fluxo alterado no navegador. Para impressão, confira a prévia e o PDF gerado. Para correção, teste um cartão completo com uma resposta certa, uma errada, uma em branco e uma marcação dupla.
4. Se modificar arquivos da interface que entram no cache offline, atualize o identificador do cache em `dist/sw.js`. Inclua o bundle atualizado no commit quando alterar `src/`.

## Como publicar na Netlify

1. Na Netlify, importe o repositório pelo GitHub ou abra um projeto existente em sua equipe. O arquivo `netlify.toml` define o comando `npm run build`, a pasta pública `dist` e as funções em `netlify/functions`.
2. Se usar a CLI, faça login e vincule a pasta ao projeto antes de publicar:

   ```bash
   npx netlify-cli login
   npx netlify-cli link
   npx netlify-cli deploy --prod
   ```

3. Abra o endereço de produção e verifique cadastro, login e persistência dos dados. Para disponibilizar a entrada do aplicativo a outros professores, configure a visibilidade do projeto na Netlify como pública. O aplicativo exige sua própria sessão para acessar o espaço de trabalho.

O uso da câmera depende da permissão do navegador. A opção de enviar uma foto permanece disponível no leitor do cartão-resposta.

### Variações da mesma prova

Em **Provas**, use **Gerar variação** na prova original. Cada clique cria outra prova com as questões e alternativas embaralhadas e recalcula as letras corretas. Use o cartão-resposta e o gabarito da variação correspondente ao imprimir e corrigir. A variação tem seu próprio QR Code e continua vinculada às questões do banco.

### Planos e administração de contas

A página de planos exibe mensal, anual e teste de 30 dias. A gratuidade integral só aparece na administração. Essa versão usa códigos de acesso e não efetua cobranças.

Defina `DOCENTE_ADMIN_USERNAME` nas variáveis de ambiente da Netlify (escopo Functions) com o nome de uma conta já criada e controlada pelo administrador. Publique novamente. A página **Administração** aparece apenas com a sessão dessa conta. Nela é possível suspender ou reativar contas, gerar códigos de uso único e revogá-los antes do resgate. Copie o código completo ao gerar, pois depois a tela mostra apenas o sufixo. Os códigos são armazenados como hashes.

Os resgates mensal e anual acrescentam 30 e 365 dias, respectivamente. O teste concede 30 dias uma vez por conta. A gratuidade administrativa não expira. Contas criadas antes da configuração da administração conservam o acesso existente. No cadastro, o professor informa usuário, e-mail e senha (mínimo de 8 caracteres), confirma a senha e pode inserir um código. Se deixar o código em branco, recebe automaticamente 30 dias de teste.

### Tipos de questão

O banco aceita múltipla escolha, verdadeiro ou falso, questões abertas, associação de pares e ordenação. Para associação, digite um par por linha, com `|` entre os termos. Para ordenação, digite os itens na ordem esperada, um por linha. Na impressão, a prova apresenta a coluna direita ou a sequência fora da ordem correta. O gabarito mostra a referência para correção manual. O cartão-resposta inclui apenas as questões objetivas e conserva a numeração original da prova.

### Landing page, planos e IA

A rota `/` apresenta o produto e os planos. O aplicativo está em `/app.html`. Use `/app.html?cadastro=1` para abrir diretamente o cadastro e `/app.html#plano` para abrir os planos na área logada. Links antigos com rota de aplicativo na raiz são redirecionados.

Em **Administração → Links de pagamento**, salve uma URL HTTPS para cada plano. As duas páginas consultam o mesmo cadastro e encaminham ao checkout externo. O mensal custa R$ 5,90 e o anual custa R$ 49,90. A publicação do link não confirma pagamento nem libera acesso automaticamente. O administrador continua emitindo códigos de acesso.

A IA gera ideias para aulas e rascunhos de múltipla escolha em **Provas → Banco de questões → Gerar questão com IA**. O professor revisa antes de salvar. A aplicação usa GPT-OSS 20B via GroqCloud no servidor, com sessão ativa e limite por conta. Os prompts incluem assunto, disciplina e, conforme o recurso, dificuldade ou objetivos da aula. Evite incluir dados de estudantes nesses campos.

Crie uma chave no [painel do GroqCloud](https://console.groq.com/keys) e configure `DOCENTE_GROQ_API_KEY` nas variáveis de ambiente do servidor. Na Vercel, configure no ambiente Preview para validar. Na Netlify, configure a mesma chave separadamente, com escopo **Functions** e contexto **Production** para o site em produção. Após a configuração, faça um novo deploy. A chave permanece no servidor e o limite gratuito depende da organização no GroqCloud.

## Android e Google Play

O projeto Android está em `android/`. Consulte o [guia de publicação](android/play-store/PUBLICACAO.md) e a [ficha em português](android/play-store/FICHA-PT-BR.md). O workflow Android gera o AAB e reúne os arquivos da loja a cada atualização da branch principal ou tag de versão.

### Validação na Vercel

Importe este repositório como projeto de validação na Vercel. O `vercel.json` prepara uma cópia independente da interface em `.vercel-preview/`, bloqueia indexação e permite câmera na mesma origem. O aplicativo usa dados de demonstração e armazena as alterações no navegador. Esse ambiente é adequado para montar, imprimir e testar cartões com dados fictícios, sem compartilhar contas, dados de estudantes ou checkouts da Netlify.

A Netlify continua sendo o ambiente final com autenticação e persistência. Gere cartões novos para testar o layout compacto. Os cartões anteriores continuam disponíveis no ambiente onde a prova correspondente estiver cadastrada.

## Lembretes de aula

Abra **Agenda → Lembretes → Ativar neste aparelho** e permita notificações.
O aviso push chega na véspera, inclusive com o app fechado. No iPhone, abra
o app pelo ícone instalado na Tela de Início para ativar essa opção.

Na Netlify, configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`
no escopo Functions e no contexto Production. Gere as chaves localmente com
`npx web-push generate-vapid-keys` e marque a chave privada como segredo.
Use um contato técnico em `VAPID_SUBJECT`, no formato `mailto:`. Republique
depois de configurar os valores e mantenha as chaves estáveis entre deploys.
O primeiro envio roda às 9h de Brasília e a função volta a verificar a cada
hora até as 16h. Cada aparelho recebe no máximo um lembrete bem-sucedido por
dia. A função consulta as aulas no momento do envio e lê o mesmo armazenamento
da API de contas.

## Aplicativo na Vercel e armazenamento

A versão de produção usa https://docente-em-dia.vercel.app. O frontend e a rota de API intermediária rodam na Vercel. A rota encaminha as chamadas ao serviço de contas da Netlify. As contas e os dados acadêmicos salvos pelo usuário autenticado continuam no Netlify Blobs, no armazenamento `docente-v1`, com o espaço de trabalho separado por conta. A URL de validação usa dados locais por navegador, em `localStorage`, e esses dados ficam separados da conta de produção.

## Migração do armazenamento para Neon

A Netlify hospeda o site e executa a API. O backend usa Neon Postgres quando
`DOCENTE_STORAGE=neon` e `DATABASE_URL` está configurada. O esquema inicial
preserva o formato dos dados em JSONB e usa revisões para impedir gravações
concorrentes de sobrescrever alterações. Contas, planos, códigos e dados das
turmas são copiados. Sessões e contadores temporários são recriados.

1. Crie um banco de destino vazio no Neon. Use uma branch separada para validar
   a aplicação com dados fictícios antes de tocar na produção.
2. Publique o código na Netlify com o armazenamento atual. Defina
   `DOCENTE_MAINTENANCE=1` para as funções de produção e republique. Verifique
   que a URL original da API devolve HTTP 503 com `Retry-After: 120`. Aguarde
   as requisições do deploy anterior encerrarem antes da cópia.
3. Em um terminal com acesso autorizado, carregue `DATABASE_URL`,
   `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` e `NETLIFY_SITE_URL` como variáveis de
   ambiente. Use a URL original da Netlify e um destino exclusivo para esta cópia.
   Execute `node scripts/migrate-neon.mjs`. O script inicializa a tabela, confere
   os registros copiados e pode retomar uma cópia interrompida. Uma divergência
   interrompe o procedimento para análise.
4. Configure `DATABASE_URL` para as funções de produção. Defina
   `DOCENTE_STORAGE=neon`, remova `DOCENTE_MAINTENANCE` e republique. Teste
   login, acesso aos planos, agenda e gravação de notas com uma conta de teste.
   Os usuários existentes voltam a entrar com as mesmas senhas.
5. Preserve os Blobs como cópia da origem. Se o Neon já recebeu novas
   gravações, reconcilie essas alterações antes de reverter para os Blobs.

Guarde as credenciais apenas em um gerenciador de segredos ou nas variáveis
privadas do deploy. Os dados do ambiente de validação que estavam em
`localStorage` pertencem ao navegador e ficam fora da cópia das contas.

## Pagamentos automáticos em sandbox

A função `billing-webhook` aceita confirmações do Asaas Sandbox em um **projeto
Netlify separado**. Ela consulta novamente a cobrança, valida seu valor e
vínculo com a assinatura e envia um e-mail de teste pelo Resend. O código é
resgatado com o mesmo e-mail do pagamento. Renovações de uma assinatura já
vinculada estendem o acesso. A função de teste fica desativada no site oficial.

No projeto isolado, use Netlify Blobs e configure as variáveis abaixo no escopo
Functions. Guarde os valores confidenciais como segredos do deploy.

| Variável | Valor |
| --- | --- |
| `DOCENTE_BILLING_MODE` | `sandbox` |
| `BILLING_SANDBOX_SITE_ID` | ID do projeto Netlify separado |
| `BILLING_APP_URL` | URL HTTPS do aplicativo de teste |
| `ASAAS_SANDBOX_API_KEY` | Chave de API do ambiente de teste |
| `ASAAS_SANDBOX_WEBHOOK_TOKEN` | Segredo escolhido para o webhook do Asaas |
| `ASAAS_SANDBOX_MONTHLY_LINK` | ID do link recorrente mensal em teste |
| `ASAAS_SANDBOX_ANNUAL_LINK` | ID do link recorrente anual em teste |
| `BILLING_CODE_SECRET` | Segredo aleatório de pelo menos 32 bytes, mantenha estável |
| `BILLING_SANDBOX_RECIPIENT` | Único endereço autorizado a receber e-mails de teste |
| `BILLING_EMAIL_FROM` | Remetente autorizado no Resend |
| `RESEND_API_KEY` | Chave de envio do Resend |

No Asaas Sandbox, aponte o webhook de cobranças para
`/.netlify/functions/billing-webhook` e selecione `PAYMENT_CONFIRMED` e
`PAYMENT_RECEIVED`. Use o mesmo segredo no Asaas e na Netlify. Confirme em
sandbox se o checkout recorrente aceita R$ 5,90/mês e R$ 49,90/ano e retorna
a identificação do link na primeira cobrança. Use o mesmo e-mail no checkout
e no cadastro do app de teste. Verifique confirmação, resgate, renovação e
reprocessamento do mesmo evento.

Cobranças reais, tratamento de estorno e painel de acompanhamento e reenvio
ainda precisam de implementação e validação antes de ativar em produção.
