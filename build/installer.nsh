; Zack AI custom NSIS include script (UTF-8 with BOM required by makensis for Arabic RTL)

!macro customHeader
  !ifndef ONE_CLICK
    !ifndef MUI_HEADERIMAGE_BITMAP_RTL
      !define MUI_HEADERIMAGE_BITMAP_RTL "${BUILD_RESOURCES_DIR}\installerHeaderRtl.bmp"
    !endif
    !ifndef MUI_HEADERIMAGE_UNBITMAP_RTL
      !define MUI_HEADERIMAGE_UNBITMAP_RTL "${BUILD_RESOURCES_DIR}\installerHeaderRtl.bmp"
    !endif
    !ifndef MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH
      !define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH "AspectFitHeight"
    !endif
    !ifndef MUI_UNWELCOMEFINISHPAGE_BITMAP_STRETCH
      !define MUI_UNWELCOMEFINISHPAGE_BITMAP_STRETCH "AspectFitHeight"
    !endif
    !ifndef MUI_WELCOMEPAGE_TITLE_3LINES
      !define MUI_WELCOMEPAGE_TITLE_3LINES
    !endif
    !ifndef MUI_FINISHPAGE_TITLE_3LINES
      !define MUI_FINISHPAGE_TITLE_3LINES
    !endif
    !ifndef MUI_ABORTWARNING
      !define MUI_ABORTWARNING
    !endif
  !endif
!macroend

; Localize the assisted Install Mode page (Choose Installation Options / Only for me / All users)
; deterministically for Arabic (LCID 1025) without colliding with electron-builder's async
; generated 0-messages.nsh (which omits Arabic translations and emits warning 6030 if redefined).
!ifndef ONE_CLICK
  !ifndef BUILD_UNINSTALLER
    !macro customWelcomePage
      !insertmacro skipPageIfUpdated
      !insertmacro MUI_PAGE_WELCOME
      ; Next page in assistedInstaller.nsh is PAGE_INSTALL_MODE
      !define MUI_PAGE_CUSTOMFUNCTION_SHOW ZackInstallModeShow
    !macroend

    !macro customPageAfterChangeDir
      Function ZackRefreshArabicInstallModeDesc
        GetDlgItem $0 $HWNDPARENT 1
        SendMessage $MultiUser.InstallModePage.AllUsers ${BM_GETCHECK} 0 0 $1
        ${if} $1 = ${BST_CHECKED}
          ${if} $hasPerMachineInstallation == "1"
            StrCpy $7 "يوجد تثبيت مسبق لجميع المستخدمين: ($perMachineInstallationFolder)$\r$\nسيتم إعادة التثبيت أو الترقية مع الاحتفاظ ببياناتك."
          ${else}
            StrCpy $7 "تثبيت جديد لجميع مستخدمي الجهاز (قد يطلب صلاحيات المسؤول)."
          ${endif}
          ${ifNot} ${UAC_IsAdmin}
            SendMessage $0 ${BCM_SETSHIELD} 0 1
          ${else}
            SendMessage $0 ${BCM_SETSHIELD} 0 0
          ${endif}
        ${else}
          ${if} $hasPerUserInstallation == "1"
            StrCpy $7 "يوجد تثبيت مسبق للمستخدم الحالي: ($perUserInstallationFolder)$\r$\nسيتم إعادة التثبيت أو الترقية مع الاحتفاظ ببياناتك."
          ${else}
            StrCpy $7 "تثبيت جديد للمستخدم الحالي فقط."
          ${endif}
          SendMessage $0 ${BCM_SETSHIELD} 0 0
        ${endif}
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:$7"
      FunctionEnd

      Function ZackArabicInstallModeClick
        Pop $1
        Call ZackRefreshArabicInstallModeDesc
      FunctionEnd

      Function ZackInstallModeShow
        ${if} $LANGUAGE == 1025
          !insertmacro MUI_HEADER_TEXT "خيارات التثبيت" "لمن تريد تثبيت ${PRODUCT_NAME}؟"
          SendMessage $MultiUser.InstallModePage.Text ${WM_SETTEXT} 0 "STR:يرجى اختيار تثبيت البرنامج لجميع مستخدمي الجهاز أو لحسابك الحالي فقط:"
          SendMessage $MultiUser.InstallModePage.AllUsers ${WM_SETTEXT} 0 "STR:لجميع مستخدمي هذا الكمبيوتر"
          System::Call "advapi32::GetUserName(t.r0,*i${NSIS_MAX_STRLEN})i"
          SendMessage $MultiUser.InstallModePage.CurrentUser ${WM_SETTEXT} 0 "STR:للمستخدم الحالي فقط ($0)"
          Call ZackRefreshArabicInstallModeDesc
          ${if} $HasTwoAvailableOptions == "1"
            ${NSD_OnClick} $MultiUser.InstallModePage.CurrentUser ZackArabicInstallModeClick
            ${NSD_OnClick} $MultiUser.InstallModePage.AllUsers ZackArabicInstallModeClick
          ${endif}
        ${endif}
      FunctionEnd
    !macroend
  !else
    !macro customUnWelcomePage
      !insertmacro MUI_UNPAGE_WELCOME
      ; Next page in uninstaller assistedInstaller.nsh is PAGE_INSTALL_MODE
      !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.ZackInstallModeShow
    !macroend

    !macro customUninstallPage
      Function un.ZackRefreshArabicInstallModeDesc
        GetDlgItem $0 $HWNDPARENT 1
        SendMessage $MultiUser.InstallModePage.AllUsers ${BM_GETCHECK} 0 0 $1
        ${if} $1 = ${BST_CHECKED}
          ${if} $hasPerMachineInstallation == "1"
            StrCpy $7 "تثبيت لجميع المستخدمين: ($perMachineInstallationFolder)$\r$\nسيتم إزالة البرنامج."
          ${else}
            StrCpy $7 "إزالة التثبيت المشترك لجميع المستخدمين (يتطلب صلاحيات المسؤول)."
          ${endif}
          ${ifNot} ${UAC_IsAdmin}
            SendMessage $0 ${BCM_SETSHIELD} 0 1
          ${else}
            SendMessage $0 ${BCM_SETSHIELD} 0 0
          ${endif}
        ${else}
          ${if} $hasPerUserInstallation == "1"
            StrCpy $7 "تثبيت للمستخدم الحالي: ($perUserInstallationFolder)$\r$\nسيتم إزالة البرنامج."
          ${else}
            StrCpy $7 "إزالة تثبيت المستخدم الحالي فقط."
          ${endif}
          SendMessage $0 ${BCM_SETSHIELD} 0 0
        ${endif}
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:$7"
      FunctionEnd

      Function un.ZackArabicInstallModeClick
        Pop $1
        Call un.ZackRefreshArabicInstallModeDesc
      FunctionEnd

      Function un.ZackInstallModeShow
        ${if} $LANGUAGE == 1025
          !insertmacro MUI_HEADER_TEXT "خيارات إزالة التثبيت" "أي تثبيت تريد إزالته؟"
          SendMessage $MultiUser.InstallModePage.Text ${WM_SETTEXT} 0 "STR:تم العثور على تثبيت لجميع المستخدمين وتثبيت للمستخدم الحالي.$\r$\nأي تثبيت ترغب في إزالته؟"
          SendMessage $MultiUser.InstallModePage.AllUsers ${WM_SETTEXT} 0 "STR:لجميع مستخدمي هذا الكمبيوتر"
          System::Call "advapi32::GetUserName(t.r0,*i${NSIS_MAX_STRLEN})i"
          SendMessage $MultiUser.InstallModePage.CurrentUser ${WM_SETTEXT} 0 "STR:للمستخدم الحالي فقط ($0)"
          Call un.ZackRefreshArabicInstallModeDesc
          ${if} $HasTwoAvailableOptions == "1"
            ${NSD_OnClick} $MultiUser.InstallModePage.CurrentUser un.ZackArabicInstallModeClick
            ${NSD_OnClick} $MultiUser.InstallModePage.AllUsers un.ZackArabicInstallModeClick
          ${endif}
        ${endif}
      FunctionEnd
    !macroend
  !endif
