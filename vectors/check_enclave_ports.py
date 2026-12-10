"""The enclave images and the ports their programs listen on: Confidential Space opens to the VM only the inbound ports
the workload image exposes, so each port an enclave program serves on must be in its Dockerfile's EXPOSE lines.
python3 vectors/check_enclave_ports.py, before an image is built. Standard library only. It is not part of
vectors/check_python.py, which the packages carry without the Dockerfiles.

  enclave fetch   main.mjs passes `port: N` to FetchEnclave, which listens on 0.0.0.0:N: N/tcp must be exposed.
  attested judge  batch mode, the default, serves nothing; serve mode listens on PORT or 8080. Not checked here: its
                  image runs in batch mode, and an image for serve mode would expose its port the same way."""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")


def exposed(dockerfile):
    ports = set()
    for line in open(dockerfile, encoding="utf-8"):
        m = re.match(r"\s*EXPOSE\s+(.+)$", line, re.I)
        if m:
            for p in m.group(1).split():
                n, _, proto = p.partition("/")
                ports.add((int(n), (proto or "tcp").lower()))
    return ports


def run():
    bad = []
    src = open(os.path.join(ROOT, "enclave/fetch/main.mjs"), encoding="utf-8").read()
    m = re.findall(r"\bport:\s*(\d+)", src)
    if len(m) != 1:
        bad.append("enclave/fetch/main.mjs: %d `port:` settings, not one" % len(m))
    else:
        port = int(m[0])
        if (port, "tcp") not in exposed(os.path.join(ROOT, "enclave/fetch/Dockerfile")):
            bad.append("enclave/fetch: main.mjs listens on %d, which enclave/fetch/Dockerfile does not EXPOSE" % port)
    return 1, bad


if __name__ == "__main__":
    n, b = run()
    print("python enclave ports: %s" % ("the fetch image exposes the port its program listens on" if not b else "; ".join(b)))
    sys.exit(1 if b else 0)
