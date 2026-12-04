# KAWS File Manager

Gerenciador de arquivos para Amazon S3 (e serviços compatíveis) feito em Electron.

![KAWS File Manager: navegação em um bucket, com contas, buckets e o painel de tarefas](docs/screenshot.png)

## Download

**[⬇ Baixar a versão mais recente para Windows](https://github.com/kenyshirata/KAWSFileManager/releases/latest)**: na página da release, baixe o arquivo `KAWS-File-Manager-Setup-<versão>.exe` e execute-o.

O instalador não tem assinatura digital, então o Windows SmartScreen pode avisar sobre "editor desconhecido": clique em **Mais informações → Executar assim mesmo**. Depois de instalado, o app se atualiza sozinho a cada nova versão.

## Novidades da 1.0.7

**Atualizações sem o assistente de instalação**: ao clicar em **Reiniciar e instalar**, o app fecha, instala a nova versão sem as telas do instalador (nada de "Avançar") e abre de novo sozinho, já atualizado. A instalação fica na mesma pasta, e contas e preferências são mantidas.

Vale a partir da 1.0.7: quem atualiza da 1.0.6 ainda vê o instalador uma última vez.

## Novidades da 1.0.6

**Filtrar por uma lista de nomes**: o campo **Filtrar nesta pasta…** encontra vários arquivos de uma vez.

- Separe os nomes com `;`, `,` ou `|` (ex.: `notas.txt; dados.csv`), ou cole uma lista com um nome por linha (do Excel ou de um `.txt`). Aparecem só os arquivos e pastas com esses nomes exatos, sem diferenciar maiúsculas e minúsculas.
- `*` e `?` funcionam como curingas (ex.: `*.csv; foto ?.jpg`). Caminhos e URIs colados (`pasta/arquivo.txt`, `s3://bucket/pasta/arquivo.txt`) usam só o nome do arquivo.
- A barra de status mostra quantos nomes da lista foram encontrados; se faltar algum, clique no aviso para copiar os que não estão na pasta.
- Com um termo só, o filtro continua mostrando os nomes que contêm o texto.

Depois de filtrar, `Ctrl+A` seleciona só os arquivos mostrados, para baixar ou excluir esses arquivos de uma vez.

## Novidades da 1.0.5

Versão de correções e segurança:

- **Renomear não sobrescreve mais outro arquivo**: se o novo nome já existe, o app avisa e não faz nada. Nomes terminados em `/` ou com `//` também são recusados.
- **Download para a raiz de uma unidade** (por exemplo, um pen drive em `E:\`) funciona.
- **Nomes de objeto incompatíveis com o Windows** (com `\`, pontos ou espaços no fim, ou nomes reservados como `CON` e `NUL`) são ajustados no download, sem interromper o resto da pasta.
- **Parar e retomar transferências**: o aviso de conclusão mostra o resultado real.
- **Segurança reforçada**: chamadas internas só da própria página do app, permissões do navegador negadas, *fuses* do Electron no executável e Electron/AWS SDK atualizados — veja [Recursos](#recursos).

Histórico completo nas [Releases](https://github.com/kenyshirata/KAWSFileManager/releases).

## Idiomas

A interface está disponível em 9 idiomas:

| Idioma | Código |
| --- | --- |
| Português (Brasil) | `pt-BR` |
| English | `en` |
| Español | `es` |
| Français | `fr` |
| Deutsch | `de` |
| Italiano | `it` |
| 日本語 | `ja` |
| 한국어 | `ko` |
| 简体中文 | `zh-CN` |

Por padrão o app segue o idioma do Windows (**Automático**); se o idioma do sistema não estiver na lista, usa inglês. Para escolher outro, use o botão 🌐 no rodapé da barra lateral ou **Configurações → Idioma**: a interface muda na hora, sem reiniciar, e a escolha fica salva. Menus, diálogos, mensagens de erro e as janelas de abrir/salvar seguem o idioma escolhido, assim como o formato de datas e números.

O instalador e o desinstalador ainda estão só em português. Encontrou uma tradução estranha ou quer outro idioma? [Abra uma issue](https://github.com/kenyshirata/KAWSFileManager/issues) — veja como em [Traduções](#traduções).

## Recursos

- **Contas**: múltiplas contas com Access Key ID, Secret Access Key, Session Token (opcional), região padrão e endpoint customizado (MinIO, Cloudflare R2, Wasabi, DigitalOcean Spaces, Backblaze B2…). Botão "Testar conexão".
- **Segurança**: segredos criptografados com Electron `safeStorage` (DPAPI no Windows) em `%APPDATA%\KAWS File Manager\accounts.json`; nunca chegam ao processo de interface. Janela com `contextIsolation` + `sandbox` + CSP restritiva; o processo principal só atende chamadas da própria página do app, nega permissões do navegador (câmera, microfone, notificações…) e bloqueia novas janelas e navegação. Downloads só gravam dentro da pasta escolhida (nomes de objeto são ajustados às regras do Windows). O executável é gerado com os *fuses* do Electron que impedem usá-lo como Node.js e validam a integridade do `app.asar`.
- **Buckets**: listar, criar, excluir; detecção automática de região.
- **External buckets**: buckets de outras contas ou sem permissão `s3:ListAllMyBuckets`, com apelido, região e prefixo inicial (aceita `s3://bucket/pasta/` ou ARN).
- **Arquivos**: navegação por pastas (com carregamento automático de todos os objetos, botão **Parar** e rolagem infinita), botão **Atualizar** (F5), filtro (por parte do nome ou por uma lista de nomes, com curingas `*` e `?`), ordenação, seleção múltipla (Ctrl/Shift), upload de arquivos e pastas (multipart, arrastar e soltar), download (inclusive de pastas inteiras, também direto na raiz de uma unidade), nova pasta, renomear/mover (sem sobrescrever objetos existentes), excluir (recursivo), link temporário (pre-signed URL), copiar S3 URI, propriedades/metadados.
- **Painel inferior** (`Ctrl+J`): tarefas (uploads, downloads e listagens) que podem ser paradas, reiniciadas e canceladas, detalhes do arquivo selecionado (permissões, cabeçalhos, tags, propriedades, pré-visualização, versões) e log de eventos — veja [Painel inferior](#painel-inferior).
- **Layout ajustável**: arraste a borda da barra lateral, das colunas da lista de arquivos e do painel inferior para mudar o tamanho; duplo clique numa borda volta ao padrão (**Exibir → Restaurar largura das colunas** também). Os tamanhos ficam salvos.
- **Configurações** (`Ctrl+,`): janela com as seções **Aparência**, **Idioma** e **Atualizações** — veja [Configurações](#configurações).
- **Temas**: Escuro (padrão, com os azuis do ícone), Sistema (segue o Windows), Claro, Meia-noite, Grafite, Papel e Alto contraste — em **Configurações → Aparência** ou no botão "Tema" no rodapé da barra lateral. A escolha fica salva em `%APPDATA%\KAWS File Manager\settings.json`.
- **Idiomas**: 9 idiomas, seguindo o Windows por padrão e com troca na hora — veja [Idiomas](#idiomas).
- **Atualizações**: o app instalado verifica novas versões nas [Releases do GitHub](https://github.com/kenyshirata/KAWSFileManager/releases) ao abrir e a cada 6 horas (desligável em **Configurações → Atualizações**, que também mostra a versão atual), ou manualmente em **Ajuda → Verificar atualizações**. O download só começa com sua confirmação; depois é só "Reiniciar e instalar": a nova versão é instalada sem as telas do instalador e o app reabre sozinho.
- **Barra de título própria**: menus Arquivo, Editar, Exibir, Conta, Configurações e Ajuda à esquerda; ícone e nome do app centralizados; botões nativos de janela recoloridos conforme o tema.

Atalhos principais: `F5` atualizar · `Backspace` subir · `Enter` abrir/baixar · `F2` renomear · `Delete` excluir · `Ctrl+A` selecionar tudo · `Ctrl+U` enviar arquivos · `Ctrl+D` download · `Ctrl+F` filtrar · `Ctrl+B` barra lateral · `Ctrl+J` painel inferior · `Ctrl+,` configurações · `Alt`/`F10` abrir menus. Lista completa em **Ajuda → Atalhos de teclado** (`Ctrl+/`).

### Painel inferior

Abra e feche com `Ctrl+J`, pelo botão ▾ no canto do painel ou em **Exibir → Painel inferior**. A altura se ajusta arrastando a borda de cima.

- **Tarefas**: cada upload, download e listagem de pasta vira uma linha com tamanho, porcentagem, barra de progresso, status e velocidade. Até 3 transferências rodam ao mesmo tempo; as demais ficam **Na fila**.
  - Clique com o botão direito numa tarefa para **Parar**, **Iniciar** de novo (recomeça do zero), **Cancelar**, **Remover da lista** ou copiar a mensagem de erro.
  - Os botões do rodapé filtram por **Executando**, **Na fila**, **Parados**, **Com erro** (fica vermelho quando há falhas) e **Todos**, com a contagem de cada um.
  - **Iniciar todas**, **Parar todas**, **Cancelar todas** e **Limpar concluídas** agem sobre todas as tarefas.
- **Permissões**, **Cabeçalhos**, **Tags**, **Propriedades**, **Pré-visualização** e **Versões** mostram o arquivo selecionado na lista: ACL, cabeçalhos HTTP, tags, metadados, uma prévia (imagens até 8 MB e os primeiros 64 KB de arquivos de texto) e o histórico de versões. **Recarregar** busca os dados de novo.
- **Log de eventos**: avisos, erros e transferências da sessão, com **Copiar log** e **Limpar log**.

### Configurações

Em **Configurações → Configurações…** (`Ctrl+,`):

- **Aparência**: escolha do tema, com prévia de cada um.
- **Idioma**: Automático (segue o Windows) ou um dos 9 idiomas.
- **Atualizações**: versão atual, verificação de nova versão ao abrir a seção (com download e instalação quando houver) e a opção de verificar automaticamente.

![Janela de Configurações, seção Aparência, com os temas](docs/settings.png)

## Executar a partir do código

```powershell
npm install
npm start
```

## Gerar instalador (Windows)

```powershell
npm run dist
```

O instalador NSIS é gerado em `dist/`.

## Publicar uma nova versão

1. Aumente `version` no `package.json` (ex.: `1.0.0` → `1.1.0`).
2. Gere um token do GitHub com permissão `repo` e publique:

```powershell
$env:GH_TOKEN = "<seu token>"
npm run release
```

O `electron-builder` cria um rascunho de release no GitHub com o instalador e o `latest.yml`. Revise as notas e publique o release — a partir daí os apps instalados oferecem a atualização.

## Traduções

Os textos em português são as próprias chaves: no código, `t('Texto em português')`; no HTML, `data-i18n`. Cada arquivo em `src/i18n/locales/` mapeia o texto em português para a tradução. Ao criar ou mudar um texto, adicione-o em todos os idiomas e rode:

```powershell
npm run check:i18n
```

## Estrutura

```
src/
  main/main.js     janela + handlers IPC
  main/store.js    persistência e criptografia das contas
  main/s3.js       operações S3 (AWS SDK v3) e fila de transferências
  main/updater.js  atualizações automáticas (electron-updater + GitHub Releases)
  main/i18n.js     traduções no processo principal (diálogos e mensagens de erro)
  i18n/            idiomas: núcleo compartilhado + dicionários em locales/
  preload.js       ponte segura (window.api)
  renderer/        interface (HTML/CSS/JS sem framework)
    app.js           janela principal: contas, buckets, lista de arquivos, menus
    panel.js         painel inferior (tarefas, detalhes do arquivo, log de eventos)
    layout.js        tamanhos ajustáveis (barra lateral, colunas, painel)
    settings-dialog.js  janela de Configurações
  assets/          ícone do app (icon.svg é a fonte; .png/.ico gerados a partir dele)
```
