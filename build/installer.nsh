; Range-tables, le petit programme qui range les tables de poker, a son propre dossier et son raccourci dans le menu
; Démarrer : on l'ouvre sans Pokboost, qui contient un solveur et doit rester fermé pendant une partie.

!macro customInstall
  CreateDirectory "$LOCALAPPDATA\Range-tables"
  CopyFiles /SILENT "$INSTDIR\resources\range-tables\Range-tables.exe" "$LOCALAPPDATA\Range-tables\Range-tables.exe"
  CreateShortCut "$SMPROGRAMS\Ranger mes tables.lnk" "$LOCALAPPDATA\Range-tables\Range-tables.exe" "" "$LOCALAPPDATA\Range-tables\Range-tables.exe" 0 SW_SHOWNORMAL "" "Ranger les tables de poker ouvertes sur l'écran"
!macroend

!macro customUnInstall
  ; Une mise à jour désinstalle d'abord l'ancienne version : on ne touche alors ni au programme ni à ses réglages.
  ${ifNot} ${isUpdated}
    Delete "$SMPROGRAMS\Ranger mes tables.lnk"
    Delete "$LOCALAPPDATA\Range-tables\Range-tables.exe"
    RMDir "$LOCALAPPDATA\Range-tables"
    Delete "$APPDATA\Range-tables\reglages.txt"
    RMDir "$APPDATA\Range-tables"
  ${endIf}
!macroend
