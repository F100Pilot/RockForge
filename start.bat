@echo off
REM Launches RockForge locally (no Docker) in a single window.
REM Steps: git pull, install/update the dependencies when pyproject.toml changed,
REM Redis + the Celery worker in the background (logs in .\logs\), the API in
REM the foreground here, and the page opened in Chrome. Ctrl+C (or closing the
REM tab) stops the API; the background processes are then stopped too.
REM Requires: Python 3.11. Redis is optional: with Memurai
REM (https://www.memurai.com/) installed as a service, or a 'redis-server' on
REM PATH, the tasks run in a separate Celery worker; without it they run
REM inside the API process (ROCKFORGE_WORKER_MODE=inprocess).

setlocal enabledelayedexpansion
cd /d "%~dp0"
if not exist logs mkdir logs
set "PORT=8000"

if /i "%~1"=="--atualizado" goto :prepare
echo A atualizar o codigo / Updating the code (git pull)...
where git >nul 2>&1
if errorlevel 1 (
  echo AVISO: git nao encontrado. Vai ser usada a versao local.
  echo WARNING: git not found. Using the local version.
  goto :prepare
)
REM No automatic git clean-up (gc) at start: on Windows it fails with
REM "Unlink of file ... failed. Should I try again? y/n" when another program has
REM the .git files open, and keeps asking.
git -c gc.auto=0 -c maintenance.auto=false pull --ff-only
if errorlevel 1 (
  echo AVISO: git pull falhou. Vai ser usada a versao local.
  echo WARNING: git pull failed. Using the local version.
  goto :prepare
)
REM cmd reads this file while running it: restart with the version just pulled.
call "%~f0" --atualizado
exit /b

:prepare

REM Use the project's virtualenv when present (children inherit the PATH).
if exist .venv\Scripts\activate.bat call .venv\Scripts\activate.bat

REM The ML stack requires Python 3.11 (tensorflow wheel ceiling). Prefer an
REM explicit 3.11 via the py launcher when the default python is another
REM version (no virtualenv needed).
set "PY=python"
py -3.11 -c "" >nul 2>&1
if not errorlevel 1 set "PY=py -3.11"
REM No py launcher (or it does not list 3.11): try where python.org and winget
REM put a 3.11, per user and for all users.
set "PY311="
if exist "%ProgramFiles%\Python311\python.exe" set "PY311=%ProgramFiles%\Python311\python.exe"
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PY311=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if "%PY%"=="python" if defined PY311 set PY="%PY311%"
%PY% --version >nul 2>&1
if errorlevel 1 (
  echo ERRO: Python nao encontrado. Instala o Python 3.11 ^(python.org^).
  echo ERROR: Python not found. Install Python 3.11 ^(python.org^).
  pause
  endlocal
  exit /b 1
)
REM Without the py launcher's 3.11 the default python may be 3.12/3.13, which
REM pip refuses with a bare "requires a different Python": say what to do.
REM No "!" in this line: delayed expansion is on and cmd would eat it.
%PY% -c "import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else 1)" >nul 2>&1
if errorlevel 1 (
  echo ERRO: o RockForge precisa do Python 3.11, e o Python encontrado e outro:
  echo ERROR: RockForge needs Python 3.11, and the Python found is another one:
  %PY% --version
  echo Instala o Python 3.11 ^(pode ficar ao lado do que ja tens^):
  echo     winget install Python.Python.3.11
  echo ou descarrega-o de python.org. Depois fecha esta janela e corre o start.bat de novo.
  echo Install Python 3.11 ^(it can sit beside the one you have^) with the command above, or from python.org, then close this window and run start.bat again.
  pause
  endlocal
  exit /b 1
)

REM --- Dependencies: only when pyproject.toml changed since the last install ---
REM (a full check of the ML stack takes a while; a copy of the installed
REM pyproject.toml in logs\ says whether anything changed).
fc /b pyproject.toml logs\pyproject.installed >nul 2>&1
if errorlevel 1 (
  echo A instalar/atualizar as dependencias ^(pode demorar na primeira vez^)...
  echo Installing/updating the dependencies ^(the first time takes a while^)...
  %PY% -m pip install --disable-pip-version-check --no-warn-script-location -q -e ".[ml,lyrics,psarc,youtube]"
  if errorlevel 1 (
    echo ERRO: nao foi possivel instalar as dependencias - ve as mensagens acima.
    echo ERROR: the dependencies could not be installed - see the messages above.
    pause
    endlocal
    exit /b 1
  )
  copy /y pyproject.toml logs\pyproject.installed >nul
  set "NEED_PDF=1"
)

REM --- The PDF/picture converter (PDF-to-GP5, the [pdf] extra) in a step of its
REM own: it comes from GitHub, and failing to fetch it must not stop the rest of
REM RockForge from starting. Retried on every start until it is there.
%PY% -c "import pdf_to_gp5" >nul 2>&1 || set "NEED_PDF=1"
if defined NEED_PDF (
  echo A instalar o conversor de PDF ^(PDF-to-GP5^)...
  echo Installing the PDF converter ^(PDF-to-GP5^)...
  %PY% -m pip install --disable-pip-version-check --no-warn-script-location -q -e ".[pdf]"
  if errorlevel 1 echo AVISO: o conversor de PDF nao foi instalado ^(precisa de internet e do git^). O resto do RockForge funciona.
  if errorlevel 1 echo WARNING: the PDF converter was not installed ^(it needs the internet and git^). The rest of RockForge works.
)

REM --- The window for Songsterr's "are you a person" check (pywebview, the
REM [desktop] extra), also a step of its own that only warns.
%PY% -c "import webview" >nul 2>&1
if errorlevel 1 (
  echo A instalar a janela do Songsterr ^(pywebview^)...
  echo Installing the Songsterr window ^(pywebview^)...
  %PY% -m pip install --disable-pip-version-check --no-warn-script-location -q -e ".[desktop]"
  if errorlevel 1 echo AVISO: o pywebview nao foi instalado. O resto do RockForge funciona.
  if errorlevel 1 echo WARNING: pywebview was not installed. The rest of RockForge works.
)

