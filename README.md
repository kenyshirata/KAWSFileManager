# KAWS File Manager

Gerenciador de arquivos para Amazon S3 (e serviços compatíveis) feito em Electron.

## Recursos

- **Contas**: múltiplas contas com Access Key ID, Secret Access Key, Session Token (opcional), região padrão e endpoint customizado (MinIO, Cloudflare R2, Wasabi, DigitalOcean Spaces, Backblaze B2…). Botão "Testar conexão".
- **Segurança**: segredos criptografados com Electron `safeStorage` (DPAPI no Windows) em `%APPDATA%\KAWS File Manager\accounts.json`; nunca chegam ao processo de interface. Janela com `contextIsolation` + `sandbox` + CSP.
- **Buckets**: listar, criar, excluir; detecção automática de região.
- **External buckets**: buckets de outras contas ou sem permissão `s3:ListAllMyBuckets`, com apelido, região e prefixo inicial (aceita `s3://bucket/pasta/` ou ARN).
- **Arquivos**: navegação por pastas, filtro, ordenação, seleção múltipla (Ctrl/Shift), upload de arquivos e pastas (multipart, arrastar e soltar), download (inclusive de pastas inteiras), nova pasta, renomear/mover, excluir (recursivo), link temporário (pre-signed URL), copiar S3 URI, propriedades/metadados.
- **Transferências**: painel com progresso, 3 transferências paralelas, cancelamento.
- **Temas**: Escuro (padrão, com os azuis do ícone), Sistema (segue o Windows), Claro, Meia-noite, Grafite, Papel e Alto contraste — botão "Tema" no rodapé da barra lateral. A escolha fica salva em `%APPDATA%\KAWS File Manager\settings.json`.

- **Barra de título própria**: menus Arquivo, Editar, Exibir, Conta, Configurações e Ajuda à esquerda; ícone e nome do app centralizados; botões nativos de janela recoloridos conforme o tema.

Atalhos principais: `F5` atualizar · `Backspace` subir · `Enter` abrir/baixar · `F2` renomear · `Delete` excluir · `Ctrl+A` selecionar tudo · `Ctrl+U` enviar arquivos · `Ctrl+D` download · `Ctrl+F` filtrar · `Ctrl+B` barra lateral · `Ctrl+J` transferências · `Alt`/`F10` abrir menus. Lista completa em **Ajuda → Atalhos de teclado** (`Ctrl+/`).

## Executar

```powershell
npm install
npm start
```

## Gerar instalador (Windows)

```powershell
npm run dist
```

O instalador NSIS é gerado em `dist/`.

## Estrutura

```
src/
  main/main.js     janela + handlers IPC
  main/store.js    persistência e criptografia das contas
  main/s3.js       operações S3 (AWS SDK v3) e fila de transferências
  preload.js       ponte segura (window.api)
  renderer/        interface (HTML/CSS/JS sem framework)
  assets/          ícone do app (icon.svg é a fonte; .png/.ico gerados a partir dele)
```
