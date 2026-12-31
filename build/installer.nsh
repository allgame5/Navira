!macro customHeader
  ; Deutsch
  LangString WELCOME_TITLE ${LANG_GERMAN} "Willkommen beim Navira Launcher"
  LangString WELCOME_TEXT ${LANG_GERMAN} "Dieser Assistent richtet den Navira Launcher auf deinem Computer ein.$\r$\n$\r$\nKlicke auf 'Weiter', um die Installation zu starten."
  LangString FINISH_TITLE ${LANG_GERMAN} "Navira Launcher ist bereit!"
  LangString FINISH_TEXT ${LANG_GERMAN} "Der Navira Launcher wurde erfolgreich installiert. Beim ersten Start hilft dir eine kurze Einrichtung und übernimmt auf Wunsch Instanzen aus anderen Launchern."

  ; Englisch (Standard-Fallback für andere Sprachen)
  LangString WELCOME_TITLE ${LANG_ENGLISH} "Welcome to Navira Launcher"
  LangString WELCOME_TEXT ${LANG_ENGLISH} "This wizard will guide you through the installation of Navira Launcher.$\r$\n$\r$\nClick 'Next' to start the installation."
  LangString FINISH_TITLE ${LANG_ENGLISH} "Navira Launcher is ready!"
  LangString FINISH_TEXT ${LANG_ENGLISH} "Navira Launcher has been successfully installed. A short setup guides you on first launch and can import instances from other launchers."

  ; Die definierten Sprachvariablen an den Wizard übergeben
  !define MUI_WELCOMEPAGE_TITLE "$(WELCOME_TITLE)"
  !define MUI_WELCOMEPAGE_TEXT "$(WELCOME_TEXT)"
  !define MUI_FINISHPAGE_TITLE "$(FINISH_TITLE)"
  !define MUI_FINISHPAGE_TEXT "$(FINISH_TEXT)"
!macroend

!macro customInit
  ; Hier kannst du bei Bedarf später noch eigene Prüfungen ergänzen.
!macroend
