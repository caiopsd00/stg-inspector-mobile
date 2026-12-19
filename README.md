# BR LIFT — Mobile

React Native/Expo: atendimento técnico e inspeções no mesmo aplicativo.
Android é a entrega contratada, por APK privado. Há estrutura compartilhada
e identificador iOS; build/distribuição/teste iOS não estão homologados.

## Marca BR LIFT

Os logos originais e derivados ficam em `assets/brand`, com verde-lima `#CAE211`
e grafite `#2A2A2E`. Login, início, navegação, ícone Android/iOS, ícone adaptativo,
monocromático e splash usam a mesma identidade. As regras atuais de formulários e permissões estão descritas abaixo.

Teste as telas com `npm start -- --clear`. Ícone e splash nativos precisam de
novo build/instalação do APK; o Expo Go não reproduz integralmente o splash de
produção. Confira também o tema claro/escuro. Não há migration nesta alteração.
O Babel mantém o preset da versão instalada do Expo e transforma `import.meta`
somente no web, permitindo abrir o preview que usa Zustand. O compilador nativo
continua com suas configurações padrão.
O preview estático também aplica o tema do aparelho depois da hidratação do
HTML, evitando superfícies claras com texto branco no modo escuro. No nativo,
o tema automático continua sendo aplicado imediatamente.

O fluxo de inspeção e o template foram preservados do inspector original.
Atendimento, autenticação, cadastros e publicação na API BR LIFT foram adicionados.

Conferência V0/proposta na documentação local, fora dos repositórios.
O checklist é compartilhado com web/API; medições reais ficam nas observações,
sem os valores de exemplo do template. Calendário mobile requer também
conferência no aparelho junto de câmera, galeria e persistência offline.

## Desenvolvimento

Requisitos: Expo SDK 58, Node 22.13+ na linha 22, 24.3+ na linha 24 ou 26+,
npm, API disponível e Android físico ou emulador.
Instale Android Studio/SDK para build nativo local.

    npm ci
    cp .env.example .env
    npm start

### API automática: Mac no Expo, produção no APK

Não é necessário configurar IP nem alternar `.env`:

- Expo Go/development build: usa o endereço do próprio Metro e a ponte
  `/brlift-api/api`. O Metro encaminha para `http://127.0.0.1:3333/api` no Mac.
- Com `npm start -- --tunnel`, o mesmo túnel do Expo transporta as chamadas da
  API, fotos e PDFs. Não precisa de outro túnel, domínio ou URL copiada.
- APK `preview` ou `production`: usa exclusivamente
  `https://admin.brlift.com.br/api`, mesmo que exista `.env` local na máquina.
  A ponte do Metro não faz parte do APK.

No Mac, primeiro ligue a API e seu banco existente, em outro terminal:

    cd ../stg-inspector-api
    docker compose up -d postgres
    npm run dev

Na pasta do mobile, execute:

    npm start -- --tunnel

Abra o novo QR Code no Expo Go compatível com SDK 58. Mantenha os dois terminais
abertos. Em rede local acessível, `npm start` também funciona sem o túnel.
Depois de mudar `metro.config.js`, encerre e reinicie o Expo; apenas recarregar
o celular não carrega a nova ponte.

A tela identifica DESENVOLVIMENTO ou PRODUÇÃO. O celular nunca acessa o
PostgreSQL diretamente; somente a API escolhe e acessa o banco. A autenticação,
as permissões e a conferência de identidade do banco continuam obrigatórias.
Não existe fallback automático para produção quando a API local está desligada.
O túnel torna a API local acessível pela URL temporária enquanto o Expo estiver
rodando; use apenas em desenvolvimento, não compartilhe a URL e use contas locais.

Deixe `EXPO_PUBLIC_API_URL` vazia/ausente para o modo automático. Uma URL explícita
é aceita somente em desenvolvimento, para casos especiais; ela não pode apontar
para a produção. Se a API local usar outra porta, configure
`BRLIFT_LOCAL_API_PORT` no ambiente do terminal que inicia o Expo.
Variáveis EXPO_PUBLIC_* são públicas; nunca coloque senhas ou segredos nelas.

