!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "nsDialogs.nsh"

!ifndef BUILD_UNINSTALLER
  Var vbMaintDialog
  Var vbMaintLabel
  Var vbMaintRadioUpdate
  Var vbMaintRadioUninstall
  Var vbMaintUpdateDesc
  Var vbMaintUninstallDesc
  Var vbExistingVersion
  Var vbExistingInstallDir
  Var vbExistingUninstallExe
  Var vbExistingIsAllUsers
  Var vbChoseUpdate

  !macro customInstallMode
    ; When updating an existing installation, preserve its original per-user / all-users scope automatically
    ${If} $vbChoseUpdate == "1"
      ${If} $vbExistingIsAllUsers == "1"
        StrCpy $isForceMachineInstall "1"
      ${Else}
        StrCpy $isForceCurrentInstall "1"
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customWelcomePage
    PageEx custom
      PageCallbacks vbMaintenancePageCreate vbMaintenancePageLeave
      Caption " "
    PageExEnd

    Function vbMaintenancePageCreate
      ; Skip maintenance prompt during elevated UAC child run or silent updates
      ${If} ${UAC_IsInnerInstance}
      ${OrIf} ${Silent}
        Abort
      ${EndIf}

      StrCpy $vbExistingInstallDir ""
      StrCpy $vbExistingVersion ""
      StrCpy $vbExistingUninstallExe ""
      StrCpy $vbExistingIsAllUsers "0"
      StrCpy $vbChoseUpdate "0"

      ${If} $hasPerUserInstallation == "1"
      ${AndIf} $perUserInstallationFolder != ""
        StrCpy $vbExistingInstallDir "$perUserInstallationFolder"
        StrCpy $vbExistingIsAllUsers "0"
        ReadRegStr $vbExistingVersion HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
      ${ElseIf} $hasPerMachineInstallation == "1"
      ${AndIf} $perMachineInstallationFolder != ""
        StrCpy $vbExistingInstallDir "$perMachineInstallationFolder"
        StrCpy $vbExistingIsAllUsers "1"
        ReadRegStr $vbExistingVersion HKLM "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
      ${EndIf}

      ; Fresh installation — skip maintenance page and go straight to install flow
      ${If} $vbExistingInstallDir == ""
        Abort
      ${EndIf}

      StrCpy $vbExistingUninstallExe "$vbExistingInstallDir\${UNINSTALL_FILENAME}"

      !insertmacro MUI_HEADER_TEXT "Vexelboard is Already Installed" "Choose whether to update to v${VERSION} or uninstall Vexelboard."

      nsDialogs::Create 1018
      Pop $vbMaintDialog
      ${If} $vbMaintDialog == error
        Abort
      ${EndIf}

      ${If} $vbExistingVersion != ""
        ${NSD_CreateLabel} 0 4u 100% 38u "Vexelboard v$vbExistingVersion is already installed on this computer.$\r$\nLocation: $vbExistingInstallDir$\r$\n$\r$\nSelect an action below and click Next:"
      ${Else}
        ${NSD_CreateLabel} 0 4u 100% 38u "An existing Vexelboard installation was found at:$\r$\n$vbExistingInstallDir$\r$\n$\r$\nSelect an action below and click Next:"
      ${EndIf}
      Pop $vbMaintLabel

      ${NSD_CreateRadioButton} 8u 50u 95% 14u "Update / Reinstall Vexelboard to v${VERSION} (Recommended)"
      Pop $vbMaintRadioUpdate
      ${NSD_Check} $vbMaintRadioUpdate

      ${NSD_CreateLabel} 20u 65u 90% 22u "Updates the application to v${VERSION} in place while keeping your projects, boards, chat history, and local Knowledge Studio data."
      Pop $vbMaintUpdateDesc

      ${NSD_CreateRadioButton} 8u 94u 95% 14u "Uninstall Vexelboard from this computer"
      Pop $vbMaintRadioUninstall

      ${NSD_CreateLabel} 20u 109u 90% 22u "Removes Vexelboard and its desktop/Start Menu shortcuts using the installed uninstaller."
      Pop $vbMaintUninstallDesc

      ${IfNot} ${FileExists} "$vbExistingUninstallExe"
        EnableWindow $vbMaintRadioUninstall 0
      ${EndIf}

      nsDialogs::Show
    FunctionEnd

    Function vbMaintenancePageLeave
      ${NSD_GetState} $vbMaintRadioUninstall $0
      ${If} $0 == ${BST_CHECKED}
        ${If} ${FileExists} "$vbExistingUninstallExe"
          ${If} $vbExistingIsAllUsers == "1"
            ExecShell "runas" "$vbExistingUninstallExe"
          ${Else}
            Exec '"$vbExistingUninstallExe"'
          ${EndIf}
          Quit
        ${Else}
          MessageBox MB_OK|MB_ICONEXCLAMATION "Could not find the uninstaller at $vbExistingUninstallExe. Please uninstall Vexelboard via Windows Settings -> Apps."
          Abort
        ${EndIf}
      ${Else}
        ; Preserve existing scope & install directory so the upgrade updates cleanly in place
        StrCpy $vbChoseUpdate "1"
        ${If} $vbExistingInstallDir != ""
          StrCpy $INSTDIR "$vbExistingInstallDir"
        ${EndIf}
      ${EndIf}
    FunctionEnd
  !macroend

  ; Case-insensitive substring check:
  ; Push <haystack> ; Push <needle> ; Call vbStrContains ; Pop <out: "1" or "">
  Function vbStrContains
    Exch $R1 ; needle
    Exch 1
    Exch $R0 ; haystack
    Push $R2
    Push $R3
    Push $R4
    Push $R5
    Push $R6

    StrCpy $R6 ""
    StrLen $R2 $R1
    StrLen $R3 $R0
    StrCpy $R4 0

    ${If} $R2 > 0
    ${AndIf} $R3 >= $R2
      loop_contains:
        StrCpy $R5 $R0 $R2 $R4
        StrCmp $R5 $R1 found_contains
        IntOp $R4 $R4 + 1
        IntOp $R5 $R4 + $R2
        ${If} $R5 <= $R3
          Goto loop_contains
        ${EndIf}
    ${EndIf}
    Goto done_contains

    found_contains:
      StrCpy $R6 "1"

    done_contains:
    StrCpy $R1 $R6
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R0
    Exch $R1
  FunctionEnd

  ; Wildcard path existence check (e.g. Microsoft Store MSIX package prefixes):
  ; Push <pattern> ; Call vbWildcardExists ; Pop <out: "1" or "">
  Function vbWildcardExists
    Exch $R0 ; pattern
    Push $R1
    Push $R2
    Push $R3

    StrCpy $R3 ""
    FindFirst $R1 $R2 "$R0"
    loop_wildcard:
      StrCmp $R2 "" done_wildcard
      StrCmp $R2 "." next_wildcard
      StrCmp $R2 ".." next_wildcard
        StrCpy $R3 "1"
        Goto done_wildcard
      next_wildcard:
        FindNext $R1 $R2
        Goto loop_wildcard
    done_wildcard:
    FindClose $R1

    StrCpy $R0 $R3
    Pop $R3
    Pop $R2
    Pop $R1
    Exch $R0
  FunctionEnd

  ; Copy every bundled skill directory (containing SKILL.md) from $INSTDIR\resources\skills
  ; into the given global skills root directory:
  ; Push <targetSkillsDir> ; Call vbCopyBundledSkillsToDir
  Function vbCopyBundledSkillsToDir
    Exch $R0 ; targetSkillsDir
    Push $R1 ; FindFirst handle
    Push $R2 ; entry name
    Push $R3 ; source skill dir
    Push $R4 ; dest skill dir

    ${IfNot} ${FileExists} "$INSTDIR\resources\skills\*.*"
      Goto copy_skills_done
    ${EndIf}

    CreateDirectory "$R0"
    FindFirst $R1 $R2 "$INSTDIR\resources\skills\*"
    copy_skills_loop:
      StrCmp $R2 "" copy_skills_close
      StrCmp $R2 "." copy_skills_next
      StrCmp $R2 ".." copy_skills_next
        StrCpy $R3 "$INSTDIR\resources\skills\$R2"
        ${If} ${FileExists} "$R3\SKILL.md"
          StrCpy $R4 "$R0\$R2"
          CreateDirectory "$R4"
          CopyFiles /SILENT "$R3\*.*" "$R4"
          DetailPrint "Installed Vexelboard skill '$R2' to $R4"
        ${EndIf}
      copy_skills_next:
        FindNext $R1 $R2
        Goto copy_skills_loop
    copy_skills_close:
    FindClose $R1

    copy_skills_done:
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Pop $R0
  FunctionEnd

  ; Detect installed AI desktop applications (Antigravity/Gemini, Claude, ChatGPT/OpenAI Codex),
  ; install all bundled Vexelboard skills globally, and register Vexelboard's MCP endpoint.
  Function vbInstallGlobalSkills
    Push $0
    Push $1
    Push $R0 ; USERPROFILE
    Push $R1 ; LOCALAPPDATA
    Push $R2 ; APPDATA
    Push $R3 ; ProgramFiles
    Push $R4 ; detected flag
    Push $R5 ; gemini detected
    Push $R6 ; claude detected
    Push $R7 ; openai detected

    StrCpy $R5 "0"
    StrCpy $R6 "0"
    StrCpy $R7 "0"

    ${IfNot} ${FileExists} "$INSTDIR\resources\skills\*.*"
      DetailPrint "No bundled skills found under $INSTDIR\resources\skills; skipping global skill install."
      Goto install_global_done
    ${EndIf}

    ReadEnvStr $R0 "USERPROFILE"
    ${If} $R0 == ""
      StrCpy $R0 "$PROFILE"
    ${EndIf}
    ${If} $R0 == ""
      DetailPrint "USERPROFILE is empty; skipping global skill install."
      Goto install_global_done
    ${EndIf}

    ReadEnvStr $R1 "LOCALAPPDATA"
    ReadEnvStr $R2 "APPDATA"
    ReadEnvStr $R3 "ProgramFiles"

    ; 1. Google Antigravity / Gemini
    StrCpy $R4 "0"
    ${If} ${FileExists} "$R0\.gemini\*.*"
    ${OrIf} ${FileExists} "$R1\Programs\Antigravity\*.*"
    ${OrIf} ${FileExists} "$R1\Antigravity\*.*"
    ${OrIf} ${FileExists} "$R2\Antigravity\*.*"
    ${OrIf} ${FileExists} "$R3\Antigravity\*.*"
      StrCpy $R4 "1"
    ${EndIf}
    ${If} $R4 == "1"
      StrCpy $R5 "1"
      DetailPrint "Detected Antigravity / Gemini — installing global Vexelboard skills..."
      Push "$R0\.gemini\config\skills"
      Call vbCopyBundledSkillsToDir
      ${If} ${FileExists} "$R0\.gemini\skills\*.*"
        Push "$R0\.gemini\skills"
        Call vbCopyBundledSkillsToDir
      ${EndIf}
    ${EndIf}

    ; 2. Anthropic Claude Desktop / Claude Code
    StrCpy $R4 "0"
    ${If} ${FileExists} "$R0\.claude\*.*"
    ${OrIf} ${FileExists} "$R2\Claude\*.*"
    ${OrIf} ${FileExists} "$R1\AnthropicClaude\*.*"
    ${OrIf} ${FileExists} "$R1\Programs\Claude\*.*"
    ${OrIf} ${FileExists} "$R1\Programs\claude-desktop\*.*"
    ${OrIf} ${FileExists} "$R3\Claude\*.*"
      StrCpy $R4 "1"
    ${ElseIf} $R1 != ""
      Push "$R1\Packages\Claude_*"
      Call vbWildcardExists
      Pop $0
      ${If} $0 == "1"
        StrCpy $R4 "1"
      ${EndIf}
    ${EndIf}
    ${If} $R4 == "1"
      StrCpy $R6 "1"
      DetailPrint "Detected Claude — installing global Vexelboard skills..."
      Push "$R0\.claude\skills"
      Call vbCopyBundledSkillsToDir
    ${EndIf}

    ; 3. OpenAI ChatGPT / Codex Desktop
    StrCpy $R4 "0"
    ${If} ${FileExists} "$R0\.codex\*.*"
    ${OrIf} ${FileExists} "$R0\.openai\*.*"
    ${OrIf} ${FileExists} "$R0\.chatgpt\*.*"
    ${OrIf} ${FileExists} "$R2\ChatGPT\*.*"
    ${OrIf} ${FileExists} "$R1\ChatGPT\*.*"
    ${OrIf} ${FileExists} "$R1\Programs\ChatGPT\*.*"
    ${OrIf} ${FileExists} "$R1\Programs\Codex\*.*"
    ${OrIf} ${FileExists} "$R2\Codex\*.*"
      StrCpy $R4 "1"
    ${ElseIf} $R1 != ""
      Push "$R1\Packages\OpenAI.ChatGPT-Desktop*"
      Call vbWildcardExists
      Pop $0
      ${If} $0 == "1"
        StrCpy $R4 "1"
      ${EndIf}
    ${EndIf}
    ${If} $R4 == "1"
      StrCpy $R7 "1"
      DetailPrint "Detected ChatGPT / OpenAI Codex — installing global Vexelboard skills..."
      Push "$R0\.codex\skills"
      Call vbCopyBundledSkillsToDir
      Push "$R0\.agents\skills"
      Call vbCopyBundledSkillsToDir
      ${If} ${FileExists} "$R0\.chatgpt\*.*"
        Push "$R0\.chatgpt\skills"
        Call vbCopyBundledSkillsToDir
      ${EndIf}
    ${EndIf}

    ; Auto-register Vexelboard MCP server for detected AI desktop applications
    ${If} $R5 == "1"
    ${OrIf} $R6 == "1"
    ${OrIf} $R7 == "1"
      InitPluginsDir
      File "/oname=$PLUGINSDIR\configure-mcp.ps1" "${BUILD_RESOURCES_DIR}\win\configure-mcp.ps1"
      DetailPrint "Registering Vexelboard MCP server for detected AI applications..."
      nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\configure-mcp.ps1" -Action install -HomeDir "$R0" -AppDataDir "$R2" -Gemini $R5 -Claude $R6 -OpenAI $R7'
      Pop $0
    ${EndIf}

    install_global_done:
    Pop $R7
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Pop $R0
    Pop $1
    Pop $0
  FunctionEnd

  !macro customInstall
    ; Register Vexelboard in Windows App Paths so Start/Search and Win+R resolve it immediately
    WriteRegStr SHELL_CONTEXT "Software\Microsoft\Windows\CurrentVersion\App Paths\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    WriteRegStr SHELL_CONTEXT "Software\Microsoft\Windows\CurrentVersion\App Paths\${APP_EXECUTABLE_FILENAME}" "Path" "$INSTDIR"

    ; Add $INSTDIR to Windows PATH (HKLM for all-users install, HKCU for per-user install)
    ${If} $installMode == "all"
      ReadRegStr $0 HKLM "SYSTEM\CurrentControlSet\Control\Session Manager\Environment" "Path"
    ${Else}
      ReadRegStr $0 HKCU "Environment" "Path"
    ${EndIf}

    Push ";$0;"
    Push ";$INSTDIR;"
    Call vbStrContains
    Pop $1

    ${If} $1 == ""
      ${If} $0 == ""
        StrCpy $0 "$INSTDIR"
      ${Else}
        StrCpy $0 "$0;$INSTDIR"
      ${EndIf}

      ${If} $installMode == "all"
        WriteRegExpandStr HKLM "SYSTEM\CurrentControlSet\Control\Session Manager\Environment" "Path" "$0"
      ${Else}
        WriteRegExpandStr HKCU "Environment" "Path" "$0"
      ${EndIf}
      SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=3000
    ${EndIf}

    ; Auto-detect Antigravity/Gemini, Claude, and ChatGPT/OpenAI Codex and install global skills
    Call vbInstallGlobalSkills

    ; Notify Windows Shell / Start Menu index immediately
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
  !macroend
