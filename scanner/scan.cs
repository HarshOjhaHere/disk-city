// Disk City prototype scanner: walks a drive, writes folder sizes, junk candidates and big files as JSON.
// Usage: dotnet run scan.cs -- <output.json> [driveRoot]
using System.Globalization;
using System.Text;

var outPath = args.Length > 0 ? args[0] : "scan.json";
var root = args.Length > 1 ? args[1] : @"C:\";
var opts = new EnumerationOptions { IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint, RecurseSubdirectories = false, ReturnSpecialDirectories = false };
var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
var downloads = Path.Combine(home, "Downloads");
var userTemp = Path.GetTempPath().TrimEnd('\\');
var junk = new List<(string path, long size, string cat, DateTime mod)>();
var big = new List<(string path, long size, DateTime mod)>();
var installers = new List<(string path, long size, DateTime mod)>();
long fileCount = 0, binSize = 0;
var cacheNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Cache", "Cache_Data", "Code Cache", "GPUCache", "cache2", "ShaderCache", "DXCache", "GrShaderCache", "CrashDumps", "INetCache", "D3DSCache", "NVIDIA Corporation\\NV_Cache" };
var instExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".exe", ".msi", ".iso", ".zip", ".rar", ".7z" };
var sw = System.Diagnostics.Stopwatch.StartNew();

