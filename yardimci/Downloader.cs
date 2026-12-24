using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class Downloader
{
    public sealed class Request
    {
        public string url { get; set; }
        public int quality { get; set; }
        public bool vertical { get; set; }
        public string action { get; set; }
        public string file { get; set; }
    }

    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly string Bin = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);

    [DllImport("shell32.dll")]
    private static extern int SHGetKnownFolderPath(ref Guid id, uint flags, IntPtr token, out IntPtr path);

    private static string Downloads()
    {
        var id = new Guid("374DE290-123F-4565-9164-39C4925E467B");
        IntPtr path;
        Marshal.ThrowExceptionForHR(SHGetKnownFolderPath(ref id, 0, IntPtr.Zero, out path));
        try { return Marshal.PtrToStringUni(path); }
        finally { Marshal.FreeCoTaskMem(path); }
    }

    private static void Main()
    {
        using (var input = new BinaryReader(Console.OpenStandardInput()))
        using (var output = new BinaryWriter(Console.OpenStandardOutput()))
        {
            object result;
            try
            {
                var length = input.ReadInt32();
                if (length < 1 || length > 4096) throw new InvalidDataException();
                var body = input.ReadBytes(length);
                if (body.Length != length) throw new EndOfStreamException();
                var request = Json.Deserialize<Request>(Utf8.GetString(body));
                result = Handle(request, message => Send(output, message));
            }
            catch (InvalidDataException)
            {
                result = new { error = "Video bağlantısı veya kalite seçimi geçersiz." };
            }
            catch (Exception error)
            {
                result = new { error = error.Message };
            }

            Send(output, result);
        }
    }

    private static void Send(BinaryWriter output, object message)
    {
        var bytes = Utf8.GetBytes(Json.Serialize(message));
        output.Write(bytes.Length);
        output.Write(bytes);
        output.Flush();
    }

    private static object Handle(Request request, Action<object> report)
    {
        if (request == null) throw new InvalidDataException();
        switch (request.action)
        {
            case "open":
            case "folder":
                if (string.IsNullOrEmpty(request.file) || request.file != Path.GetFileName(request.file) ||
                    request.file.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                    !request.file.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException();
                var path = Path.Combine(Downloads(), request.file);
                if (!File.Exists(path)) throw new IOException("Dosya artık İndirilenler klasöründe değil.");
                if (request.action == "open") Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
                else Process.Start("explorer.exe", "/select," + Quote(path));
                return new { ok = true };
            case "update":
                Run("yt-dlp.exe", "--ignore-config", "--no-plugin-dirs", "--update");
                return new { ok = true, version = Run("yt-dlp.exe", "--ignore-config", "--version").Trim() };
            case "preview":
                if (!Valid(request)) throw new InvalidDataException();
                var preview = YtDlp(null, "--skip-download", "--print", "%(title)j",
                    "--print", "%(thumbnail)j", "--print", "%(duration)j", "--", request.url)
                    .Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                if (preview.Length < 3) throw new IOException("Önizleme alınamadı.");
                return new { ok = true, preview = new {
                    title = preview[0] == "NA" ? null : Json.Deserialize<string>(preview[0]),
                    thumbnail = preview[1] == "NA" ? null : Json.Deserialize<string>(preview[1]),
                    duration = preview[2] == "NA" ? null : Json.DeserializeObject(preview[2])
                } };
            case null:
            case "download":
                if (!Valid(request)) throw new InvalidDataException();
                return new { ok = true, file = SaveVideo(request, report) };
            default:
                throw new InvalidDataException();
        }
    }
    private static bool Valid(Request request)
    {
        if (request == null || request.url == null || !new[] { 0, 480, 720, 1080 }.Contains(request.quality)) return false;
        return Regex.IsMatch(request.url,
            @"\Ahttps://(?:www\.youtube\.com/(?:watch\?v=[A-Za-z0-9_-]{11}|(?:shorts|live)/[A-Za-z0-9_-]{11})"
            + @"|x\.com/(?:[A-Za-z0-9_]+|i/web)/status/[0-9]+"
            + @"|www\.instagram\.com/(?:p|reel|tv)/[A-Za-z0-9_-]+"
            + @"|www\.tiktok\.com/(?:@[A-Za-z0-9_.-]+/video/[0-9]+|t/[A-Za-z0-9]+)"
            + @"|(?:vm|vt)\.tiktok\.com/[A-Za-z0-9]+)\z");
    }

    private static string SaveVideo(Request request, Action<object> report)
    {
        var root = Downloads();
        Directory.CreateDirectory(root);
        var work = Path.Combine(root, ".yesil-video-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(work);

        try
        {
            string dimension = request.vertical ? "width" : "height";
            string limit = "[" + dimension + "<=" + request.quality + "]";
            string format = "bv" + limit + "+ba/b" + limit + "/bv" + limit + "/bv+ba/b/bv";
            var source = YtDlp(line => ReportProgress(line, report),
                "--no-simulate", "--progress", "--newline", "--progress-delta", "0.5",
                "--progress-template", "download:reva-progress:%(progress._percent_str)s|%(progress.eta)s",
                "--progress-template", "postprocess:reva-process",
                "-f", request.quality == 0 ? "bv+ba/b/bv" : format,
                // Prefer streams WhatsApp and Discord can play so most downloads need no re-encoding.
                "-S", (request.quality == 0 ? "res" : "res:" + request.quality) + ",hdr:sdr,vcodec:h264,acodec:aac",
                "--windows-filenames", "--restrict-filenames", "-P", work,
                "-o", "%(title).90s [%(id)s].%(ext)s", "--print", "after_move:filepath", "--", request.url)
                .Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries).LastOrDefault();
            if (source == null || !File.Exists(source)) throw new IOException("Video dosyası oluşturulamadı.");

            string output = MakeShareable(source, work, request.quality, report);

            var name = Path.GetFileNameWithoutExtension(source) + " - " + (request.quality == 0 ? "Orijinal" : request.quality + "p");
            for (int number = 1; ; number++)
            {
                string suffix = number == 1 ? "" : " (" + number + ")";
                var destination = Path.Combine(root, name + suffix + ".mp4");
                try { File.Move(output, destination); return Path.GetFileName(destination); }
                catch (IOException) { if (!File.Exists(destination)) throw; }
            }
        }
        finally
        {
            try { Directory.Delete(work, true); }
            catch (IOException) {}
            catch (UnauthorizedAccessException) {}
        }
    }

    // The .mp4 extension alone is not enough: VP9, AV1, HEVC or Opus inside an MP4 is rejected
    // by WhatsApp and has no preview in Discord. Always deliver 8-bit H.264 with AAC audio.
    private static string MakeShareable(string source, string work, int quality, Action<object> report)
    {
        var probe = Json.Deserialize<ProbeResult>(Run("ffprobe.exe", "-v", "error",
            "-show_entries", "stream=codec_type,codec_name,pix_fmt,width,height,channels:format=duration", "-of", "json", source));
        var streams = probe.streams ?? new MediaStream[0];
        var video = streams.FirstOrDefault(stream => stream.codec_type == "video");
        var audio = streams.FirstOrDefault(stream => stream.codec_type == "audio");
        if (video == null || video.width <= 0 || video.height <= 0)
            throw new IOException("Video çözünürlüğü okunamadı.");

        bool resize = quality > 0 && Math.Min(video.width, video.height) > quality;
        bool copyVideo = !resize && video.codec_name == "h264" && (video.pix_fmt == "yuv420p" || video.pix_fmt == "yuvj420p");
        bool copyAudio = audio == null || audio.codec_name == "aac" && audio.channels <= 2;

        double duration = 0;
        if (probe.format != null) double.TryParse(probe.format.duration, NumberStyles.Float, CultureInfo.InvariantCulture, out duration);
        report(new { stage = "processing" });

        var output = Path.Combine(work, "converted.mp4");
        int last = -1;
        Action<string> progress = line =>
        {
            var match = Regex.Match(line, @"^out_time_us=(\d+)$");
            if (!match.Success || duration <= 0) return;
            int percent = (int)Math.Min(100, double.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture) / duration / 10000);
            if (percent == last) return;
            last = percent;
            report(new { stage = "processing", percent });
        };

        // Above 1080p software encoding is too slow, so try the graphics card first.
        // Up to 1080p x264 is fast enough and makes smaller files, which are easier to send.
        int pixels = resize ? 0 : video.width * video.height;
        string[][] encoders = copyVideo ? new[] { new[] { "copy" } } : new[]
        {
            new[] { "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "27", "-b:v", "0", "-profile:v", "high" },
            new[] { "h264_amf", "-rc", "cqp", "-qp_i", "24", "-qp_p", "26", "-profile:v", "high" },
            new[] { "h264_qsv", "-global_quality", "25", "-profile:v", "high" },
            new[] { "libx264", "-preset", "veryfast", "-crf", "21", "-profile:v", "high" }
        }.Skip(pixels > 1920 * 1088 ? 0 : 3).ToArray();
        for (int index = 0; ; index++)
        {
            var args = new List<string> { "-y", "-nostdin", "-v", "error", "-nostats", "-progress", "pipe:1",
                "-i", source, "-map", "0:v:0", "-map", "0:a:0?" };
            if (!copyVideo)
            {
                string scale = !resize ? "scale=trunc(iw/2)*2:trunc(ih/2)*2" :
                    video.width < video.height ? "scale=" + quality + ":-2" : "scale=-2:" + quality;
                args.AddRange(new[] { "-vf", scale + ",format=yuv420p" });
            }
            args.Add("-c:v");
            args.AddRange(encoders[index]);
            args.AddRange(copyAudio ? new[] { "-c:a", "copy" } : new[] { "-c:a", "aac", "-b:a", "192k", "-ac", "2" });
            args.AddRange(new[] { "-tag:v", "avc1", "-movflags", "+faststart", output });
            try
            {
                RunWithProgress("ffmpeg.exe", progress, args.ToArray(), "out_time_us=");
                return output;
            }
            catch (IOException) { if (index == encoders.Length - 1) throw; }
        }
    }

    private sealed class ProbeResult
    {
        public MediaStream[] streams { get; set; }
        public MediaFormat format { get; set; }
    }

    private sealed class MediaFormat
    {
        public string duration { get; set; }
    }

    private sealed class MediaStream
    {
        public string codec_type { get; set; }
        public string codec_name { get; set; }
        public string pix_fmt { get; set; }
        public int width { get; set; }
        public int height { get; set; }
        public int channels { get; set; }
    }

    private static string YtDlp(Action<string> report, params string[] args)
    {
        var options = new[] { "--ignore-config", "--no-plugin-dirs", "--no-playlist", "--no-warnings",
            "--encoding", "utf-8", "--socket-timeout", "25", "--ffmpeg-location", Bin,
            "--js-runtimes", "deno:" + Path.Combine(Bin, "deno.exe") };
        return RunWithProgress("yt-dlp.exe", report, options.Concat(args).ToArray(), "reva-");
    }

    private static void ReportProgress(string line, Action<object> report)
    {
        if (line == "reva-process") { report(new { stage = "processing" }); return; }
        var match = Regex.Match(line, @"^reva-progress:\s*(\d+(?:\.\d+)?)%\|(\d+|NA)$");
        if (!match.Success) return;
        int eta;
        double percent = double.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        report(new { stage = "downloading", percent, eta = int.TryParse(match.Groups[2].Value, out eta) ? (int?)eta : null });
    }

    private static string Run(string executable, params string[] args)
    {
        return RunWithProgress(executable, null, args, null);
    }

    private static string RunWithProgress(string executable, Action<string> report, string[] args, string prefix)
    {
        var path = Path.Combine(Bin, executable);
        if (!File.Exists(path))
            throw new IOException(executable + " bulunamadı. Bu paketteki Kur.cmd dosyasını çalıştır.");
        var start = new ProcessStartInfo(path, string.Join(" ", args.Select(Quote)))
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };

        using (var process = Process.Start(start))
        {

            // yt-dlp can send progress to either stream. Keep protocol writes serialized.
            Action<string> synchronizedReport = null;
            if (report != null)
            {
                var gate = new object();
                synchronizedReport = line => { lock (gate) report(line); };
            }
            var stderr = Task.Run(() => ReadOutput(process.StandardError, synchronizedReport, prefix));
            var stdout = ReadOutput(process.StandardOutput, synchronizedReport, prefix);
            process.WaitForExit();
            var errors = stderr.GetAwaiter().GetResult();
            if (process.ExitCode != 0)
            {
                var lines = errors.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                var last = lines.LastOrDefault() ?? "Araç hata verdi.";
                if (last.Length > 350) last = last.Substring(0, 350);
                throw new IOException(last);
            }
            return stdout;
        }
    }

    private static string ReadOutput(StreamReader reader, Action<string> report, string prefix)
    {
        var output = new StringBuilder();
        string line;
        while ((line = reader.ReadLine()) != null)
        {
            if (report != null && line.StartsWith(prefix, StringComparison.Ordinal)) report(line);
            else output.AppendLine(line);
        }
        return output.ToString();
    }

    private static string Quote(string argument)
    {
        return "\"" + Regex.Replace(argument, @"(\\*)(\""|$)", match =>
        {
            var slashes = new string('\\', 2 * match.Groups[1].Length);
            return match.Groups[2].Value == "\"" ? slashes + "\\\"" : slashes;
        }) + "\"";
    }
}
