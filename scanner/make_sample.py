"""Writes disk-city/data.sample.js: a made-up drive so the prototype runs without scanning a real one.

Usage: python make_sample.py <output data.sample.js>
"""
import json, random, sys

random.seed(7)
out = sys.argv[1] if len(sys.argv) > 1 else "data.sample.js"


def folder(name, size_gb, kids=None, files=0):
    n = {"n": name, "s": round(size_gb * 1024, 1), "k": files or random.randint(50, 40000), "m": "2026-%02d-%02d" % (random.randint(1, 12), random.randint(1, 28))}
    if kids:
        n["c"] = sorted(kids, key=lambda k: -k["s"])
    return n


def bigfile(name, size_gb):
    return {"n": name, "s": round(size_gb * 1024, 1), "k": 1, "f": 1, "m": "2026-06-01"}


def spread(prefix, total, count):
    parts = [random.random() ** 2 + 0.05 for _ in range(count)]
    t = sum(parts)
    return [folder(f"{prefix} {i + 1}", total * p / t) for i, p in enumerate(parts)]


tree = folder("C:", 0, [
    folder("Users", 0, [folder("Alex", 0, [
        folder("AppData", 48, [folder("Local", 30, [folder("Temp", 2.1), folder("D3DSCache", 3.4), folder("Packages", 9), folder("Programs", 8)]),
                               folder("Roaming", 18, spread("App", 18, 8))]),
        folder("Videos", 22, [bigfile("trip_4k.mp4", 7.5), bigfile("trip_4k (copy).mp4", 7.5), folder("Clips", 7)]),
        folder("Pictures", 14, spread("Album", 14, 6)),
        folder("Downloads", 11, [bigfile("installer_old.exe", 2.2), bigfile("linux.iso", 4.6), folder("Misc", 4.2)]),
        folder("Documents", 6, spread("Project", 6, 5)),
        folder("Code", 9, [folder("site", 3, [folder("node_modules", 1.9)]), folder("tool", 6, [folder("target", 4.4)])]),
    ])]),
    folder("Games", 0, [folder("Space Racer", 64, [bigfile("assets.pak", 41), folder("data", 23)]), folder("Puzzle Town", 12), folder("Retro Pack", 5)]),
    folder("Windows", 31, spread("System part", 31, 6)),
    bigfile("pagefile.sys", 16),
    folder("Program Files", 14, spread("Program", 14, 7)),
    folder("ProgramData", 6),
    bigfile("hiberfil.sys", 6.4),
])


def total(n):
    if "c" in n:
        kids = sum(total(k) for k in n["c"])
        n["s"] = round(max(n["s"], kids), 1)
        n["k"] = max(n["k"], sum(k["k"] for k in n["c"]))
    return n["s"]


total(tree)
base = "C:\\Users\\Alex"
data = {
    "at": "sample data", "secs": 0, "files": tree["k"], "bin": 120.0, "root": "C:",
    "drives": [{"n": "C:", "total": 476 * 1024, "free": round(476 * 1024 - tree["s"] - 30 * 1024, 1)},
               {"n": "D:", "total": 931 * 1024, "free": 600 * 1024}],
    "junk": [
        {"p": base + "\\AppData\\Local\\Temp", "s": 2150.4, "cat": "Temp files", "m": "2026-12-01"},
        {"p": base + "\\AppData\\Local\\D3DSCache", "s": 3481.6, "cat": "Caches", "m": "2026-11-20"},
        {"p": base + "\\Code\\site\\node_modules", "s": 1945.6, "cat": "Developer junk", "m": "2025-10-02"},
        {"p": base + "\\Code\\tool\\target", "s": 4505.6, "cat": "Developer junk", "m": "2025-08-12"},
    ],
    "installers": [{"p": base + "\\Downloads\\installer_old.exe", "s": 2252.8, "m": "2025-03-04"},
                   {"p": base + "\\Downloads\\linux.iso", "s": 4710.4, "m": "2025-01-15"}],
    "big": [], "tree": tree,
}
with open(out, "w", encoding="utf-8") as f:
    f.write("window.DISK=" + json.dumps(data, separators=(",", ":")) + ";\n")
print("wrote", out)
