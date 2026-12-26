"""start.bat runs with delayed expansion, where cmd treats every "!" as the
start of a !variable! and drops it: a bare "!" in a command (the Python
version check once read `!= (3, 11)`, BUG-0235) silently changes the command."""

import re
from pathlib import Path

START_BAT = Path(__file__).resolve().parents[1] / "start.bat"


def test_no_bare_exclamation_mark_in_a_delayed_expansion_script() -> None:
    text = START_BAT.read_text(encoding="utf-8", errors="replace")
    assert re.search(r"enabledelayedexpansion", text, re.I)
    bad = []
    for no, line in enumerate(text.splitlines(), 1):
        if re.match(r"\s*(rem\b|::)", line, re.I):
            continue
        if "!" in re.sub(r"![A-Za-z_][A-Za-z0-9_]*!", "", line):
            bad.append(f"{no}: {line.strip()}")
    assert bad == []


def test_every_label_start_bat_jumps_to_exists_and_the_file_is_crlf() -> None:
    raw = START_BAT.read_bytes()
    assert raw.count(b"\n") == raw.count(b"\r\n")  # cmd misses labels in LF files
    text = raw.decode("ascii")  # the console's code page is not known
    wanted = set(re.findall(r"(?:call|goto) :(\w+)", text))
    assert wanted == set(re.findall(r"^:(\w+)", text, re.M)) != set()


def test_start_bat_checks_every_extra_it_installs() -> None:
    text = START_BAT.read_text(encoding="ascii")
    installed = {e for m in re.findall(r'-e "\.\[([\w,]+)\]"', text) for e in m.split(",")}
    checks = re.findall(r"%PY% tools\\check_deps\.py ([a-z ]+)", text)
    checked = {e for m in checks for e in m.split()}
    assert installed == checked


def test_the_pdf_converter_is_installed_with_the_ml_stacks_limits() -> None:
    """Alone, pip gave its OCR a numpy 2, which the ML stack refuses (BUG-0467)."""
    text = START_BAT.read_text(encoding="ascii")
    lines = [m.split(",") for m in re.findall(r'-e "\.\[([\w,]+)\]"', text)]
    assert [m for m in lines if "pdf" in m and "ml" not in m] == []


def test_the_cuda_pytorch_is_installed_only_over_the_cpu_one_with_an_nvidia_driver() -> None:
    """BUG-0471: the same packages as the .exe's components, behind both checks."""
    from rockforge.infrastructure import components

    text = START_BAT.read_text(encoding="ascii")
    step = text[text.index("REM --- The CUDA PyTorch"):text.index("REM --- cuDNN 8")]
    assert " ".join(components.TORCH_CUDA) in step and components.TORCH_CUDA_INDEX in step
    driver, cpu, pip = (step.index(s) for s in (
        "where nvidia-smi", "check_deps.py --cuda", "-m pip install"))
    assert driver < cpu < pip


def test_a_busy_port_moves_rockforge_and_a_running_one_is_opened() -> None:
    """BUG-0474: port 8000 in use stopped start.bat with an error."""
    text = START_BAT.read_text(encoding="ascii")
    running = text.index(r"%PY% src\rockforge\local_server.py running %PORT%")
    free = text.index(r"%PY% src\rockforge\local_server.py free %PORT%")
    # Asked before pip touches packages the running one may be using, and the
    # port chosen before anything is started.
    assert text.index("call :find_python") < running < text.index("-m pip install") < free
    assert free < text.index('start "RockForge-Redis"') < text.index("-m uvicorn")
    assert (START_BAT.parent / "src" / "rockforge" / "local_server.py").is_file()