string? JunkCat(DirectoryInfo d)
{
    var n = d.Name; var full = d.FullName;
    if (full.StartsWith(@"C:\Windows\", StringComparison.OrdinalIgnoreCase) && !full.Equals(@"C:\Windows\Temp", StringComparison.OrdinalIgnoreCase)) return null;
    if (n.Equals("node_modules", StringComparison.OrdinalIgnoreCase) || n == "__pycache__" || n.Equals(".venv", StringComparison.OrdinalIgnoreCase) || n.Equals(".gradle", StringComparison.OrdinalIgnoreCase)) return "Developer junk";
    if (n.Equals("target", StringComparison.OrdinalIgnoreCase) && d.Parent != null && File.Exists(Path.Combine(d.Parent.FullName, "Cargo.toml"))) return "Developer junk";
    if (full.Equals(userTemp, StringComparison.OrdinalIgnoreCase) || full.Equals(@"C:\Windows\Temp", StringComparison.OrdinalIgnoreCase)) return "Temp files";
    if (cacheNames.Contains(n)) return "Caches";
    return null;
}

Node Scan(DirectoryInfo d, int depth, bool inJunk)
{
    var node = new Node { N = depth == 0 ? d.FullName.TrimEnd('\\') : d.Name, M = SafeTime(d) };
    List<FileSystemInfo> items;
    try { items = d.EnumerateFileSystemInfos("*", opts).ToList(); } catch { return node; }
    foreach (var it in items)
    {
        if (it is FileInfo fi)
        {
            long len; try { len = fi.Length; } catch { continue; }
            node.S += len; node.Files++; fileCount++;
            if (len >= 100_000_000) { big.Add((fi.FullName, len, fi.LastWriteTime)); node.C.Add(new Node { N = fi.Name, S = len, F = true, M = fi.LastWriteTime, Files = 1 }); }
            if (fi.DirectoryName != null && fi.DirectoryName.StartsWith(downloads, StringComparison.OrdinalIgnoreCase) && instExt.Contains(fi.Extension) && len > 10_000_000 && fi.LastWriteTime < DateTime.Now.AddDays(-30))
                installers.Add((fi.FullName, len, fi.LastWriteTime));
        }
        else if (it is DirectoryInfo sd)
        {
            var cat = inJunk ? null : JunkCat(sd);
            var child = Scan(sd, depth + 1, inJunk || cat != null);
            node.S += child.S; node.Files += child.Files;
            if (cat != null && child.S > 20_000_000) junk.Add((sd.FullName, child.S, cat, child.M));
            if (depth == 0 && sd.Name.Equals("$Recycle.Bin", StringComparison.OrdinalIgnoreCase)) binSize = child.S;
            node.C.Add(child);
        }
    }
    var min = Math.Max(40_000_000L, (long)(node.S * 0.004));
    node.C = node.C.OrderByDescending(x => x.S).Where((x, i) => i < 16 && x.S >= min).ToList();
    if (depth >= 5) node.C.Clear();
    return node;
}

static DateTime SafeTime(FileSystemInfo f) { try { return f.LastWriteTime; } catch { return DateTime.MinValue; } }

var tree = Scan(new DirectoryInfo(root), 0, false);

var sb = new StringBuilder();
string Q(string s) { var b = new StringBuilder("\""); foreach (var ch in s) { if (ch == '"' || ch == '\\') b.Append('\\').Append(ch); else if (ch < 32) b.Append("\\u").Append(((int)ch).ToString("x4")); else b.Append(ch); } return b.Append('"').ToString(); }
string MB(long b) => (b / 1048576.0).ToString("0.#", CultureInfo.InvariantCulture);
string D(DateTime t) => t == DateTime.MinValue ? "\"\"" : Q(t.ToString("yyyy-MM-dd"));
void W(Node n)
{
    sb.Append("{\"n\":").Append(Q(n.N)).Append(",\"s\":").Append(MB(n.S)).Append(",\"m\":").Append(D(n.M)).Append(",\"k\":").Append(n.Files);
    if (n.F) sb.Append(",\"f\":1");
    if (n.C.Count > 0) { sb.Append(",\"c\":["); for (int i = 0; i < n.C.Count; i++) { if (i > 0) sb.Append(','); W(n.C[i]); } sb.Append(']'); }
    sb.Append('}');
}
sb.Append("{\"at\":").Append(Q(DateTime.Now.ToString("yyyy-MM-dd HH:mm"))).Append(",\"secs\":").Append((int)sw.Elapsed.TotalSeconds).Append(",\"files\":").Append(fileCount).Append(",\"bin\":").Append(MB(binSize));
sb.Append(",\"drives\":[");
var drives = DriveInfo.GetDrives().Where(x => x.IsReady).ToList();
for (int i = 0; i < drives.Count; i++)
{
    var dv = drives[i]; if (i > 0) sb.Append(',');
    sb.Append("{\"n\":").Append(Q(dv.Name.TrimEnd('\\'))).Append(",\"label\":").Append(Q(dv.VolumeLabel)).Append(",\"fmt\":").Append(Q(dv.DriveFormat)).Append(",\"type\":").Append(Q(dv.DriveType.ToString()))
      .Append(",\"total\":").Append(MB(dv.TotalSize)).Append(",\"free\":").Append(MB(dv.TotalFreeSpace)).Append('}');
}
sb.Append("],\"junk\":[");
var jl = junk.OrderByDescending(j => j.size).Take(60).ToList();
for (int i = 0; i < jl.Count; i++) { if (i > 0) sb.Append(','); sb.Append("{\"p\":").Append(Q(jl[i].path)).Append(",\"s\":").Append(MB(jl[i].size)).Append(",\"cat\":").Append(Q(jl[i].cat)).Append(",\"m\":").Append(D(jl[i].mod)).Append('}'); }
sb.Append("],\"installers\":[");
var il = installers.OrderByDescending(j => j.size).Take(30).ToList();
for (int i = 0; i < il.Count; i++) { if (i > 0) sb.Append(','); sb.Append("{\"p\":").Append(Q(il[i].path)).Append(",\"s\":").Append(MB(il[i].size)).Append(",\"m\":").Append(D(il[i].mod)).Append('}'); }
sb.Append("],\"big\":[");
var bl = big.OrderByDescending(j => j.size).Take(80).ToList();
for (int i = 0; i < bl.Count; i++) { if (i > 0) sb.Append(','); sb.Append("{\"p\":").Append(Q(bl[i].path)).Append(",\"s\":").Append(MB(bl[i].size)).Append(",\"m\":").Append(D(bl[i].mod)).Append('}'); }
sb.Append("],\"tree\":"); W(tree); sb.Append('}');
File.WriteAllText(outPath, sb.ToString());
Console.WriteLine($"Done in {sw.Elapsed.TotalSeconds:0}s, {fileCount} files, tree size {MB(tree.S)} MB");

class Node { public string N = ""; public long S; public bool F; public DateTime M; public List<Node> C = new(); public int Files; }
