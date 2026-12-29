; Windows installer for Worship Lyrics, compiled by build-win.js.
; Installs for the current user only, so it needs no administrator password. /S installs silently.

Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"

!define NAME "Worship Lyrics"
!define EXE "Worship Lyrics.exe"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\WorshipLyrics"

Name "${NAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Worship Lyrics"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
; Asks for the language first, each time (Windows' language is preselected, or the last choice).
!define MUI_LANGDLL_ALWAYSSHOW
!define MUI_LANGDLL_WINDOWTITLE "Worship Lyrics"
!define MUI_LANGDLL_INFO "Choisissez la langue.$\r$\nChoose a language."
!define MUI_LANGDLL_REGISTRY_ROOT HKCU
!define MUI_LANGDLL_REGISTRY_KEY "${UNINST}"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_RESERVEFILE_LANGDLL

LangString NEED64 ${LANG_ENGLISH} "Worship Lyrics needs a 64-bit version of Windows."
LangString NEED64 ${LANG_FRENCH} "Worship Lyrics demande une version 64 bits de Windows."
LangString BUSY ${LANG_ENGLISH} "Worship Lyrics is still running. Quit it from its icon next to the clock, then try again."
LangString BUSY ${LANG_FRENCH} "Worship Lyrics est encore ouvert. Quittez-le depuis son icône près de l'horloge, puis réessayez."

; Asks a running copy to close (it ends the NDI feed cleanly), then waits until its file is free.
!macro CloseApp un
Function ${un}CloseApp
  IfFileExists "$INSTDIR\${EXE}" 0 done
  ExecWait '"$INSTDIR\${EXE}" --quit'
  StrCpy $1 0
  try:
    ClearErrors
    FileOpen $0 "$INSTDIR\${EXE}" a
    IfErrors 0 free
    IntOp $1 $1 + 1
    IntCmp $1 40 busy
    Sleep 500
    Goto try
  busy:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(BUSY)" /SD IDCANCEL IDRETRY again
    SetErrorLevel 2
    Quit
  again:
    StrCpy $1 0
    Goto try
  free:
    FileClose $0
  done:
FunctionEnd
!macroend
!insertmacro CloseApp ""
!insertmacro CloseApp "un."

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(NEED64)" /SD IDOK
    Quit
  ${EndIf}
  !insertmacro MUI_LANGDLL_DISPLAY
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
FunctionEnd

Function Launch
  Exec '"$INSTDIR\${EXE}"'
FunctionEnd

Section
  Call CloseApp
  ; A clean folder each time: nothing of an older version stays behind. Settings are kept elsewhere.
  IfFileExists "$INSTDIR\${EXE}" 0 +2
    RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${APP_DIR}/*"
  ; The app starts in the language chosen here (a silent install leaves the choice to the app).
  ${IfNot} ${Silent}
    StrCpy $0 "en"
    ${If} $LANGUAGE == ${LANG_FRENCH}
      StrCpy $0 "fr"
    ${EndIf}
    FileOpen $1 "$INSTDIR\resources\app\language.txt" w
    FileWrite $1 $0
    FileClose $1
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${EXE}"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" "$0"
SectionEnd

; The saved look and settings (%APPDATA%\Worship Lyrics) stay, for a later install.
Section "Uninstall"
  Call un.CloseApp
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "WorshipLyrics.App"
  DeleteRegKey HKCU "${UNINST}"
  RMDir /r "$APPDATA\Worship Lyrics\instances"
  IfFileExists "$INSTDIR\${EXE}" 0 +2
    RMDir /r "$INSTDIR"
SectionEnd