Use development build ou Expo Go compatível com SDK 58. Valide câmera,
assinatura, armazenamento e o módulo de download de PDF também no APK.

## Primeiro uso e offline

### Navegação mobile

A tela inicial usa uma lista virtualizada de cartões compactos. O menu no canto
superior esquerdo reúne Atendimentos, Inspeções e Meu perfil; o ícone no canto
superior direito atualiza os dados. Puxar a lista para baixo a partir do topo
também atualiza, com indicador visível até terminar.

Busca por número, cliente, equipamento ou técnico e filtros Todos/Pendentes/
Finalizados funcionam sobre os dados locais, inclusive sem internet. Publicação
e finalização são estados separados: um rascunho pode estar publicado e um
registro finalizado pode continuar com envio pendente.

Toque em um cartão para abrir o formulário. O rodapé fixo tem três ações:
**Salvar versão** guarda como está; **Finalizar** valida e muda o status;
**Gerar PDF** salva a versão atual e pede o arquivo à API sem mudar o status
nem exigir o formulário completo; rascunho sai identificado. O PDF exige conexão. O modo pergunta a pergunta não tem rodapé
de registro nem rolagem vertical na tela do item.

O botão flutuante Novo inicia um registro do módulo atual. A sincronização
envia versões que o usuário salvou, não o texto ainda em edição.
O botão Voltar do Android fecha primeiro o menu ou a tela de perfil.
Assinaturas continuam em uma tela própria, em paisagem, com seus controles de
captura; o rodapé do registro não invade a área de assinatura.

### Paridade com o web

A inspeção usa os mesmos blocos, nesta ordem: Identificação e dados do equipamento,
Cronograma de atendimento, Checklist técnico, Assinatura e finalização. O.S. OMIE
fica acima das seções; resultado e aprovador ficam na finalização. Leituras seguem
KM, Hor. Inferior e Hor. Superior, antes das duas datas e imagens do documento.
As opções A/B/C/D e as validações seguem o web, sem exigências extras locais para
datas ou leituras opcionais vazias. Novas inspeções não inventam OS ou datas;
registros anteriores não são apagados nem reinicializados.

Atendimento e inspeção começam com os grupos fechados. Abrir um bloco fecha o
irmão anterior, também dentro de equipe, motivos, peças, dias e checklist. Fechar
o pai fecha a ramificação. Adicionar um item ou corrigir uma pendência pode revelar
explicitamente seu caminho. A navegação guiada, o salvamento offline, as evidências
duráveis permanecem no mobile.

Ao abrir uma seção ou focar um campo, a rolagem alinha seu início abaixo do
cabeçalho, depois de fechar a seção anterior. O alinhamento considera o teclado
e o último campo; o rodapé permanece fixo. Arrastar a tela devolve o controle
da rolagem ao usuário. Cadastros em modal têm alinhamento independente.

### Fluxo de trabalho

1. Crie o login pelo comando administrativo da API.
2. Faça o primeiro login com internet.
3. Atualizar do servidor baixa cadastros e registros/fotos disponíveis.
4. Crie/preencha atendimentos ou inspeções. O salvamento é local.
5. Crie clientes, equipamentos, peças e veículos no fluxo, conforme seu perfil.
   Técnicos são usuários vinculados; a aba Cadastros do web e do mobile permite
   que Administrador e Técnico + ADM gerenciem usuários e seus vínculos técnicos.
   Esse cadastro exige conexão e não fica nos seletores dos formulários.
6. Ao sair do formulário, o app tenta salvar as alterações sem finalizar.
   Você também pode tocar em Salvar versão ou Finalizar. Sem conexão, a versão fica no aparelho.
7. Se houver versões pendentes, o app tenta enviá-las ao trocar de tela, voltar
   ao app ou concluir outra requisição, sem botão extra.
   Fotos e assinaturas permanecem no aparelho.
   Fotos grandes são guardadas com 3200 px no lado maior, sem cortar nem mudar a
   proporção: é o mesmo tamanho que a API guarda, com um envio mais rápido.