!endif

!ifdef BUILD_UNINSTALLER
  ; Remove an exact ;-delimited path entry from PATH:
  ; Push <path> ; Push <entry> ; Call un.vbRemoveFromPath ; Pop <newPath>
  Function un.vbRemoveFromPath
    Exch $R1 ; entry to remove
    Exch 1
    Exch $R0 ; existing PATH
    Push $R2
    Push $R3
    Push $R4
    Push $R5
    Push $R6

    StrCpy $R2 "" ; result
    StrCpy $R3 "" ; current token
    StrLen $R4 $R0
    StrCpy $R5 0

    loop_split:
      ${If} $R5 >= $R4
        Goto flush_last
      ${EndIf}
      StrCpy $R6 $R0 1 $R5
      IntOp $R5 $R5 + 1
      StrCmp $R6 ";" 0 append_char
        ${If} $R3 != ""
          StrCmp $R3 $R1 skip_token
            ${If} $R2 == ""
              StrCpy $R2 $R3
            ${Else}
              StrCpy $R2 "$R2;$R3"
            ${EndIf}
          skip_token:
          StrCpy $R3 ""
        ${EndIf}
        Goto loop_split
      append_char:
        StrCpy $R3 "$R3$R6"
        Goto loop_split

    flush_last:
      ${If} $R3 != ""
        StrCmp $R3 $R1 done_split
          ${If} $R2 == ""
            StrCpy $R2 $R3
          ${Else}
            StrCpy $R2 "$R2;$R3"
          ${EndIf}
      ${EndIf}

    done_split:
    StrCpy $R1 $R2
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R0
    Exch $R1
  FunctionEnd

  ; Remove ONLY the named Vexelboard skill folder from all known global AI skill targets.
  ; Never deletes parent folders or unrelated third-party skills.
  ; Push <homeDir> ; Push <skillName> ; Call un.vbRemoveSkillFromAllTargets
  Function un.vbRemoveSkillFromAllTargets
    Exch $R1 ; skillName
    Exch 1
    Exch $R0 ; homeDir

    ${If} $R0 == ""
    ${OrIf} $R1 == ""
      Goto remove_skill_done
    ${EndIf}

    ${If} ${FileExists} "$R0\.gemini\config\skills\$R1\*.*"
      RMDir /r "$R0\.gemini\config\skills\$R1"
    ${EndIf}
    ${If} ${FileExists} "$R0\.gemini\skills\$R1\*.*"
      RMDir /r "$R0\.gemini\skills\$R1"
    ${EndIf}
    ${If} ${FileExists} "$R0\.claude\skills\$R1\*.*"
      RMDir /r "$R0\.claude\skills\$R1"
    ${EndIf}
    ${If} ${FileExists} "$R0\.codex\skills\$R1\*.*"
      RMDir /r "$R0\.codex\skills\$R1"
    ${EndIf}
    ${If} ${FileExists} "$R0\.agents\skills\$R1\*.*"
      RMDir /r "$R0\.agents\skills\$R1"
    ${EndIf}
    ${If} ${FileExists} "$R0\.chatgpt\skills\$R1\*.*"
      RMDir /r "$R0\.chatgpt\skills\$R1"
    ${EndIf}

    remove_skill_done:
    Pop $R0
    Pop $R1
  FunctionEnd

  !macro customUnInstall
    DeleteRegKey SHELL_CONTEXT "Software\Microsoft\Windows\CurrentVersion\App Paths\${APP_EXECUTABLE_FILENAME}"

    ${If} $installMode == "all"
      ReadRegStr $0 HKLM "SYSTEM\CurrentControlSet\Control\Session Manager\Environment" "Path"
    ${Else}
      ReadRegStr $0 HKCU "Environment" "Path"
    ${EndIf}

    ${If} $0 != ""
      Push "$0"
      Push "$INSTDIR"
      Call un.vbRemoveFromPath
      Pop $1

      ${If} $1 != $0
        ${If} $installMode == "all"
          WriteRegExpandStr HKLM "SYSTEM\CurrentControlSet\Control\Session Manager\Environment" "Path" "$1"
        ${Else}
          WriteRegExpandStr HKCU "Environment" "Path" "$1"
        ${EndIf}
        SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=3000
      ${EndIf}
    ${EndIf}

    ; Clean up globally installed Vexelboard skills and MCP entries only on true uninstall (not in-place update)
    ${IfNot} ${isUpdated}
      Push $0
      Push $R0
      Push $R1
      Push $R2
      Push $R3

      ReadEnvStr $R0 "USERPROFILE"
      ${If} $R0 == ""
        StrCpy $R0 "$PROFILE"
      ${EndIf}
      ReadEnvStr $R3 "APPDATA"

      ${If} $R0 != ""
        ${If} ${FileExists} "$INSTDIR\resources\skills\*.*"
          FindFirst $R1 $R2 "$INSTDIR\resources\skills\*"
          un_skills_loop:
            StrCmp $R2 "" un_skills_close
            StrCmp $R2 "." un_skills_next
            StrCmp $R2 ".." un_skills_next
              ${If} ${FileExists} "$INSTDIR\resources\skills\$R2\SKILL.md"
                Push "$R0"
                Push "$R2"
                Call un.vbRemoveSkillFromAllTargets
              ${EndIf}
            un_skills_next:
              FindNext $R1 $R2
              Goto un_skills_loop
          un_skills_close:
          FindClose $R1
        ${EndIf}

        ; Fallback cleanup for built-in companion skill names if resources/skills is already missing
        Push "$R0"
        Push "vexelboard-canvas"
        Call un.vbRemoveSkillFromAllTargets
        Push "$R0"
        Push "vexelboard-knowledge"
        Call un.vbRemoveSkillFromAllTargets

        ; Remove only Vexelboard's MCP server entry from AI desktop app configs
        InitPluginsDir
        File "/oname=$PLUGINSDIR\configure-mcp.ps1" "${BUILD_RESOURCES_DIR}\win\configure-mcp.ps1"
        nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\configure-mcp.ps1" -Action uninstall -HomeDir "$R0" -AppDataDir "$R3"'
        Pop $0
      ${EndIf}

      Pop $R3
      Pop $R2
      Pop $R1
      Pop $R0
      Pop $0
    ${EndIf}
  !macroend
!endif
