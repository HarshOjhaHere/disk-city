"""Disk City prototype scanner: walks a drive and writes folder sizes, junk candidates and big files as data.js.

Usage: python scan.py <output data.js> [root]
Read-only: it never changes, moves or deletes anything.
"""
import json, os, shutil, stat, string, sys, tempfile, time
from datetime import datetime, timedelta

out_path = sys.argv[1] if len(sys.argv) > 1 else "data.js"
root = sys.argv[2] if len(sys.argv) > 2 else "C:\\"
home = os.path.expanduser("~")
downloads = os.path.join(home, "Downloads").lower()
user_temp = tempfile.gettempdir().rstrip("\\").lower()
win_temp = "c:\\windows\\temp"
CACHE = {n.lower() for n in ["Cache", "Cache_Data", "Code Cache", "GPUCache", "cache2", "ShaderCache", "DXCache",
                             "GrShaderCache", "CrashDumps", "INetCache", "D3DSCache", "NV_Cache"]}
INST = {".exe", ".msi", ".iso", ".zip", ".rar", ".7z"}
MB = 1048576
month_ago = time.time() - 30 * 86400
junk, big, installers = [], [], []
files = 0
bin_size = 0
t0 = time.time()


def day(ts):
    try:
        return datetime.fromtimestamp(ts).strftime("%Y-%m-%d")
    except Exception:
        return ""


def junk_cat(name, full, parent):
    low = full.lower()
    n = name.lower()
    if low.startswith("c:\\windows\\") and low != win_temp:
        return None
    if n in ("node_modules", "__pycache__", ".venv", ".gradle"):
        return "Developer junk"
    if n == "target" and os.path.exists(os.path.join(parent, "Cargo.toml")):
        return "Developer junk"
    if low in (user_temp, win_temp):
        return "Temp files"
    if n in CACHE:
        return "Caches"
    return None


def scan(path, name, depth, in_junk):
    global files, bin_size
    node = {"n": name, "s": 0, "k": 0, "c": []}
    try:
        node["m"] = day(os.stat(path).st_mtime)
    except OSError:
        node["m"] = ""
    try:
        it = os.scandir(path)
    except OSError:
        return node
    with it:
        for e in it:
            try:
                if e.is_symlink():
                    continue
                st = e.stat(follow_symlinks=False)
                if st.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                    continue
                if e.is_dir(follow_symlinks=False):
                    cat = None if in_junk else junk_cat(e.name, e.path, path)
                    ch = scan(e.path, e.name, depth + 1, in_junk or cat is not None)
                    node["s"] += ch["s"]
                    node["k"] += ch["k"]
                    if cat and ch["s"] > 20 * MB:
                        junk.append({"p": e.path, "s": ch["s"], "cat": cat, "m": ch.get("m", "")})
                    if depth == 0 and e.name.lower() == "$recycle.bin":
                        bin_size = ch["s"]
                    node["c"].append(ch)
                else:
                    size = st.st_size
                    node["s"] += size
                    node["k"] += 1
                    files += 1
                    if size >= 100 * MB:
                        big.append({"p": e.path, "s": size, "m": day(st.st_mtime)})
                        node["c"].append({"n": e.name, "s": size, "k": 1, "f": 1, "m": day(st.st_mtime)})
                    if (path.lower().startswith(downloads) and os.path.splitext(e.name)[1].lower() in INST
                            and size > 10 * MB and st.st_mtime < month_ago):
                        installers.append({"p": e.path, "s": size, "m": day(st.st_mtime)})
            except OSError:
                continue
    minimum = max(40 * MB, node["s"] * 0.004)
    kids = sorted(node["c"], key=lambda x: -x["s"])
    node["c"] = [] if depth >= 5 else [k for i, k in enumerate(kids) if i < 16 and k["s"] >= minimum]
    if not node["c"]:
        del node["c"]
    return node


def mb(n):
    return round(n / MB, 1)


def conv(node):
    node["s"] = mb(node["s"])
    for k in node.get("c", []):
        conv(k)


tree = scan(root, root.rstrip("\\"), 0, False)
conv(tree)
drives = []
for letter in string.ascii_uppercase:
    d = f"{letter}:\\"
    if os.path.exists(d):
        try:
            u = shutil.disk_usage(d)
        except OSError:
            continue
        drives.append({"n": f"{letter}:", "total": mb(u.total), "free": mb(u.free)})
for lst in (junk, big, installers):
    for x in lst:
        x["s"] = mb(x["s"])
data = {
    "at": datetime.now().strftime("%Y-%m-%d %H:%M"), "secs": int(time.time() - t0), "files": files,
    "bin": mb(bin_size), "root": root.rstrip("\\"), "drives": drives,
    "junk": sorted(junk, key=lambda x: -x["s"])[:60],
    "installers": sorted(installers, key=lambda x: -x["s"])[:30],
    "big": sorted(big, key=lambda x: -x["s"])[:80],
    "tree": tree,
}
with open(out_path, "w", encoding="utf-8") as f:
    f.write("window.DISK=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
print(f"Done in {data['secs']}s, {files} files, {tree['s']} MB seen, {len(drives)} drive(s)")