8. Use Gerar PDF para obter o documento da API quando estiver conectado.
   Em um Android 10 ou mais recente, **Baixar PDF** salva diretamente em
   Downloads no APK da BR LIFT. No Expo Go, no Android mais antigo ou
   se a gravação direta falhar, o botão abre o seletor de pastas do Android.

No atendimento, a O.S. OMIE fica acima de Identificação. A equipe aceita qualquer
combinação de Técnico/Auxiliar, inclusive somente auxiliares. A função e a cobrança
de cada profissional são preservadas ao reordenar/remover membros. Veículo é opcional.
A descrição do motivo continua separada, antes do serviço realizado, observações,
pendências, conclusão e fotos. Textos e evidências antigos não são apagados.
Tipo de aplicação da peça apresenta Solicitação/Substituição. Há atendimento remoto.

Os seletores pesquisam a lista local completa, sem requisições ao digitar.
ADM e Técnico + ADM mantêm a gestão; técnico pode criar cadastros e editar somente
a última criação própria de cada tipo, sem excluir. A API confirma as permissões
ao sincronizar. Novas criações offline são publicadas em ordem; cadastros legados
de técnicos pendentes não são descartados nem enviados sem a permissão necessária.

Técnicos veem registros publicados em cuja equipe estão incluídos; na inspeção,
executor e aprovador têm acesso. O criador pode preparar offline um rascunho para
outra equipe: ele só desaparece da sua lista após a confirmação do servidor.
Identidades e CPF/CNPJ são obtidos do cadastro atual pelo ID, não de opções
duplicadas reconstruídas de históricos. A atualização preserva edições locais
e dispara o envio das versões salvas em segundo plano.

Na seção B. Equipamento é possível salvar um novo cadastro ou atualizar o
existente dentro do atendimento. KM e horímetros inferior/superior (inclusive
N/A) são registros do atendimento/dia, nunca dados permanentes do equipamento.
O cadastro pendente é sincronizado quando a conexão volta a funcionar.

O que é digitado vai para o aparelho em lotes: após 0,3 s de pausa, no máximo a
cada segundo, e sempre ao sair do registro ou do app (`batched-writes.ts`). Só o
fechamento forçado pode perder esse último instante.

O app usa documentDirectory, não cache temporário, para evidências.
Desinstalar/limpar dados remove trabalho não publicado.
Sair mantém arquivos e formulários locais; proteja o aparelho com senha.

## Conflitos

### Atualização de cronograma (contrato 4)

Use a versão da API compatível com o contrato atual de rascunhos. A instalação
do APK não executa migrations nem exige arquivar ou limpar o aparelho.
Cada dia aceita vários períodos de ida, trabalho e volta, com pausa
opcional por período. Horímetros ficam somente em Equipamento.
Cada dia também tem observações, seleção dos profissionais presentes e programação
individual. “Mesmo horário” acompanha a referência; “Mesmo carro” não duplica KM.
Os dados de participação são preservados nos rascunhos offline e na sincronização.
Cada período mostra horas líquidas e KM próprios. Horários e leituras não podem
retroceder entre ida, trabalho e volta. Períodos terminam até 23:59: trabalho após
meia-noite deve ser lançado em outro dia, começando em 00:00. N/A não reinicia a
progressão de KM. Pausas são informadas em minutos, mas os totais são exibidos em
horas/minutos (por exemplo, 1h30min). A inspeção possui o mesmo cronograma.

Novos formulários usam revisão 2; rascunhos antigos não são convertidos nem
reescritos automaticamente. Não há migration ou reparo de dados executado pelo
app. Migrations de estrutura pertencem exclusivamente à API; ajustes de dados
existentes são manuais, conforme a regra do projeto.

