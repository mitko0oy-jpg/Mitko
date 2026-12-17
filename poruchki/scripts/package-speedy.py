"""Rebuild the public Chrome download without including unrelated local files."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parent.parent
extension = root / "chrome-speedy"
archive = root / "public/assets/OrderDesk-Speedy.zip"
config = json.loads((extension / "manifest.json").read_text(encoding="utf-8"))
names = sorted({
    "manifest.json", "README.txt", config["background"]["service_worker"],
    *config["icons"].values(),
    *(js for item in config["content_scripts"] for js in item["js"]),
})
assert all(Path(name).name == name for name in names)
with ZipFile(archive, "w") as out:
    for name in names:
        info = ZipInfo(name, (2026, 12, 17, 0, 0, 0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        out.writestr(info, (extension / name).read_bytes(), ZIP_DEFLATED, 9)
with ZipFile(archive) as check:
    assert check.testzip() is None and check.namelist() == names
    for name in names:
        assert check.read(name) == (extension / name).read_bytes()
print(f"{archive.name} · {len(names)} files · {archive.stat().st_size} bytes")