REM --- vgmstream, which reads the sound inside a .psarc (Importar PSARC): a
REM program, not a Python package. Downloaded from its GitHub releases into
REM %LOCALAPPDATA%\RockForge\tools\vgmstream, where wem_decode looks for it.
REM Only warns on failure, retried on every start until it is there.
set "VGM_DIR=%LOCALAPPDATA%\RockForge\tools\vgmstream"
set "NEED_VGM=1"
if defined ROCKFORGE_VGMSTREAM set "NEED_VGM="
where vgmstream-cli >nul 2>&1 && set "NEED_VGM="
if exist "%VGM_DIR%\vgmstream-cli.exe" set "NEED_VGM="
if defined NEED_VGM (
  echo A instalar o vgmstream ^(le o som dentro de um PSARC^)...
  echo Installing vgmstream ^(reads the sound inside a PSARC^)...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $d=$env:VGM_DIR; $z=Join-Path $env:TEMP 'vgmstream-win64.zip'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing 'https://github.com/vgmstream/vgmstream/releases/latest/download/vgmstream-win64.zip' -OutFile $z; New-Item -ItemType Directory -Force $d | Out-Null; Expand-Archive -Force $z $d; Remove-Item $z; if (-not (Test-Path (Join-Path $d 'vgmstream-cli.exe'))) { exit 1 }"
  if errorlevel 1 echo AVISO: o vgmstream nao foi instalado. Importar PSARC pede a gravacao em vez do som do PSARC.
  if errorlevel 1 echo WARNING: vgmstream was not installed. Importing a PSARC asks for the recording instead of its own sound.
)

REM --- cuDNN 8 for lyric detection on an NVIDIA GPU: WhisperX 3.3 needs
REM ctranslate2 below 4.5, which loads cuDNN 8, while the CUDA PyTorch brings only
REM cuDNN 9 - without it every GPU transcription aborted (0xC0000409). ~690 MB,
REM only with an NVIDIA driver and only while the check below says it is missing.
where nvidia-smi >nul 2>&1
if not errorlevel 1 (
  %PY% -c "import importlib.util as u,sys,pathlib as p; ct=u.find_spec('ctranslate2'); sys.exit(0 if ct is None else 1 if tuple(int(x) for x in __import__('ctranslate2').__version__.split('.')[:2]) < (4, 5) and not (u.find_spec('nvidia') and u.find_spec('nvidia.cudnn') and any(p.Path(next(iter(u.find_spec('nvidia.cudnn').submodule_search_locations)),'bin').glob('cudnn_ops_infer64_8.dll'))) else 0)" >nul 2>&1
  if errorlevel 1 (
    echo A instalar o cuDNN 8 para a detecao da letra na GPU ^(cerca de 690 MB^)...
    echo Installing cuDNN 8 for lyric detection on the GPU ^(about 690 MB^)...
    %PY% -m pip install --disable-pip-version-check --no-warn-script-location -q nvidia-cudnn-cu12==8.9.7.29
    if errorlevel 1 echo AVISO: o cuDNN 8 nao foi instalado. A detecao da letra corre no processador.
    if errorlevel 1 echo WARNING: cuDNN 8 was not installed. Lyric detection runs on the processor.
  )
)

netstat -an | find ":%PORT% " | find "LISTENING" >nul
if not errorlevel 1 (
  echo ERRO: a porta %PORT% ja esta em uso - o RockForge ja esta a correr noutra janela?
  echo ERROR: port %PORT% is already in use - is RockForge already running in another window?
  pause
  endlocal
  exit /b 1
)