Assinaturas novas guardam nome e horário local e são vinculadas ao documento e
ao papel correto no envio; o servidor confirma a captura e seu horário oficial.
Gerar PDF usa o mesmo documento oficial da API que o web e precisa de conexão.
Uma versão já confirmada é consultada sem reenviar suas assinaturas.

### Somente quando houver reset real do banco

Faça novo login com usuário recriado na API. Se houver dados locais do
banco anterior, confirme “Arquivar e começar”. Os dois conjuntos de formulários
ficam no arquivo workspace-archive:<data>; imagens físicas são preservadas.
As listas ativas ficam vazias e filas/caches antigos não são reenviados.
Se cancelar ou faltar espaço para arquivar, os dados ativos não são descartados.
Não desinstale/limpe o app: isso apaga trabalho não publicado.
Esse arquivo fica no aparelho, não em nuvem; recuperação técnica/manual,
sem tela de importação neste escopo. Apps antigos não podem gravar na API nova.

Atendimentos, cadastros e inspeções ficam em arquivos na pasta brlift-data/ do
app (um arquivo por registro), sem o limite de 6 MB do AsyncStorage no Android.
Na primeira abertura após a atualização, o app move os dados das versões
anteriores para esses arquivos e só depois apaga as cópias antigas. Não reinstale
um APK anterior depois de atualizar: ele não lê os arquivos novos. As filas de
envio e as fotos continuam onde estavam.

Em atendimentos e inspeções prevalece a última gravação enviada: se alguém salvou
o mesmo registro no web enquanto o aparelho estava sem conexão, o reenvio substitui
essa versão, sem aviso. Só os cadastros têm revisão de conflito na tela.

Após corrigir um número duplicado, salve novamente para enviar a nova versão.
CPF/CNPJ/código únicos só podem ser confirmados entre aparelhos no envio.

## Validação

    npm run typecheck
    npm test
    npm run lint

O GitHub Actions roda typecheck e testes a cada push na main e em pull
requests. O lint ainda tem erros antigos e fica fora dessa checagem.
    npx expo export --platform android --output-dir dist-android

Os testes executam a lógica real de sincronização com rede/armazenamento
simulados.
O export gera bundle, NÃO APK.

Para testar sem apagar os dados existentes:

1. Inicie a API local já atualizada e o PostgreSQL existente. A URL é automática.
2. Execute `npm start -- --clear` e abra com development build/Expo Go compatível.
3. Teste os papéis Técnico/ADM/híbrido, equipe só com auxiliares, seletores e
   edição restrita ao último cadastro criado.
4. Em modo avião, crie um relatório e uma inspeção, fotografe/importe imagens,
   assine, feche/reabra o app e confira os dados.
5. Reconecte e troque de tela para disparar o envio automático. Confirme no web
   que não houve duplicação nem perda de evidências. Confira o download e
   compartilhamento do PDF em um APK instalado.
6. Teste cronograma até 23:59 + outro dia 00:00, KM regressivo, pausas e caronas.

Não desinstale o app nem limpe seus dados para testar esta atualização. Um APK
de atualização precisa manter o mesmo applicationId e a mesma chave de assinatura.

### Dependências e segurança

Os overrides limitam versões de dependências transitivas. O Metro do SDK 58 lê
as dimensões das imagens sem o patch usado no SDK 54. O teste
`tests/assets.test.ts` carrega um PNG real pelo Metro do Expo para prevenir regressão.

O login/token usa SecureStore, não `.env`. Os valores `EXPO_PUBLIC_*` são públicos.
Arquivos `.env` reais, chaves de assinatura e credenciais de serviço não devem
ser versionados. A API inclui `npm run security:check` para revisar os três
repositórios, inclusive índice e histórico.

Após sincronização bem-sucedida, registros já publicados cujo acesso foi
retirado deixam de aparecer para o técnico, preservando edições locais e
evidências. Isso não apaga cópias do aparelho e não funciona como revogação
instantânea enquanto estiver offline.

## APK Android privado

Todos os perfis de APK apontam para a API HTTPS de produção:

    npx eas-cli build --platform android --profile production

