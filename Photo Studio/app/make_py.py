"""Embed the built single-file UI into the Python launcher -> release/PhotoStudio.py"""
import base64, gzip, pathlib, textwrap

root = pathlib.Path(__file__).resolve().parent.parent
page = (root / "dist" / "index.html").read_bytes()
blob = base64.b85encode(gzip.compress(page, 9, mtime=0)).decode()
out = root / "release" / "PhotoStudio.py"
out.parent.mkdir(exist_ok=True)
out.write_text((root / "app" / "template.py").read_text(encoding="utf-8").replace("__PAGE__", "\n".join(textwrap.wrap(blob, 100, break_on_hyphens=False, break_long_words=True))), encoding="utf-8")
print(out, out.stat().st_size, "bytes")
