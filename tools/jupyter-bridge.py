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
MAX_IMAGE = 2 * 1024 * 1024 * 4 // 3 + 8
MAX_IMAGES = 16


def cell(client, code, emit=None):
    seen_error = []

    def output(msg):
        content = msg["content"]
        kind = msg["msg_type"]
        if kind == "error":
            seen_error.extend(content.get("traceback", []))
        elif emit and kind == "stream":
            emit("text", str(content.get("text", "")))
        elif emit and kind in ("display_data", "execute_result"):
            data = content.get("data", {})
            png = data.get("image/png")
            if isinstance(png, str) and len(png) <= MAX_IMAGE:
                emit("png", png)
            elif "text/plain" in data:
                emit("text", str(data["text/plain"]) + "\n")

    # execute_interactive matches the parent message and waits for IOPub idle
    # plus the shell reply. A shell reply alone does not settle a display.
    reply = client.execute_interactive(
        code, allow_stdin=False, timeout=115, output_hook=output
    )["content"]
    if reply["status"] != "ok":
        return "\n".join(seen_error) or reply.get("evalue") or "Cell failed."
    return None


def serve():
    language = sys.argv[1]
    env = os.environ.copy()
    if language == "python":
        argv = [sys.executable, "-I", "-m", "ipykernel_launcher", "-f", "{connection_file}"]
    else:
        r_executable, library, prefix = sys.argv[2:5]
        for key in ("R_HOME", "R_LIBS", "R_LIBS_SITE"):
            env.pop(key, None)
        env["R_LIBS_USER"] = library
        env["R_LIBS_SITE"] = ""
        env["DYLD_LIBRARY_PATH"] = str(Path(prefix) / "lib")
        env["LD_LIBRARY_PATH"] = str(Path(prefix) / "lib")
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
            for line in sys.stdin:
                request = json.loads(line)
                tag = request["tag"]
                text, images = "", []

                def emit(kind, value, images=images):
                    nonlocal text
                    if kind == "png":
                        if len(images) < MAX_IMAGES and sum(map(len, images)) + len(value) <= MAX_IMAGE:
                            images.append(value)
                        else:
                            text += "[Additional image exceeded the output limit.]\n"
                    else:
                        text = (text + value)[-MAX_TEXT:]

                cwd = request["cwd"]
                error = None
                if cwd:
                    quoted = json.dumps(cwd, ensure_ascii=False)
                    change = f'__import__("os").chdir({quoted})' if language == "python" else f'setwd({quoted})'
                    error = cell(client, change)
                if error is None:
                    error = cell(client, request["code"], emit)
                print(json.dumps({
                    "tag": tag, "text": text, "pngs": images,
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
