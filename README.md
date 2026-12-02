# KAWS File Manager

Gerenciador de arquivos para Amazon S3 (e serviços compatíveis) feito em Electron.

![KAWS File Manager: navegação em um bucket, com contas, buckets e transferências](docs/screenshot.png)

## Download

**[⬇ Baixar a versão mais recente para Windows](https://github.com/kenyshirata/KAWSFileManager/releases/latest)**: na página da release, baixe o arquivo `KAWS-File-Manager-Setup-<versão>.exe` e execute-o.

O instalador não tem assinatura digital, então o Windows SmartScreen pode avisar sobre "editor desconhecido": clique em **Mais informações → Executar assim mesmo**. Depois de instalado, o app se atualiza sozinho a cada nova versão.

## Recursos

- **Contas**: múltiplas contas com Access Key ID, Secret Access Key, Session Token (opcional), região padrão e endpoint customizado (MinIO, Cloudflare R2, Wasabi, DigitalOcean Spaces, Backblaze B2…). Botão "Testar conexão".
- **Segurança**: segredos criptografados com Electron `safeStorage` (DPAPI no Windows) em `%APPDATA%\KAWS File Manager\accounts.json`; nunca chegam ao processo de interface. Janela com `contextIsolation` + `sandbox` + CSP.
- **Buckets**: listar, criar, excluir; detecção automática de região.
- **External buckets**: buckets de outras contas ou sem permissão `s3:ListAllMyBuckets`, com apelido, região e prefixo inicial (aceita `s3://bucket/pasta/` ou ARN).
- **Arquivos**: navegação por pastas (com carregamento automático de todos os objetos, botão **Parar** e rolagem infinita), botão **Atualizar** (F5), filtro, ordenação, seleção múltipla (Ctrl/Shift), upload de arquivos e pastas (multipart, arrastar e soltar), download (inclusive de pastas inteiras), nova pasta, renomear/mover, excluir (recursivo), link temporário (pre-signed URL), copiar S3 URI, propriedades/metadados.
- **Transferências**: painel com progresso, 3 transferências paralelas, cancelamento.
- **Temas**: Escuro (padrão, com os azuis do ícone), Sistema (segue o Windows), Claro, Meia-noite, Grafite, Papel e Alto contraste — botão "Tema" no rodapé da barra lateral. A escolha fica salva em `%APPDATA%\KAWS File Manager\settings.json`.
- **Idiomas**: Português (Brasil), English, Español, Français, Deutsch, Italiano, 日本語, 한국어 e 简体中文. Por padrão segue o idioma do Windows; troque no botão de idioma no rodapé da barra lateral ou em **Configurações → Idioma…** (a interface muda na hora).
- **Atualizações**: o app instalado verifica novas versões nas [Releases do GitHub](https://github.com/kenyshirata/KAWSFileManager/releases) ao abrir e a cada 6 horas (desligável em **Configurações**), ou manualmente em **Ajuda → Verificar atualizações**. O download só começa com sua confirmação; depois é só "Reiniciar e instalar".
- **Barra de título própria**: menus Arquivo, Editar, Exibir, Conta, Configurações e Ajuda à esquerda; ícone e nome do app centralizados; botões nativos de janela recoloridos conforme o tema.

Atalhos principais: `F5` atualizar · `Backspace` subir · `Enter` abrir/baixar · `F2` renomear · `Delete` excluir · `Ctrl+A` selecionar tudo · `Ctrl+U` enviar arquivos · `Ctrl+D` download · `Ctrl+F` filtrar · `Ctrl+B` barra lateral · `Ctrl+J` transferências · `Alt`/`F10` abrir menus. Lista completa em **Ajuda → Atalhos de teclado** (`Ctrl+/`).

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
  assets/          ícone do app (icon.svg é a fonte; .png/.ico gerados a partir dele)
```
