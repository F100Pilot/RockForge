@echo off
REM Launches RockForge locally (no Docker) in a single window.
REM Steps: git pull, check every dependency and download what is missing (Python
REM 3.11, Git, ffmpeg and Deno through winget; the Python packages through pip),
REM Redis + the Celery worker in the background (logs in .\logs\), the API in
REM the foreground here, and the page opened in Chrome. Ctrl+C (or closing the
REM tab) stops the API; the background processes are then stopped too.
REM Not installed here: Wwise (its licence and account are the user's) and Redis,
REM which is optional: with Memurai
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

REM --- Python 3.11, exactly (what the ML stack is built for). It sits beside any
REM other Python already installed.
call :find_python
if not defined PY (
  call :winget_install Python.Python.3.11 "Python 3.11"
  call :find_python
)
if not defined PY (
  echo ERRO: o RockForge precisa do Python 3.11 e nao foi possivel instala-lo.
  echo ERROR: RockForge needs Python 3.11 and it could not be installed.
  echo Instala-o de https://www.python.org/downloads/ ^(pode ficar ao lado de outro^) e corre o start.bat de novo.
  echo Install it from https://www.python.org/downloads/ ^(it can sit beside another one^) and run start.bat again.
  pause
  endlocal
  exit /b 1
)

REM --- A RockForge already running (on %PORT% or the port it moved to): open its
REM page and start nothing. Two of them would share the same projects and stop
REM each other's work. Asked before installing packages it may be using.
%PY% src\rockforge\local_server.py running %PORT% > logs\port.txt 2>nul
if not errorlevel 1 (
  set /p PORT=<logs\port.txt
  call :page_opener
  echo O RockForge ja esta a correr - a abrir a pagina ^(porta !PORT!^).
  echo RockForge is already running - opening its page ^(port !PORT!^).
  echo Uma atualizacao so entra depois de o fechares e correres o start.bat de novo.
  echo An update only takes effect after you close it and run start.bat again.
  powershell -NoProfile -Command "!OPEN!"
  timeout /t 6 >nul 2>&1
  endlocal
  exit /b 0
)

REM --- Programs: looked for on every start, downloaded when missing. Failing to
REM get one only warns (the page says what is missing in Settings - Software).
where git >nul 2>&1
if errorlevel 1 call :winget_install Git.Git "Git"
where ffmpeg >nul 2>&1
if errorlevel 1 (
  call :winget_install Gyan.FFmpeg "ffmpeg"
  where ffmpeg >nul 2>&1
  if errorlevel 1 echo AVISO: sem o ffmpeg nenhum projeto acaba de construir. Instala-o com: winget install ffmpeg
  if errorlevel 1 echo WARNING: without ffmpeg no project finishes building. Install it with: winget install ffmpeg
)
REM yt-dlp needs a JavaScript runtime for YouTube: any of these four will do.
set "JS_RUNTIME="
for %%J in (deno node qjs bun) do (
  where %%J >nul 2>&1
  if not errorlevel 1 set "JS_RUNTIME=%%J"
)
if not defined JS_RUNTIME call :winget_install DenoLand.Deno "Deno"

REM --- Python packages: checked on every start (tools\check_deps.py reads what is
REM installed, a second or two); pip runs when something is missing or when
REM pyproject.toml changed since the last install (its copy is in logs\).
echo A verificar as dependencias...
echo Checking the dependencies...
set "NEED_DEPS="
fc /b pyproject.toml logs\pyproject.installed >nul 2>&1
if errorlevel 1 set "NEED_DEPS=1"
if not defined NEED_DEPS (
  %PY% tools\check_deps.py ml lyrics psarc youtube
  if errorlevel 1 set "NEED_DEPS=1"
)
if defined NEED_DEPS (
  echo A instalar o que falta ^(na primeira vez sao varios GB e demora^)...
  echo Installing what is missing ^(the first time it is several GB and takes a while^)...
  %PY% -m pip install --disable-pip-version-check --no-warn-script-location -e ".[ml,lyrics,psarc,youtube]"
  if errorlevel 1 (
    REM No internet, say: with the core there, the rest of RockForge still works.
    %PY% tools\check_deps.py psarc
    if errorlevel 1 (
      echo ERRO: nao foi possivel instalar as dependencias - ve as mensagens acima.
      echo ERROR: the dependencies could not be installed - see the messages above.
      pause
      endlocal
      exit /b 1
    )
    echo AVISO: nem tudo foi instalado - ve as mensagens acima. Volta a tentar no proximo arranque.
    echo WARNING: not everything was installed - see the messages above. It is tried again on the next start.
  ) else (
    copy /y pyproject.toml logs\pyproject.installed >nul
    set "NEED_PDF=1"
  )
)

REM --- The PDF/picture converter (PDF-to-GP5, the [pdf] extra) in a step of its
REM own: it comes from GitHub, and failing to fetch it must not stop the rest of
REM RockForge from starting. Retried on every start until it is there.
REM Asked for WITH the other extras: alone, pip gives its OCR a numpy 2, which the
REM ML stack refuses.
%PY% tools\check_deps.py pdf >nul 2>&1
if errorlevel 1 set "NEED_PDF=1"
if defined NEED_PDF (
  echo A instalar o conversor de PDF ^(PDF-to-GP5^)...
  echo Installing the PDF converter ^(PDF-to-GP5^)...
  %PY% -m pip install --disable-pip-version-check --no-warn-script-location -q -e ".[ml,lyrics,psarc,youtube,pdf]"
  if errorlevel 1 echo AVISO: o conversor de PDF nao foi instalado ^(precisa de internet e do git^). O resto do RockForge funciona.
  if errorlevel 1 echo WARNING: the PDF converter was not installed ^(it needs the internet and git^). The rest of RockForge works.
)

REM --- The window for Songsterr's "are you a person" check (pywebview, the
REM [desktop] extra), also a step of its own that only warns.
%PY% tools\check_deps.py desktop >nul 2>&1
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

