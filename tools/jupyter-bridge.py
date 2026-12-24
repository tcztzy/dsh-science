"""Use the upstream Jupyter client; stdin/stdout are only the DSH transport."""
import json
import os
import signal
import sys
import tempfile
from pathlib import Path

from jupyter_client import KernelManager
from jupyter_client.kernelspec import KernelSpecManager

MAX_TEXT = 64 * 1024
MAX_SNAPSHOT = 512 * 1024
MAX_IMAGE = 2 * 1024 * 1024 * 4 // 3 + 8
MAX_IMAGES = 16


def cell(client, code, *, snapshot=False):
    text, images, errors = "", [], []

    def output(msg):
        nonlocal text
        content = msg["content"]
        kind = msg["msg_type"]
        if kind == "error":
            errors.extend(content.get("traceback", []))
            return
        if kind == "stream":
            value = str(content.get("text", ""))
        elif kind in ("display_data", "execute_result"):
            data = content.get("data", {})
            png = data.get("image/png")
            if isinstance(png, str) and len(png) <= MAX_IMAGE:
                if snapshot:
                    return
                if len(images) < MAX_IMAGES and sum(map(len, images)) + len(png) <= MAX_IMAGE:
                    images.append(png)
                else:
                    text += "[Additional image exceeded the output limit.]\n"
                return
            if "text/plain" not in data:
                return
            value = str(data["text/plain"]) + "\n"
        else:
            return
        # Keep the tail of cell output, but reject a partial JSON inventory.
        text = (text + value)[:MAX_SNAPSHOT + 1] if snapshot else (text + value)[-MAX_TEXT:]

    # execute_interactive matches the parent message and waits for IOPub idle
    # plus the shell reply. A shell reply alone does not settle a display.
    reply = client.execute_interactive(
        code, store_history=not snapshot, allow_stdin=False, timeout=115, output_hook=output
    )["content"]
    error = None
    if reply["status"] != "ok":
        error = "\n".join(errors) or reply.get("evalue") or "Cell failed."
    return text, images, error, reply.get("execution_count")


def runtime_snapshot(client, language):
    # Query the producing kernel, including session-local paths. Do not add a
    # notebook input, change the user's bindings or mix this with cell output.
    if language == "python":
        code = """
import json, platform
from importlib.metadata import distributions
print(json.dumps({
    "version": platform.python_version(),
    "packages": sorted((d.name, d.version) for d in distributions() if d.name and d.version),
}))
"""
        code = f"__import__('builtins').exec({code!r}, {{}})"
    else:
        code = """
base::local({
    p <- utils::installed.packages(noCache = TRUE)
    cat(jsonlite::toJSON(list(version = as.character(getRversion()),
        packages = unname(p[order(p[, "Package"]), c("Package", "Version"), drop = FALSE])),
        auto_unbox = TRUE))
}, envir = base::new.env(parent = base::baseenv()))
"""
    output, _, error, _ = cell(client, code, snapshot=True)
    if error or len(output) > MAX_SNAPSHOT:
        return None
    try:
        return json.loads(output)
    except json.JSONDecodeError:
        return None  # Keep the successful plot when the inventory was unavailable.


def serve():
    language = sys.argv[1]
    env = os.environ.copy()
    if language == "python":
        argv = [sys.executable, "-I", "-m", "ipykernel_launcher", "-f", "{connection_file}"]
    else:
        r_executable, library, prefix = sys.argv[2:5]
        env.pop("R_HOME", None)
        env.pop("R_LIBS", None)
        env["R_LIBS_USER"] = library
        env["R_LIBS_SITE"] = ""
        env["DYLD_LIBRARY_PATH"] = env["LD_LIBRARY_PATH"] = str(Path(prefix) / "lib")
        argv = [r_executable, "--vanilla", "--slave", "-e", "IRkernel::main()",
                "--args", "{connection_file}"]

    # Private Unix-domain sockets; neither Jupyter Server nor a TCP listener.
    with tempfile.TemporaryDirectory(prefix="dshjk-", dir="/tmp") as temp:
        root = Path(temp)
        spec = root / "dsh"
        spec.mkdir()
        (spec / "kernel.json").write_text(json.dumps({
            "argv": argv, "language": language, "display_name": language,
        }))
        km = KernelManager(
            kernel_name="dsh", kernel_spec_manager=KernelSpecManager(kernel_dirs=[temp]),
            connection_file=str(root / "connection.json"), transport="ipc", ip=str(root / "sock"),
        )
        client = None
        try:
            km.start_kernel(env=env, cwd=os.getcwd())
            client = km.client()
            client.start_channels()
            client.wait_for_ready(timeout=15)
            for request in map(json.loads, sys.stdin):
                tag, cwd = request["tag"], request["cwd"]
                text, images, error, count = "", [], None, None
                if cwd:
                    quoted = json.dumps(cwd, ensure_ascii=False)
                    change = f'__import__("os").chdir({quoted})' if language == "python" else f'setwd({quoted})'
                    _, _, error, _ = cell(client, change, snapshot=True)
                if error is None:
                    text, images, error, count = cell(client, request["code"])
                print(json.dumps({
                    "tag": tag, "text": text, "pngs": images, "count": count,
                    "runtime": runtime_snapshot(client, language) if images and not error else None,
                    "error": error[-MAX_TEXT:] if error else None,
                }), flush=True)
        finally:
            if client:
                client.stop_channels()
            if km.has_kernel:
                km.shutdown_kernel(now=True)


def terminate(_signal, _frame):
    raise SystemExit(0)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, terminate)
    serve()
