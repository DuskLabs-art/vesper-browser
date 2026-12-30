from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
output = root / "release-mac" / "Vesper-macOS-source-tester.zip"
output.parent.mkdir(exist_ok=True)
launcher = """#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Install Node.js 22 from https://nodejs.org/en/download, then try again."
  read -r -p "Press Return to close."
  exit 1
fi
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "Please install Node.js 22 from https://nodejs.org/en/download."
  read -r -p "Press Return to close."
  exit 1
fi
npm ci && npm run electron:start
result=$?
if [ "$result" -ne 0 ]; then
  echo "Vesper could not start. Check the output above."
  read -r -p "Press Return to close."
fi
exit "$result"
"""
readme = """Vesper macOS source tester

1. Install Node.js 22 from https://nodejs.org/en/download.
2. Extract this ZIP.
3. Open Start Vesper.command.
4. Wait while dependencies install and Vesper starts.

If the launcher does not open, open Terminal in the extracted folder and run
  bash "Start Vesper.command"

An internet connection is needed for the first install. Press Control+C in
Terminal to stop Vesper. This runs the included source on your Mac.
"""
with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=6) as archive:
    for directory in ("src", "electron", "public"):
        for file in (root / directory).rglob("*"):
            if file.is_file():
                archive.write(file, "Vesper/" + file.relative_to(root).as_posix())
    for pattern in ("package.json", "package-lock.json", "index.html", "vite.config.ts", "tsconfig*.json"):
        for file in root.glob(pattern):
            archive.write(file, "Vesper/" + file.name)
    info = ZipInfo("Vesper/Start Vesper.command")
    info.create_system = 3
    info.external_attr = 0o100755 << 16
    archive.writestr(info, launcher)
    archive.writestr("Vesper/Read me.txt", readme)
print(output)
