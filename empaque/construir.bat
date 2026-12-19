@echo off
rem (c) 2026 iArtLabs / Javier Arturo Torres Casillas
rem Empaca BeeDocs en Windows. Uso: empaque\construir.bat [escritorio^|android^|todo]
rem Todo cache y salida va a BEEDOCS_BUILD (por defecto la carpeta build\ del repo).
rem Para no llenar C:, ponlo en otro disco:  set BEEDOCS_BUILD=D:\BeeDocs-build
setlocal
cd /d "%~dp0.."
if "%BEEDOCS_BUILD%"=="" set BEEDOCS_BUILD=%CD%\build
if "%BEEDOCS_NODO%"=="" set BEEDOCS_NODO=node22
set PKG_CACHE_PATH=%BEEDOCS_BUILD%\pkg-cache
set npm_config_cache=%BEEDOCS_BUILD%\npm-cache
set TEMP=%BEEDOCS_BUILD%\tmp
set TMP=%BEEDOCS_BUILD%\tmp
mkdir "%PKG_CACHE_PATH%" "%npm_config_cache%" "%TEMP%" dist 2>nul
set QUE=%1
if "%QUE%"=="" set QUE=escritorio
if "%QUE%"=="escritorio" goto escritorio
if "%QUE%"=="android" goto android
if "%QUE%"=="todo" goto escritorio
echo Uso: construir.bat [escritorio^|android^|todo]
exit /b 2

:escritorio
set OLLAMA_URL=http://127.0.0.1:9
call npm test || exit /b 1
set OLLAMA_URL=
call npm install --prefix "%BEEDOCS_BUILD%\herramientas" --no-save --no-package-lock --silent @yao-pkg/pkg || exit /b 1
call "%BEEDOCS_BUILD%\herramientas\node_modules\.bin\pkg.cmd" . -t %BEEDOCS_NODO%-win-x64,%BEEDOCS_NODO%-linux-x64,%BEEDOCS_NODO%-macos-x64,%BEEDOCS_NODO%-macos-arm64 --no-bytecode --public --out-path dist || exit /b 1
echo Listo: dist\  (macOS va sin firmar: ver MANUAL.md)
if "%QUE%"=="todo" goto android
exit /b 0

:android
set GRADLE_USER_HOME=%BEEDOCS_BUILD%\gradle-home
if "%ANDROID_HOME%"=="" (echo Falta ANDROID_HOME ^(SDK con platforms\android-35^) & exit /b 1)
if "%JAVA_HOME%"=="" (echo Falta JAVA_HOME ^(JDK 17+^) & exit /b 1)
where gradle >nul 2>nul || (echo Falta gradle 8.11+ en el PATH & exit /b 1)
set SDKFWD=%ANDROID_HOME:\=/%
echo sdk.dir=%SDKFWD%> android\local.properties
pushd android
call gradle --no-daemon assembleDebug || (popd & exit /b 1)
popd
copy /y android\app\build\outputs\apk\debug\app-debug.apk dist\BeeDocs-android.apk
echo Listo: dist\BeeDocs-android.apk
exit /b 0
