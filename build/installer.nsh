; Ganchos do NSIS para o instalador do KAWS File Manager (electron-builder).

; Desinstalação: pergunta se o usuário quer remover também todos os dados do
; app (contas com credenciais criptografadas, tema, preferências e caches).
; Não pergunta durante atualizações (o instalador novo desinstala o antigo com
; --updated) nem em modo silencioso — nesses casos os dados são preservados.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
      "Deseja remover também todos os dados do ${PRODUCT_NAME}?$\r$\n$\r$\nIsso apaga as contas cadastradas (incluindo as credenciais salvas), o tema e as preferências.$\r$\n$\r$\nEsta ação não pode ser desfeita." \
      /SD IDNO IDNO kawsKeepData
      ; os dados do Electron ficam sempre no perfil do usuário atual
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      RMDir /r "$APPDATA\${PRODUCT_NAME}"
      RMDir /r "$APPDATA\KFileManager AWS"
      !ifdef APP_PACKAGE_NAME
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
      !endif
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    kawsKeepData:
  ${endIf}
!macroend