REM --- Redis: reuse a running instance, else launch a found server binary ---
REM Memurai usually installs as a Windows service already listening on 6379;
REM in that case we reuse it and don't start (or later kill) anything.
set "REDIS_RUNNING="
netstat -an | find ":6379" >nul 2>&1
if not errorlevel 1 set "REDIS_RUNNING=1"

set "REDIS_CMD="
if not defined REDIS_RUNNING (
  for %%C in (memurai redis-server memurai-server) do (
    if not defined REDIS_CMD (
      where %%C >nul 2>&1
      if not errorlevel 1 set "REDIS_CMD=%%C"
    )
  )
)

if defined REDIS_RUNNING (
  echo Redis ja esta a correr na porta 6379 - a reutilizar.
  echo Redis is already running on port 6379 - reusing it.
) else if defined REDIS_CMD (
  echo A iniciar Redis ^(!REDIS_CMD!^) em segundo plano ^(logs\redis.log^)...
  echo Starting Redis in the background ^(logs\redis.log^)...
  if exist logs\redis.log move /y logs\redis.log logs\redis.prev.log >nul
  start "RockForge-Redis" /min cmd /c "!REDIS_CMD! > logs\redis.log 2>&1"
) else (
  REM No Redis - Memurai needs admin rights to install, often refused on a work
  REM machine: run the tasks inside the API process, as the standalone .exe
  REM does. Same task code, one at a time, and closing the tab waits for them.
  set "ROCKFORGE_WORKER_MODE=inprocess"
  echo Redis nao encontrado - as tarefas correm dentro da propria API ^(sem worker^).
  echo Redis not found - the tasks run inside the API itself ^(no worker^).
  echo ^(Opcional: o Memurai, https://www.memurai.com/, volta a usar o worker separado.^)
  echo ^(Optional: with Memurai, https://www.memurai.com/, the separate worker is used again.^)
)

if /i "%ROCKFORGE_WORKER_MODE%"=="inprocess" (
  echo.
  echo A iniciar a API...
  echo Starting the API...
) else (
  echo A iniciar o worker Celery em segundo plano ^(logs\worker.log^)...
  echo Starting the Celery worker in the background ^(logs\worker.log^)...
  REM Keep the previous run's output: it is what a bug report needs after a restart.
  if exist logs\worker.log move /y logs\worker.log logs\worker.prev.log >nul
  start "RockForge-Worker" /min cmd /c "%PY% -m celery -A rockforge.interfaces.worker.celery_app:celery_app worker --pool=solo --loglevel=info > logs\worker.log 2>&1"
  echo.
  echo Redis e Worker a correr minimizados. A iniciar a API...
  echo Redis and the worker are running minimised. Starting the API...
)
echo O browser abre automaticamente; fechar o separador para tudo (apos alguns segundos).
echo The browser opens by itself; closing the tab stops everything (after a few seconds).
echo.

REM Open the page once the API is accepting connections: polls the port (up to
REM ~30s) in the background, hidden, and exits on its own. In Chrome when it is
REM installed (as the PDF-to-GP5 launcher does), else the default browser.
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
set "OPEN=Start-Process 'http://localhost:%PORT%'"
if defined BROWSER set "OPEN=Start-Process '!BROWSER!' 'http://localhost:%PORT%'"
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{(New-Object Net.Sockets.TcpClient('localhost',%PORT%)).Close();!OPEN!;break}catch{Start-Sleep -Milliseconds 500}}"

REM The web UI pings /heartbeat while its tab is open; once those pings stop
REM (tab closed) for this many seconds the API exits, and the cleanup below
REM (worker/Redis) then runs too. Set only here — disabled by default
REM (e.g. docker-compose), where closing one user's tab must not affect others.
set "ROCKFORGE_IDLE_SHUTDOWN_S=15"

REM No --reload: this is the user-facing launcher, and --reload's parent/child
REM reloader would fight the idle-shutdown SIGTERM (the tab-close auto-stop).
REM A single uvicorn process exits cleanly, so the cleanup below always runs.
%PY% -m uvicorn rockforge.interfaces.api.app:app --port %PORT%

echo.
echo A parar Redis e o worker...
echo Stopping Redis and the worker...
REM Primary: kill the windows we launched (and their process trees, so the
REM worker's ML subprocesses go too). A reused Memurai service has no such
REM window and is left running.
taskkill /fi "WindowTitle eq RockForge-Redis*" /t /f >nul 2>&1
taskkill /fi "WindowTitle eq RockForge-Worker*" /t /f >nul 2>&1
REM Fallback: if the window title didn't match (some Windows setups), kill the
REM Celery worker by its command line so it never lingers after the tab closes.
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*rockforge.interfaces.worker.celery_app*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
endlocal