- `production` (e `preview`, igual): arm64-v8a e armeabi-v7a, para os celulares
  dos técnicos. Cerca de 25 MB.
- `test`: só arm64-v8a, para o emulador do Mac (Apple Silicon) e celulares
  atuais. Cerca de 19 MB. Não distribua: não instala em celular de 32 bits.

O `app.config.ts` aplica isso pela variável `BRLIFT_ANDROID_TARGET` do perfil:
sem x86/x86_64 (só serviam a emuladores Intel), bibliotecas nativas comprimidas
(`expo.useLegacyPackaging`) e cache do Gradle. Sem a variável (Expo Go, prebuild
manual), nada muda. O perfil produz APK interno, sem publicar na Play Store.

Alternativa local: configurar Android SDK/JDK e usar EAS local ou expo run:android
com a assinatura apropriada. Guarde o keystore com backup: atualizações do
mesmo app dependem da mesma assinatura.

Instale no aparelho do cliente e execute a matriz de aceite da API:
modo avião, fotos, assinatura, fechar/reabrir e envio interrompido.
Build de bundle/testes automatizados não equivalem a homologação física.

## Atualizações do APK

O APK Android lê o `versionCode` nativo e consulta a política da API ao abrir,
ao voltar ao app e periodicamente. Expo Go e web não são afetados. A primeira
versão com esse suporte é a 1.1.0 (build 2); instale-a antes de exigir atualizações
dos aparelhos. Em cada novo APK, aumente `android.versionCode` em `app.json` e
mantenha o pacote Android e a chave de assinatura.

Até o build 4, o botão abre o link no navegador. A partir do build 5, o
BR LIFT baixa o APK para o cache privado, verifica pacote, build e assinatura
e abre o instalador do Android sem passar pela tela de arquivos. Na primeira
vez, se necessário, autorize o BR LIFT a instalar apps e volte para concluir
no instalador. Não desinstale nem limpe os dados: instalar por cima mantém
rascunhos e filas no aparelho. Sem conexão, o app usa a última política
recebida; se nunca recebeu uma, continua disponível offline.

Na versão com o instalador atualizado, o APK precisa ter o mesmo pacote e
assinatura, ser mais novo que o instalado e ter um build igual ou superior ao
`latest` que a API informou. Assim, a URL pode ser fixa (por exemplo,
`/updates/brlift.apk`) e servir só o APK mais recente. Publique o arquivo
completo antes de anunciar o novo build na política. Builds já distribuídos
com a validação exata precisam receber um APK que corresponda ao `latest`
durante a transição.

Para testar no Samsung: instale o APK 1.2.2 (build 5) por cima do anterior.
Gere o segundo APK com `version: "1.2.3"` e `android.versionCode: 6`, usando
o mesmo pacote e chave de assinatura. Hospede o build 6 na VPS e publique
uma política com `latest: 6`, `version: "1.2.3"` e a URL direta do APK (não
suba o mínimo para 6 antes do teste). Abra o app no build 5, toque em
**Atualizar agora**, autorize se solicitado e confirme na tela do Android.
Depois, reabra o app, confira se o aviso sumiu e se os rascunhos continuam
disponíveis. O fluxo nativo precisa ser testado em APK, não no Expo Go.

A partir do build 4 (1.2.1), uma versão abaixo de `latest` recebe a sugestão
ao abrir mesmo se houver regras por função. Dispensar a sugestão não libera
uma função bloqueada. O `minimum` geral continua tendo prioridade e o app
ignora chaves de função desconhecidas sem perder as regras que reconhece.

## Estrutura

- src/brlift/: atendimento, login, gestão local, cadastros e sincronização.
- src/features/inspections/: fluxo e renderer de inspeção original adaptado.
- src/contracts/shared/: cópia idêntica de stg-inspector-api/contracts. Altere
  na API e rode `npm run contracts:sync` lá; os demais arquivos de src/contracts
  são próprios do mobile.
- eas.json/app.json: BR LIFT e distribuição interna.

Não usar evidências de teste em trabalho real.
