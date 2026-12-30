"""Assemble a macOS app archive without losing Unix symlinks on Windows."""
import argparse
import copy
import pathlib
import plistlib
import shutil
import stat
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument("--electron", required=True)
parser.add_argument("--stage", required=True)
parser.add_argument("--icon", required=True)
parser.add_argument("--output", required=True)
parser.add_argument("--version", required=True)
args = parser.parse_args()
stage = pathlib.Path(args.stage)
icon = pathlib.Path(args.icon).read_bytes()
root = "Vesper.app/Contents/"

with zipfile.ZipFile(args.electron) as source, zipfile.ZipFile(
    args.output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1, allowZip64=True
) as output:
    for original in source.infolist():
        if not original.filename.startswith("Electron.app/"):
            continue
        relative = original.filename[len("Electron.app/"):]
        if relative in ("Contents/Resources/default_app.asar",):
            continue
        name = "Vesper.app/" + relative
        if relative == "Contents/MacOS/Electron":
            name = root + "MacOS/Vesper"
        info = copy.copy(original)
        info.filename = name
        if relative == "Contents/Info.plist":
            plist = plistlib.loads(source.read(original))
            plist.update({
                "CFBundleDisplayName": "Vesper",
                "CFBundleName": "Vesper",
                "CFBundleExecutable": "Vesper",
                "CFBundleIdentifier": "com.vesper.browser",
                "CFBundleShortVersionString": args.version,
                "CFBundleVersion": args.version,
                "LSApplicationCategoryType": "public.app-category.utilities",
            })
            output.writestr(info, plistlib.dumps(plist))
        elif relative == "Contents/Resources/electron.icns":
            output.writestr(info, icon)
        else:
            with source.open(original) as src, output.open(info, "w", force_zip64=True) as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)

    for file in sorted(stage.rglob("*")):
        if not file.is_file():
            continue
        relative = file.relative_to(stage).as_posix()
        info = zipfile.ZipInfo(root + "Resources/app/" + relative)
        info.create_system = 3
        info.external_attr = (stat.S_IFREG | 0o644) << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        with file.open("rb") as src, output.open(info, "w", force_zip64=True) as dst:
            shutil.copyfileobj(src, dst, 1024 * 1024)