REM --- The CUDA PyTorch, when there is an NVIDIA driver: PyPI's build for Windows
REM is the CPU-only one, and every separation then ran on the processor. "+cu121"
REM matters: pip takes the CPU 2.4.1 for a plain "torch==2.4.1" and does nothing.
where nvidia-smi >nul 2>&1
if not errorlevel 1 (
  %PY% tools\check_deps.py --cuda
  if errorlevel 1 (
    echo A instalar o PyTorch para a placa NVIDIA ^(cerca de 2,5 GB, so uma vez^)...
    echo Installing PyTorch for the NVIDIA card ^(about 2.5 GB, once^)...
    %PY% -m pip install --disable-pip-version-check --no-warn-script-location torch==2.4.1+cu121 torchaudio==2.4.1+cu121 --index-url https://download.pytorch.org/whl/cu121
    if errorlevel 1 echo AVISO: o PyTorch para a placa NVIDIA nao foi instalado. A separacao e a letra correm no processador, mais devagar.
    if errorlevel 1 echo WARNING: the PyTorch for the NVIDIA card was not installed. Separation and lyrics run on the processor, slower.
  )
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

REM --- The port: %PORT%, or the next free one when another program has it.
set "WANTED=%PORT%"
%PY% src\rockforge\local_server.py free %PORT% > logs\port.txt
if errorlevel 1 (
  echo ERRO: a porta %PORT% e as 19 seguintes estao todas ocupadas. Fecha um dos programas que as usam.
  echo ERROR: port %PORT% and the 19 after it are all in use. Close one of the programs using them.
  pause
  endlocal
  exit /b 1
)
set /p PORT=<logs\port.txt
if not "%PORT%"=="%WANTED%" (
  echo A porta %WANTED% esta ocupada por outro programa - o RockForge abre na %PORT%.
  echo Port %WANTED% is in use by another program - RockForge opens on %PORT%.
  echo O browser guarda as preferencias por endereco: nesta porta podem aparecer as de origem.
  echo The browser keeps the preferences per address: on this port they may show as new.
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
echo O RockForge abre sozinho numa janela; fecha-la para tudo (apos alguns segundos).
echo RockForge opens by itself in a window; closing it stops everything (after a few seconds).
echo.

REM Open the page once the API is accepting connections: polls the port (up to
REM ~30s) in the background, hidden, and exits on its own.
call :page_opener
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{(New-Object Net.Sockets.TcpClient('localhost',%PORT%)).Close();!OPEN!;break}catch{Start-Sleep -Milliseconds 500}}"

REM The web UI pings /heartbeat while its tab is open; once those pings stop
REM (tab closed) for this many seconds the API exits, and the cleanup below
REM (worker/Redis) then runs too. Set only here - disabled by default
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
exit /b 0

REM --- Sets OPEN to the PowerShell that opens the page: in Chrome when it is
REM installed, as a window of its own with no tabs or address bar (--app; the same
REM profile, so what the page remembers stays), else the default browser.
:page_opener
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
set "OPEN=Start-Process 'http://localhost:%PORT%'"
if defined BROWSER set "OPEN=Start-Process '!BROWSER!' '--app=http://localhost:%PORT%'"
exit /b 0

REM --- Sets PY to a Python 3.11, or to nothing when there is none.
REM No "!" in a command: delayed expansion is on and cmd would eat it.
:find_python
set "PY="
set "IS311=import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else 1)"
py -3.11 -c "%IS311%" >nul 2>&1
if not errorlevel 1 set "PY=py -3.11"
if defined PY exit /b 0
REM No py launcher (or it does not list 3.11): where python.org and winget put
REM one, per user and for all users, then whatever "python" is.
for %%D in ("%LOCALAPPDATA%\Programs\Python\Python311\python.exe" "%ProgramFiles%\Python311\python.exe") do (
  if not defined PY if exist "%%~D" set PY="%%~D"
)
if defined PY exit /b 0
python -c "%IS311%" >nul 2>&1
if not errorlevel 1 set "PY=python"
exit /b 0

REM --- :winget_install <package id> <name>: downloads a program with Windows' own
REM package manager and makes it findable in this window. The caller looks again:
REM winget's exit code also says "error" when the program was already there.
:winget_install
echo Falta o %~2 - a descarregar e instalar...
echo %~2 is missing - downloading and installing it...
where winget >nul 2>&1
if errorlevel 1 (
  echo AVISO: o winget nao existe neste Windows ^(vem com a "Instalador de Aplicacao" da Microsoft Store^). Instala o %~2 a mao.
  echo WARNING: this Windows has no winget ^("App Installer" in the Microsoft Store^). Install %~2 by hand.
  exit /b 1
)
winget install --id %~1 --exact --source winget --accept-package-agreements --accept-source-agreements
REM An installer changes the PATH of NEW windows: add what this one lacks.
for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "$h=$env:PATH -split ';'; $n=(([Environment]::GetEnvironmentVariable('Path','User'),[Environment]::GetEnvironmentVariable('Path','Machine')) -join ';') -split ';'; (@($h)+@($n | Where-Object {$_ -and $h -notcontains $_}) | Select-Object -Unique) -join ';'"`) do set "PATH=%%P"
exit /b 0
