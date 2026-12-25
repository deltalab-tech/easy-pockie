# Easy Pockie

**Controle financeiro pessoal, gratuito e sem cadastro — um PWA mobile-first em português, inglês e espanhol.**

[Abrir o app no GitHub Pages](https://deltalab-tech.github.io/easy-pockie/) · Versão **1.0.0** · Licença [MIT](LICENSE)

O Easy Pockie roda direto no navegador do celular ou do computador, sem servidor e sem conta: todos os dados ficam no `localStorage` do próprio aparelho e podem ser separados em **vários usuários** no mesmo dispositivo. O app pode ser instalado como PWA, funciona offline depois da primeira visita e todas as funcionalidades são liberadas, sem assinatura, anúncios ou limites.

## Acesso rápido

1. Abra **[deltalab-tech.github.io/easy-pockie](https://deltalab-tech.github.io/easy-pockie/)** no celular ou no computador.
2. **Android (Chrome)**: menu **⋮ → Instalar aplicativo** (ou **Adicionar à tela inicial**).
3. **iPhone/iPad (Safari)**: **Compartilhar → Adicionar à Tela de Início**.
4. Na primeira abertura, crie seu usuário, escolha a moeda principal e comece do zero ou carregue os dados de exemplo. Depois da primeira carga com internet, o app abre offline.

## Funcionalidades

- **Lançamentos** de despesa, receita e transferência entre contas, com teclado numérico próprio (aceita expressões como `12+3×4`), data passada, hoje, amanhã ou futura, descrição, categoria, tags, local, observações e repetição. Lançamentos futuros ficam pendentes e entram na projeção do fluxo de caixa; quando a data chega, o app pede que você confirme se foram **efetivados** ou **não realizados**.
- **Calendário e fluxo de caixa**: alterne entre **Lista** e **Calendário** em Lançamentos, navegue entre meses e toque em um dia para ver ou adicionar lançamentos. A visão **Fluxo de caixa** mostra saldo de hoje, entradas e saídas projetadas para 30 dias, projeção mês a mês (6 ou 12 meses à frente) e os próximos lançamentos futuros e recorrências ativas.
- **Contas** de vários tipos (dinheiro, conta corrente, poupança, cartão de crédito, investimentos, outro), com saldo inicial, ícone, cor, arquivamento e saldo calculado em tempo real.
- **Multi-moeda com criptomoedas**: 33 moedas FIAT e 40 criptomoedas, com casas decimais próprias (ex.: 8 para BTC, 6 para ETH), moeda principal configurável, moedas ativas e cotações atualizadas automaticamente pelo Yahoo Finance ao abrir o app (com edição manual possível). Com Bitcoin como moeda principal, a caixa de saldo em **Resumo** e **Contas** traz um botão para alternar a exibição entre **Bitcoin** e **Sats** sem alterar os valores armazenados.
- **Recibos no lançamento**: fotografe ou escolha uma foto do recibo direto em **Novo lançamento** (despesa, receita ou transferência), guarde a imagem reduzida e os dados do recibo junto com o lançamento; com IA, os campos são sugeridos a partir da foto.
- **Importação de extratos e faturas**: leia arquivos OFX/QFX (extrato bancário ou fatura de cartão) e CSV/TXT com data, descrição e valor (ou colunas separadas de débito/crédito), revise cada lançamento na prévia, converta a moeda pela cotação atual e ignore duplicados.
- **Análise de inconsistências**: verificações automáticas no aparelho (duplicidades, contas/recibos inválidos, saldos negativos, orçamentos estourados) e análise opcional com IA. Lançamentos futuros planejados não são tratados como erro.
- **IA opcional com habilitação individual**: três provedores (API própria compatível com OpenAI, Google Gemini ou LLM gratuita pré-configurada) e interruptores separados para leitura de recibos, identificação de inconsistências e avaliação das contas.
- **Orçamentos** mensais por categoria ou gerais, com período de início/fim, progresso, quanto falta e alerta de estouro.
- **Recorrências**: diária, semanal, mensal, anual ou personalizada (a cada N dias/semanas/meses/anos), com data final opcional, pausa, próxima data, lançamento automático das ocorrências vencidas ao abrir o app e lançamento manual (**Lançar agora**).
- **Resumo e gráficos**: saldo total, contas, receitas/despesas/resultado do mês, "quanto posso gastar", despesas por categoria, evolução dos últimos 6 meses, maiores gastos, comparação com o mês anterior e projeção do fluxo de caixa.
- **Idiomas e tema**: português, inglês e espanhol em toda a interface, nos formatos de data, moeda e CSV; tema claro, escuro ou automático.
- **Vários usuários no mesmo aparelho**: cada usuário tem seus próprios dados, ajustes, tema, idioma, moedas, IA, Google Drive, PIN e biometria. A tela inicial mostra o nome e o avatar de cada usuário, permite criar um novo usuário, entrar com PIN/biometria quando houver bloqueio, usar **Sair / Bloquear** sem apagar dados e **apagar todos os dados somente do usuário logado**.
- **Bloqueio de acesso**: PIN numérico de 4 a 8 dígitos por usuário, pedido ao abrir o app, ao tocar em **Bloquear agora**, ao voltar para a aba depois de 1 minuto em segundo plano e ao escolher um usuário protegido; biometria opcional via WebAuthn do aparelho quando disponível.
- **Backup e dados**: exportar/importar JSON do usuário ativo, exportar lançamentos em CSV e sincronizar opcionalmente com o Google Drive (detalhes abaixo).
- **PWA**: instalável, com service worker e abertura offline depois da primeira visita.

## Guia de uso

### Primeiros passos

- Ao abrir pela primeira vez, informe seu nome, a moeda principal e o idioma. Escolha começar com as contas padrão ou com **dados de exemplo** para explorar o app.
- Em **Mais → Contas**, cadastre contas com saldo inicial, moeda, ícone e cor. Em **Mais → Categorias** e **Mais → Tags**, personalize as classificações.
- O botão **Novo lançamento** fica sempre acessível na parte inferior das telas.

### Lançamentos, calendário e fluxo de caixa

- Em **Novo lançamento**, escolha **Despesa**, **Receita** ou **Transferência**, digite o valor no teclado (aceita `+`, `-`, `×`, `÷` e parênteses) e selecione data, conta, categoria, tags, local e observações.
- Datas passadas entram no saldo e no histórico. Datas futuras são salvas como pendentes, recebem o selo **futuro** e não contam no saldo até a confirmação.
- Quando a data de um lançamento futuro chega, o app mostra um aviso e abre **Confirmar lançamentos**, onde cada item pode ser marcado como **Efetivado** (entra em saldo, orçamentos e gráficos), **Não realizado** (fica fora dos totais e pode ser reaberto depois) ou editado.
- Em **Lançamentos**, alterne entre **Lista** e **Calendário**. No calendário, pontos coloridos indicam movimento: verde para receitas, vermelho para despesas e azul para transferências; lançamentos futuros aparecem contornados. Toque em um dia para ver ou adicionar lançamentos com aquela data.
- Abra **Fluxo de caixa** pelo cartão no **Resumo** (ou **Ver fluxo de caixa**) e escolha o horizonte de 6 ou 12 meses. Transferências entre contas não alteram o saldo total; contas arquivadas, recorrências pausadas e lançamentos não realizados ficam de fora da projeção.

### Recibos no lançamento

1. Crie ou edite um lançamento (despesa, receita ou transferência).
2. Na seção **Recibo (opcional)**, toque em **Fotografar recibo** (abre a câmera traseira no celular) ou **Escolher da galeria**. A imagem é reduzida e convertida em JPEG antes de ser salva no navegador.
3. Com a leitura por IA ativada, a IA tenta preencher estabelecimento/descrição, data, valor total, moeda, itens e categoria. Revise e corrija os campos antes de salvar. Sem IA, ou se a leitura falhar, a foto é anexada e você preenche os dados manualmente.
4. **Salvar** grava o lançamento e o recibo juntos, com vínculo entre eles. Em transferências, o recibo é guardado sem categoria.
5. Ao editar um lançamento com recibo, os dados são carregados e atualizados ao salvar. Use **Remover recibo** para desvincular e excluir o recibo, ou exclua o lançamento para remover também o recibo vinculado.

Limitações: a câmera com captura direta funciona melhor em celulares; no computador o botão abre o seletor de arquivos. As imagens ficam no `localStorage`, que tem espaço limitado (geralmente alguns megabytes); evite muitos recibos com fotos grandes. A leitura automática por IA depende de um provedor com visão e de internet.

### Importar extratos bancários e faturas de cartão

1. Abra **Mais → Extratos** e escolha um arquivo `.ofx`, `.qfx`, `.csv` ou `.txt` (até 5 MB). O arquivo é processado apenas no navegador.
2. Formatos aceitos:
   - **OFX/QFX**: lê `CURDEF`, `ACCTID`, `STMTTRN`, `DTPOSTED`, `TRNAMT`, `FITID`, `NAME` e `MEMO`. O tipo é detectado como cartão de crédito quando `ACCTTYPE` ou o nome do arquivo indicam cartão/fatura.
   - **CSV/TXT**: detecta o separador (`;`, `,`, tabulação ou `|`) e procura cabeçalhos em português, inglês ou espanhol (data, descrição/estabelecimento/histórico, valor/importe, débito, crédito, tipo, categoria). Sem cabeçalho reconhecido, tenta identificar as colunas pela posição e pelo conteúdo.
   - Valores como `1.234,56`, `1,234.56`, entre parênteses ou com sinal de menos são reconhecidos; créditos/estornos entram como receita e débitos/compras como despesa.
   - Arquivos em UTF-8 ou Windows-1252/Latin-1 são decodificados corretamente.
3. Na **prévia**, revise tipo de extrato (conta ou cartão), conta de destino, moeda, seleção de cada linha, descrição e categoria sugerida. Se a moeda do extrato for diferente da conta, os valores são convertidos pela cotação atual e a taxa usada aparece na prévia.
4. Lançamentos já importados (mesmo `FITID` ou mesma data/valor/descrição) aparecem como **Duplicado** e ficam desmarcados; podem ser ignorados com segurança ao reimportar o mesmo arquivo.
5. As últimas importações ficam em **Importações recentes** com nome do arquivo, conta, formato, quantidade e data.

### Moedas FIAT, criptomoedas, cotações e Sats

- Em **Mais → Ajustes → Moedas FIAT e câmbio**, escolha a moeda principal, ative as moedas usadas e ajuste taxas manualmente se quiser.
- **Atualização automática**: ao abrir o app, as cotações de todas as moedas FIAT e criptomoedas são buscadas no Yahoo Finance (com apoio de proxies públicos de CORS, pois o navegador não consulta o Yahoo diretamente) e as taxas são recalculadas em relação à moeda principal. O status e o botão **Atualizar cotações agora** ficam na mesma tela.
- **Se a busca falhar** (sem internet, bloqueio de proxy ou provedor fora do ar), as taxas anteriores são mantidas, nada é zerado e aparece um aviso com a data e a hora da última cotação em uso. As taxas continuam editáveis manualmente; a próxima atualização bem-sucedida substitui os valores pelos de mercado.
- **Sats (satoshis)**: quando Bitcoin (BTC) é a moeda principal, a caixa de saldo em **Resumo** e em **Mais → Contas** mostra um botão **Bitcoin | Sats**. Em **Sats**, os valores em BTC aparecem como satoshis (1 BTC = 100.000.000 sats) em todas as telas. É apenas uma preferência de exibição: os valores continuam armazenados em BTC; ao escolher **Bitcoin**, voltam ao formato `₿`. Ao trocar a moeda principal para outra que não seja BTC, a exibição volta a Bitcoin.

### Inteligência artificial (opcional)

A IA é **totalmente opcional** e não interfere no uso normal. Ela só é acionada quando você toca em um botão de análise ou captura um recibo com a leitura por IA ativada. As chaves ficam salvas apenas neste navegador; os dados necessários são enviados diretamente do seu navegador ao provedor escolhido, sem servidor intermediário do app.

Em **Mais → IA**, escolha um provedor:

1. **LLM gratuita pré-configurada** (padrão): não exige chave nem configuração. Para texto, o app tenta em sequência LLM7 (`mistral-Nemo-Instruct-2407`), AI Horde (modelos da comunidade `Apertus`, `MeroMero` e `Gemma`) e Pollinations via proxy público de CORS. Para fotos de recibos, tenta primeiro o AI Horde com modelos com visão e depois o LLM7 (`gemma4:31b`). Como são modelos gratuitos mantidos por voluntários, pode haver filas, limites diários e instabilidade; se um provedor falhar, o app passa ao próximo (a chamada é interrompida após cerca de 2 minutos). Nesse modo, o resumo financeiro ou a foto do recibo são enviados a esses provedores comunitários; para mais previsibilidade, use Gemini ou API própria.
2. **Google Gemini**: crie uma chave de API gratuita no [Google AI Studio](https://aistudio.google.com/apikey) e cole em **Chave da API Gemini**. O modelo padrão é `gemini-2.0-flash` e pode ser alterado. Boa opção para ler fotos de recibos.
3. **API própria (compatível com OpenAI)**: informe a URL base sem `/chat/completions` (ex.: `https://api.openai.com/v1`, `https://openrouter.ai/api/v1`, `https://api.groq.com/openai/v1` ou `http://localhost:11434/v1` para Ollama local), a chave de API (opcional para serviços locais) e o modelo (ex.: `gpt-4o-mini`). Para recibos, use um modelo com suporte a imagens.

Use **Testar conexão** para confirmar que o provedor responde. As alterações são salvas automaticamente.

Cada recurso tem seu próprio interruptor em **Mais → IA → Funcionalidades com IA**:

- **Leitura de recibos pela câmera**: ao fotografar um recibo, a IA tenta extrair estabelecimento, data, total, moeda e itens. Desligado, o recibo é preenchido manualmente.
- **Identificação de inconsistências**: envia um resumo dos lançamentos, contas, orçamentos e das verificações locais para a IA apontar padrões suspeitos, duplicidades e erros de registro. Desligado, continuam disponíveis as verificações automáticas locais, que rodam no aparelho sem internet.
- **Avaliação das contas**: a IA gera um resumo com nota de saúde financeira (0 a 100), pontos fortes, riscos e recomendações com base em saldos, fluxo dos últimos três meses, principais categorias de gasto e orçamentos. Desligado, o cartão de métricas locais continua visível.

As respostas são sugestões: nada é alterado automaticamente; revise antes de decidir. As chaves de API não aparecem em texto claro na tela, mas ficam no armazenamento local. Por padrão, elas **não** são incluídas em backups JSON exportados nem nos backups enviados ao Google Drive; para incluí-las, ative **Incluir chaves de API em exportações e sincronização** em **Mais → Ajustes → Dados e configurações**. Ao importar um backup sem chaves, as chaves atuais do dispositivo são mantidas.

### Vários usuários e bloqueio de acesso

- **Tela inicial**: ao abrir o app sem sessão ativa (ou depois de **Sair / Bloquear**), aparece a lista de usuários com avatar de iniciais, nome e indicação de PIN. Toque no seu nome: usuários sem bloqueio entram direto; usuários com PIN veem o campo de PIN e, se ativada, a opção de biometria.
- **Criar novo usuário**: toque em **Criar novo usuário** na tela inicial (ou em **Mais → Perfil → Criar novo usuário**). O cadastro abre com o selo **Novo usuário** e tem **Cancelar** para voltar sem criar nada. Se o nome ficar vazio, o app usa **Usuário** (ou **Usuário 2**, **Usuário 3**…). Nomes iguais digitados manualmente são permitidos; use nomes diferentes para facilitar a escolha.
- **Sair / Bloquear**: fica em **Mais → Perfil**. Sai da sessão atual sem apagar nenhum dado, limpa o token do Google Drive da memória e volta para a lista de usuários. Para manter o usuário atual e só pedir o PIN, use **Bloquear agora** no cartão **Bloqueio de acesso**.
- **Apagar todos os meus dados**: em **Mais → Perfil → Apagar meus dados**, com confirmação. Remove somente o usuário logado e tudo o que pertence a ele neste aparelho (lançamentos, contas, orçamentos, recorrências, recibos, ajustes, chaves de API, credencial do Gemini, Client ID e dados do Google Drive, PIN e biometria) e revoga a sessão do Drive. Os outros usuários não são afetados. Se for o último usuário, o app volta para a tela de boas-vindas.
- **Bloqueio por PIN**: em **Mais → Perfil → Bloqueio de acesso**, ative **Ativar bloqueio por PIN** e escolha um PIN numérico de 4 a 8 dígitos. Com o bloqueio ativo, o app pede o PIN ao abrir ou recarregar, ao tocar em **Bloquear agora**, ao escolher um usuário protegido na tela inicial e ao voltar para a aba depois de pelo menos 1 minuto em segundo plano. Após 5 tentativas erradas, o desbloqueio daquele usuário fica indisponível por 30 segundos.
- **Biometria**: em aparelhos e navegadores compatíveis com WebAuthn (impressão digital ou reconhecimento facial), aparece **Desbloquear com biometria** na tela de bloqueio após um cadastro único. A biometria exige HTTPS ou `localhost`; em endereços HTTP da rede local (como `http://192.168.x.x`) ou navegadores sem autenticador de plataforma, a opção não é exibida e o PIN continua funcionando.
- **Alterar PIN** e **Desativar bloqueio** pedem o PIN atual. O PIN é guardado como hash com sal no `localStorage` deste dispositivo, separado por usuário. O bloqueio, o PIN e a credencial biométrica são somente locais: nunca entram no JSON exportado nem no backup do Google Drive e não são sobrescritos ao importar um backup. O bloqueio protege o acesso à interface; não criptografa os dados do `localStorage` — em aparelho compartilhado, use também o bloqueio de tela do sistema.

### Dados, backup e restauração

- **Backup JSON**: em **Mais → Ajustes → Dados e configurações**, toque em **Exportar dados e configurações (JSON)** para baixar um arquivo com os dados do usuário ativo (lançamentos, contas, categorias, tags, orçamentos, recorrências, recibos com fotos reduzidas, importações) e suas configurações (idioma, tema, moedas, cotações, perfil e IA). Para restaurar, use **Importar dados e configurações (JSON)** — os dados atuais do usuário ativo são substituídos após confirmação.
- As chaves de API (API própria e credencial do Gemini) só entram no JSON e no backup do Drive se **Incluir chaves de API em exportações e sincronização** estiver ativada; desligada (padrão), ficam somente neste dispositivo e são preservadas ao importar um backup sem chaves. PIN e biometria nunca entram.
- **CSV**: **Exportar lançamentos (CSV)** gera um arquivo com os lançamentos do usuário ativo para Excel/Sheets, com cabeçalhos, datas, números e tipos no idioma ativo.
- **Dados de exemplo**: **Carregar dados de exemplo** substitui os dados atuais do usuário ativo por um conjunto de exemplo (útil para testar; exporte um backup antes).
- Os dados ficam apenas neste navegador. Limpar os dados do site apaga tudo; para levar os dados a outro aparelho, use o backup JSON ou o Google Drive.

## Sincronização com o Google Drive

A sincronização é **opcional** e usa o login do Google (Google Identity Services) e a API REST do Google Drive. O backup fica em `appDataFolder`, uma pasta privada do aplicativo que não aparece no Drive comum do usuário, com o nome `financas-backup.json`.

### Como configurar (uma vez)

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) e crie (ou escolha) um projeto.
2. Em **APIs e serviços → Biblioteca**, ative a **Google Drive API**.
3. Em **APIs e serviços → Tela de consentimento OAuth**, configure o aplicativo (tipo **Externo**, dados básicos) e adicione seu e-mail como usuário de teste enquanto o app estiver em modo de teste.
4. Em **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth**, escolha o tipo **Aplicativo da Web**.
5. Em **Origens JavaScript autorizadas**, adicione a origem **exata** onde o app é aberto (sem caminho e sem barra no final):
   - `https://deltalab-tech.github.io` — para o app publicado no GitHub Pages (não inclua `/easy-pockie`);
   - `http://localhost:4173` — para testar com `npm run preview`;
   - `http://localhost:5173` — para testar com `npm run dev`;
   - ou o domínio HTTPS do seu servidor, por exemplo `https://financas.exemplo.com`.
6. Copie o Client ID gerado (termina em `.apps.googleusercontent.com`).
7. Abra o app, entre em **Mais → Ajustes → Sincronização com o Google Drive**, cole o Client ID em **ID do cliente OAuth (Google Cloud)** e toque em **Conectar Google Drive**. Autorize com sua conta Google.

### Como usar no dia a dia

- Com a conta conectada, o cartão mostra o e-mail conectado e os botões **Enviar para o Drive**, **Baixar do Drive**, **Excluir backup** (em vermelho, no lugar do botão de conectar) e **Desconectar**.
- **Enviar para o Drive** sobrescreve o backup remoto com os dados atuais do usuário ativo.
- **Baixar do Drive** baixa o backup remoto e substitui os dados locais do usuário ativo, sempre após confirmação.
- **Excluir backup** apaga apenas o arquivo `financas-backup.json` no Drive, após confirmação; os dados locais e a conexão com o Google continuam ativos.
- **Sincronizar automaticamente** (ligado por padrão): com a sessão conectada, alterações são enviadas ao Drive cerca de 2,5 segundos após cada mudança. Não há sincronização em segundo plano quando o app está fechado.
- **Desconectar** encerra a sessão do Google e revoga o token; o Client ID, a preferência de sincronização automática e a data da última sincronização continuam salvos no usuário.
- O backup enviado contém apenas os dados do usuário ativo naquele momento (sem PIN/biometria e sem outros usuários locais; chaves de API seguem a opção de inclusão descrita acima).

### Limitações e cuidados

- **O Google não aceita origens HTTP que não sejam `localhost`.** O login funciona em `http://localhost:4173` (ou `http://localhost:5173`) no computador e em qualquer endereço HTTPS publicado, mas não em `http://192.168.x.x` ao acessar pelo celular na rede local. Para conectar pelo celular, use o app publicado em HTTPS (como o GitHub Pages) ou um servidor com HTTPS.
- É necessário informar um Client ID OAuth próprio; o app não inclui credenciais fixas.
- O token de acesso fica apenas na memória da aba: recarregar a página ou fechar o navegador exige conectar novamente.
- Não há mesclagem de conflitos nem tempo real entre aparelhos: o último envio vence. Para sincronizar entre dois aparelhos, conecte no que tem os dados mais recentes e envie; no outro, conecte e baixe antes de editar.
- Existe **um único arquivo de backup por conta Google** (`financas-backup.json`). Se dois usuários locais conectarem a mesma conta Google, eles compartilham esse arquivo e um sobrescreve o outro; nesse caso, use contas Google diferentes ou o backup JSON.

### Problemas comuns no Drive

- **Login recusado ou erro de origem**: confira se a origem exata (esquema + host + porta, sem caminho) está em **Origens JavaScript autorizadas** no mesmo Client ID colado no app. Alterações no Google Cloud podem levar alguns minutos para valer.
- **“Nenhum backup encontrado no Google Drive”**: toque primeiro em **Enviar para o Drive**.
- **“Sessão do Google expirada”**: toque em **Conectar Google Drive** novamente.
- **Erro ao carregar o script do Google**: verifique a internet, bloqueadores de anúncio ou extensões de privacidade.
- **Drive API desativada ou acesso negado**: confirme que a Google Drive API está ativa no projeto e que sua conta foi adicionada como usuária de teste enquanto o app estiver em modo de teste.

## Rodar localmente

Requer **Node.js 22.12 ou superior** (recomendado Node.js 24 LTS).

```bash
npm install
npm run dev
```

- Abra `http://localhost:5173` no computador.
- Para acessar pelo celular na mesma rede Wi-Fi: `npm run dev -- --host` e abra no celular o endereço de rede mostrado no terminal (algo como `http://192.168.x.x:5173`). Nesse endereço HTTP da rede local, o app funciona, mas **não** há instalação PWA/offline (service worker), biometria nem login do Google Drive; para esses recursos use `localhost` no próprio computador ou publique em HTTPS.
- Para gerar e servir a versão de produção (a que registra o service worker / PWA):

```bash
npm run build
npm run preview -- --host
```

Abra `http://localhost:4173` no computador ou o endereço de rede exibido no celular.

## Publicar e instalar em outros servidores

### GitHub Pages

O repositório inclui o workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). A cada push na branch `main` (ou execução manual em **Actions → Deploy to GitHub Pages**), ele instala as dependências com `npm ci`, roda os testes, gera o build com `npm run build` e publica `dist/` no GitHub Pages.

- Endereço publicado: **[deltalab-tech.github.io/easy-pockie](https://deltalab-tech.github.io/easy-pockie/)**
- Em **Settings → Pages**, a origem deve ser **GitHub Actions**.
- O primeiro deploy leva alguns minutos. Depois de publicado, cadastre `https://deltalab-tech.github.io` nas origens JavaScript autorizadas do Google Cloud para habilitar o Drive.

### Outros servidores ou hospedagens estáticas

Para usar em qualquer outro servidor HTTPS (Nginx, Apache, Netlify, Vercel, Cloudflare Pages, etc.) ou rodar localmente:

```bash
npm run build
```

Envie **todo o conteúdo da pasta `dist/`** para a hospedagem. O app usa caminhos relativos (`base: './'`), então funciona tanto na raiz do domínio quanto em uma subpasta, e não precisa de servidor Node, banco de dados, variáveis de ambiente ou segredos. Use HTTPS para que instalação PWA, offline, biometria e Google Drive funcionem. Depois de publicar em um domínio novo, adicione a origem HTTPS desse domínio nas **Origens JavaScript autorizadas** do Google Cloud para usar o Drive.

Para instalar como app: no Android/Chrome use **Instalar aplicativo** ou **Adicionar à tela inicial**; no iPhone/Safari use **Compartilhar → Adicionar à Tela de Início**. Depois da primeira carga, o app abre offline.

## Privacidade e armazenamento local

- Os dados ficam apenas neste navegador, no `localStorage`: a lista de usuários e a sessão ativa ficam em `financas.easy-pockie.users.v1` e cada usuário fica em `financas.easy-pockie.user.<id>`. Uma chave única legada `financas.easy-pockie.v1` é migrada automaticamente para o primeiro usuário na primeira abertura. Limpar os dados do site apaga tudo.
- Cada navegador/aparelho tem seus próprios dados; sem o Google Drive, use o backup JSON para levá-los de um para outro.
- As fotos de recibos e os arquivos de extrato são processados/guardados apenas no navegador; nada é enviado ao importar um extrato. O conteúdo enviado a um recurso de IA (resumo financeiro ou foto do recibo quando a leitura por IA está ativada) vai diretamente ao provedor escolhido — no modo gratuito, a provedores comunitários como AI Horde, LLM7 e Pollinations.
- O bloqueio de acesso (PIN e credencial biométrica) fica somente neste dispositivo, por usuário, e nunca é incluído em exportações ou backups.
- As cotações são obtidas do Yahoo Finance por proxies públicos de CORS (que veem os símbolos solicitados, não seus dados financeiros).
- Não há login próprio, conexão bancária automática, cobrança, anúncios ou telemetria. O Google Drive é opcional, é acessado apenas quando você conecta sua conta e informa um Client ID, e o token de acesso fica somente na memória da aba (é descartado e revogado ao sair, trocar de usuário, apagar os dados do usuário ou fechar a aba).

## Desenvolvimento e testes

```bash
npm test
npm run build
```

- `npm test` executa a suíte Vitest (regras de teclado/expressões, datas e recorrências, orçamentos, saldos, situação de lançamentos, fluxo de caixa, moedas e sats, traduções, CSV, dados de exemplo, cotações, leitura de números/datas, importação OFX/CSV, categorização, análise de inconsistências, IA, backup, bloqueio por PIN, Google Drive e perfis de usuários).
- `npm run build` roda `tsc --noEmit` e gera `dist/`.
- O workflow do GitHub Pages roda `npm ci`, `npm test` e `npm run build` antes de publicar.

### Estrutura

- `src/types.ts` — modelo de dados.
- `src/data/defaults.ts` — categorias, tags, contas padrão, dados de exemplo e localização de nomes.
- `src/lib/` — regras puras: moedas FIAT e criptomoedas (`currencies.ts`), cotações do Yahoo (`rates.ts`), datas, matemática do teclado, orçamentos, recorrências, estatísticas, situação dos lançamentos (`entryStatus.ts`), fluxo de caixa (`cashflow.ts`), CSV, i18n, importação de extratos (`importers.ts`), recibos e IA (`ai.ts`, `receipt.ts`, `analysis.ts`, `categorize.ts`, `parse.ts`), bloqueio de acesso (`appLock.ts`), perfis de usuários (`profiles.ts`) e Google Drive (`drive.ts`).
- `src/components/` — componentes de UI (sheets, teclado de lançamento, gráficos, listas, calendário, confirmação de pendentes, seletor de moedas, alternância Bitcoin/Sats, `EntrySheet`, `AppLockCard`, `LockScreen`, painéis `ImportsPanel` e `AiPanel`).
- `src/screens/` — telas (Onboarding, Resumo, Lançamentos, Planejamento, Gráficos, Fluxo de caixa, Mais).
- `src/store.tsx` — estado global, perfis e sessão, persistência, localização e ações.
- `public/` — manifesto PWA, service worker e ícones.
- `.github/workflows/deploy.yml` — build, testes e publicação no GitHub Pages.

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE) para os termos completos.
