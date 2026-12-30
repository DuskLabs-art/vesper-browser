!ifndef BUILD_UNINSTALLER
Var VesperFreshInstall
!macro customInit
  StrCpy $VesperFreshInstall 1
  IfFileExists "$INSTDIR\Vesper.exe" 0 +2
    StrCpy $VesperFreshInstall 0
!macroend
!endif

!macro customInstall
  CreateDirectory "$APPDATA\Vesper Setup"
  FileOpen $0 "$APPDATA\Vesper Setup\open-on-launch" w
  FileWrite $0 "setup"
  FileClose $0
  ${If} $VesperFreshInstall == 1
    FileOpen $0 "$APPDATA\Vesper Setup\fresh-install" w
    FileWrite $0 "fresh"
    FileClose $0
  ${EndIf}

  ; Register Vesper as an available browser for this Windows user.
  WriteRegStr HKCU "Software\RegisteredApplications" "Vesper" "Software\Clients\StartMenuInternet\Vesper\Capabilities"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper" "" "Vesper"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\DefaultIcon" "" "$INSTDIR\Vesper.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\shell\open\command" "" '$\"$INSTDIR\Vesper.exe$\"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\Capabilities" "ApplicationName" "Vesper"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\Capabilities" "ApplicationDescription" "Vesper desktop browser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\Capabilities" "ApplicationIcon" "$INSTDIR\Vesper.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\Capabilities\URLAssociations" "http" "VesperURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Vesper\Capabilities\URLAssociations" "https" "VesperURL"
  WriteRegStr HKCU "Software\Classes\VesperURL" "" "Vesper web link"
  WriteRegStr HKCU "Software\Classes\VesperURL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\VesperURL\DefaultIcon" "" "$INSTDIR\Vesper.exe,0"
  WriteRegStr HKCU "Software\Classes\VesperURL\shell\open\command" "" '$\"$INSTDIR\Vesper.exe$\" $\"%1$\"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\RegisteredApplications" "Vesper"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Vesper"
  DeleteRegKey HKCU "Software\Classes\VesperURL"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