!endif

!ifdef BUILD_UNINSTALLER
  LangString removeAppDataPrompt 1033 "Uninstall complete.$\r$\n$\r$\nDo you also want to delete your local Zack AI data (chat history, preferences, and saved API keys)?$\r$\n$\r$\nChoose 'No' to keep your personal data intact for future reinstalls."
  LangString removeAppDataPrompt 1025 "اكتملت إزالة التثبيت.$\r$\n$\r$\nهل تريد أيضاً حذف بيانات Zack AI المحلية (سجل المحادثات والتفضيلات ومفاتيح API المحفوظة)؟$\r$\n$\r$\nاختر «لا» للاحتفاظ ببياناتك الشخصية آمنة عند إعادة التثبيت لاحقاً."

  !macro customUnInstall
    ${if} $isDeleteAppData != "1"
      ${ifNot} ${Silent}
        ${ifNot} ${isUpdated}
          MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(removeAppDataPrompt)" IDYES _zack_wipe_appdata IDNO _zack_keep_appdata
          _zack_wipe_appdata:
            ${if} $installMode == "all"
              SetShellVarContext current
            ${endif}
            RMDir /r "$APPDATA\${APP_FILENAME}"
            !ifdef APP_PRODUCT_FILENAME
              RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
            !endif
            !ifdef APP_PACKAGE_NAME
              RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
            !endif
            ${if} $installMode == "all"
              SetShellVarContext all
            ${endif}
          _zack_keep_appdata:
        ${endif}
      ${endif}
    ${endif}
  !macroend
!endif
