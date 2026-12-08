// BGS Overlay Hub - PC system-audio spectrum (WASAPI loopback) -> JSON lines on stdout.
//
// Compiled on the fly by windows/pc-audio.ps1 with Add-Type (the C# compiler that ships with
// Windows PowerShell 5.1 = C# 5, so NO newer syntax in this file: no $"", ?., =>, out var).
// No NuGet, no installs, no prebuilt binary. Core Audio is used through plain COM interop.
//
// Output (one JSON object per line, ASCII only):
//   {"type":"status","state":"ok|waiting|error","message":"...","device":"...","rate":48000}
//   {"type":"audio","level":0.31,"bass":0.52,"mid":0.30,"treble":0.12,"beat":false,"silent":false,"fft":[128 ints 0..255]}
//
// The DSP (class PcDsp) is a line-by-line port of src/audio/pcdsp.js. Keep them in sync:
// tools/verify-csharp-dsp.sh runs this file under Mono against test/fixtures/pcdsp-golden.json.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace BgsPcAudio
{
    // ---------------------------------------------------------------- DSP (port of pcdsp.js)
    public class FrameResult
    {
        public double Level, Bass, Mid, Treble, PeakDb;
        public bool Beat, Silent;
        public int[] Fft = new int[PcDsp.BINS];
    }

    public class PcDsp
    {
        public const int N = 2048;
        public const int BINS = 128;
        const double F_MIN = 30, F_MAX = 16000, TILT_DB_PER_OCT = 3, TILT_REF_HZ = 100;
        const double GATE_DB = -75, PEAK_FLOOR_DB = -60, PEAK_INIT_DB = -40, PEAK_ATTACK_S = 0.05, PEAK_RELEASE_DB_PER_S = 4, PEAK_FAST_AFTER_DB = 12, PEAK_FAST_RELEASE = 0.5, RANGE_DB = 48;
        const double SMOOTH_ATTACK_S = 0.02, SMOOTH_RELEASE_S = 0.11;
        const double BASS_MAX_HZ = 250, MID_MAX_HZ = 4000, BEAT_BASS_MAX_HZ = 150;
        const int BEAT_HIST = 30;
        const double BEAT_MIN = 0.25, BEAT_RATIO = 1.35, BEAT_ADD = 0.03, BEAT_REFRACTORY_S = 0.26;

        static double[] HANN;
        double[] lo = new double[BINS], hi = new double[BINS], fc = new double[BINS], tilt = new double[BINS];
        double[] ring = new double[N], re = new double[N], im = new double[N], mag = new double[N / 2 + 1];
        double[] x = new double[BINS], s = new double[BINS], db = new double[BINS];
        double peakDb = PEAK_INIT_DB, t = 0, lastBeat = -1e9, prevBass = 0;
        List<double> hist = new List<double>();

        static PcDsp()
        {
            HANN = new double[N];
            for (int i = 0; i < N; i++) HANN[i] = 0.5 - 0.5 * Math.Cos(2 * Math.PI * i / N);
        }

        public PcDsp(double sampleRate)
        {
            double hz = sampleRate / N;
            double fMax = Math.Min(F_MAX, sampleRate * 0.45);
            double r = Math.Pow(fMax / F_MIN, 1.0 / BINS);
            for (int i = 0; i < BINS; i++)
            {
                double f0 = F_MIN * Math.Pow(r, i), f1 = F_MIN * Math.Pow(r, i + 1);
                lo[i] = f0 / hz; hi[i] = f1 / hz; fc[i] = Math.Sqrt(f0 * f1);
                tilt[i] = TILT_DB_PER_OCT * Math.Log(fc[i] / TILT_REF_HZ, 2);
            }
        }

        public void Push(double[] samples, int count)
        {
            if (count >= N) { Array.Copy(samples, count - N, ring, 0, N); return; }
            Array.Copy(ring, count, ring, 0, N - count);
            Array.Copy(samples, 0, ring, N - count, count);
        }

        static void Fft(double[] re, double[] im)
        {
            int n = re.Length;
            for (int i = 1, j = 0; i < n; i++)
            {
                int bit = n >> 1;
                for (; (j & bit) != 0; bit >>= 1) j ^= bit;
                j ^= bit;
                if (i < j) { double tr = re[i]; re[i] = re[j]; re[j] = tr; tr = im[i]; im[i] = im[j]; im[j] = tr; }
            }
            for (int len = 2; len <= n; len <<= 1)
            {
                double ang = -2 * Math.PI / len; int half = len >> 1;
                for (int k = 0; k < half; k++)
                {
                    double wr = Math.Cos(ang * k), wi = Math.Sin(ang * k);
                    for (int i = k; i < n; i += len)
                    {
                        int j = i + half;
                        double xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
                        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
                    }
                }
            }
        }

        static double Clamp01(double v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

        public FrameResult Frame(double dt)
        {
            double sq = 0;
            for (int i = 0; i < N; i++) { double v = ring[i]; sq += v * v; re[i] = v * HANN[i]; im[i] = 0; }
            double rmsDb = 20 * Math.Log10(Math.Sqrt(sq / N) + 1e-12);
            Fft(re, im);
            double norm = 4.0 / N;
            for (int k = 0; k <= N / 2; k++) mag[k] = Math.Sqrt(re[k] * re[k] + im[k] * im[k]) * norm;
            bool gated = rmsDb < GATE_DB;
            double frameMax = -1e9;
            for (int i = 0; i < BINS; i++)
            {
                double m;
                if (hi[i] - lo[i] < 1)
                {
                    double c = (lo[i] + hi[i]) / 2; int k0 = (int)Math.Floor(c); double f = c - k0;
                    m = mag[k0] * (1 - f) + mag[Math.Min(k0 + 1, N / 2)] * f;
                }
                else
                {
                    m = 0;
                    int kEnd = (int)Math.Floor(hi[i]);
                    for (int k = (int)Math.Ceiling(lo[i]); k <= kEnd && k <= N / 2; k++) if (mag[k] > m) m = mag[k];
                }
                db[i] = 20 * Math.Log10(Math.Max(m, 1e-7)) + tilt[i];
                if (db[i] > frameMax) frameMax = db[i];
            }
            if (!gated)
            {
                if (frameMax > peakDb) peakDb += (frameMax - peakDb) * (1 - Math.Exp(-dt / PEAK_ATTACK_S));
                else peakDb -= (PEAK_RELEASE_DB_PER_S + PEAK_FAST_RELEASE * Math.Max(0, peakDb - frameMax - PEAK_FAST_AFTER_DB)) * dt;
                if (peakDb < PEAK_FLOOR_DB) peakDb = PEAK_FLOOR_DB;
            }
            double bas = peakDb - RANGE_DB;
            for (int i = 0; i < BINS; i++) x[i] = gated ? 0 : Clamp01((db[i] - bas) / RANGE_DB);
            double aA = 1 - Math.Exp(-dt / SMOOTH_ATTACK_S), aR = 1 - Math.Exp(-dt / SMOOTH_RELEASE_S);
            FrameResult res = new FrameResult();
            double sumAll = 0, sb = 0, sm = 0, st = 0, bb = 0; int nb = 0, nm = 0, nt = 0, nbb = 0;
            for (int i = 0; i < BINS; i++)
            {
                s[i] += (x[i] - s[i]) * (x[i] > s[i] ? aA : aR);
                res.Fft[i] = (int)Math.Floor(s[i] * 255 + 0.5);
                sumAll += s[i];
                double f = fc[i];
                if (f < BASS_MAX_HZ) { sb += s[i]; nb++; } else if (f < MID_MAX_HZ) { sm += s[i]; nm++; } else { st += s[i]; nt++; }
                if (f < BEAT_BASS_MAX_HZ) { bb += x[i]; nbb++; }
            }
            double bassRaw = nbb > 0 ? bb / nbb : 0;
            t += dt;
            double avg = 0; for (int i = 0; i < hist.Count; i++) avg += hist[i];
            avg = hist.Count > 0 ? avg / hist.Count : 0;
            bool beat = !gated && bassRaw > BEAT_MIN && bassRaw > avg * BEAT_RATIO + BEAT_ADD && bassRaw > prevBass && t - lastBeat >= BEAT_REFRACTORY_S;
            if (beat) lastBeat = t;
            hist.Add(bassRaw); if (hist.Count > BEAT_HIST) hist.RemoveAt(0);
            prevBass = bassRaw;
            res.Level = Clamp01(sumAll / BINS * 1.5);
            res.Bass = nb > 0 ? sb / nb : 0; res.Mid = nm > 0 ? sm / nm : 0; res.Treble = nt > 0 ? st / nt : 0;
            res.Beat = beat; res.Silent = gated; res.PeakDb = peakDb;
            return res;
        }
    }

    // ---------------------------------------------------------------- Core Audio COM interop
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
        [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
        [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore props);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid fmtid; public int pid; }
    [StructLayout(LayoutKind.Sequential)] struct PropVariant { public ushort vt; public ushort r1, r2, r3; public IntPtr p; public IntPtr p2; }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetAt(int index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
        [PreserveSig] int Commit();
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out int frames, out int flags, out long devicePosition, out long qpcPosition);
        [PreserveSig] int ReleaseBuffer(int frames);
        [PreserveSig] int GetNextPacketSize(out int frames);
    }

    // ---------------------------------------------------------------- capture + streaming
    public static class Runner
    {
        const int LOOPBACK = 0x00020000;
        const int CLSCTX_ALL = 23;
        const int AUDCLNT_BUFFERFLAGS_SILENT = 2;
        static readonly Guid IID_IAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
        static readonly Guid IID_IAudioCaptureClient = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
        static TextWriter outw;
        static int parentPid;
        static string lastStatus = "";

        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant pv);

        static string Esc(string s)
        {
            StringBuilder b = new StringBuilder();
            foreach (char c in s ?? "")
            {
                if (c == '"' || c == '\\') { b.Append('\\').Append(c); }
                else if (c < 32 || c > 126) { b.Append("\\u").Append(((int)c).ToString("x4")); }
                else b.Append(c);
            }
            return b.ToString();
        }

        static void Write(string line)
        {
            try { outw.WriteLine(line); outw.Flush(); }
            catch (IOException) { Environment.Exit(0); }   // the hub closed the pipe: stop
        }

        static void Status(string state, string message, string device, int rate)
        {
            string key = state + "|" + message + "|" + device;
            if (key == lastStatus) return;
            lastStatus = key;
            Write("{\"type\":\"status\",\"state\":\"" + state + "\",\"message\":\"" + Esc(message) + "\",\"device\":\"" + Esc(device) + "\",\"rate\":" + rate + "}");
        }

        static string D(double v) { return v.ToString("0.###", CultureInfo.InvariantCulture); }

        static string ToJson(FrameResult f)
        {
            StringBuilder b = new StringBuilder(900);
            b.Append("{\"type\":\"audio\",\"level\":").Append(D(f.Level)).Append(",\"bass\":").Append(D(f.Bass))
             .Append(",\"mid\":").Append(D(f.Mid)).Append(",\"treble\":").Append(D(f.Treble))
             .Append(",\"beat\":").Append(f.Beat ? "true" : "false").Append(",\"silent\":").Append(f.Silent ? "true" : "false").Append(",\"fft\":[");
            for (int i = 0; i < f.Fft.Length; i++) { if (i > 0) b.Append(','); b.Append(f.Fft[i]); }
            b.Append("]}");
            return b.ToString();
        }

        static bool ParentGone()
        {
            if (parentPid <= 0) return false;
            try { Process.GetProcessById(parentPid); return false; } catch (ArgumentException) { return true; } catch (Exception) { return false; }
        }

        static string FriendlyName(IMMDevice dev, string fallback)
        {
            try
            {
                IPropertyStore ps; if (dev.OpenPropertyStore(0, out ps) != 0) return fallback;
                PropertyKey key = new PropertyKey(); key.fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"); key.pid = 14; // PKEY_Device_FriendlyName
                PropVariant pv; string name = fallback;
                if (ps.GetValue(ref key, out pv) == 0) { if (pv.vt == 31 && pv.p != IntPtr.Zero) name = Marshal.PtrToStringUni(pv.p); PropVariantClear(ref pv); }
                Marshal.ReleaseComObject(ps);
                return string.IsNullOrEmpty(name) ? fallback : name;
            }
            catch (Exception) { return fallback; }
        }

        static string DefaultDeviceId(IMMDeviceEnumerator en)
        {
            IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 0, out dev) != 0 || dev == null) return null;
            string id; dev.GetId(out id); Marshal.ReleaseComObject(dev); return id;
        }

        static float[] fscratch = new float[0];
        static short[] sscratch = new short[0];

        // Converts interleaved frames to mono doubles.
        static int ToMono(IntPtr data, int frames, int channels, int bits, bool isFloat, bool silent, double[] dst)
        {
            int total = frames * channels;
            if (silent) { for (int i = 0; i < frames; i++) dst[i] = 0; return frames; }
            if (isFloat && bits == 32)
            {
                if (fscratch.Length < total) fscratch = new float[total];
                Marshal.Copy(data, fscratch, 0, total);
                for (int i = 0; i < frames; i++) { double sum = 0; for (int c = 0; c < channels; c++) sum += fscratch[i * channels + c]; dst[i] = sum / channels; }
                return frames;
            }
            if (bits == 16)
            {
                if (sscratch.Length < total) sscratch = new short[total];
                Marshal.Copy(data, sscratch, 0, total);
                for (int i = 0; i < frames; i++) { double sum = 0; for (int c = 0; c < channels; c++) sum += sscratch[i * channels + c] / 32768.0; dst[i] = sum / channels; }
                return frames;
            }
            for (int i = 0; i < frames; i++)
            {
                double sum = 0;
                for (int c = 0; c < channels; c++)
                {
                    int idx = i * channels + c; double v = 0;
                    if (bits == 24) { int o = idx * 3; int w = Marshal.ReadByte(data, o) | (Marshal.ReadByte(data, o + 1) << 8) | (Marshal.ReadByte(data, o + 2) << 16); if ((w & 0x800000) != 0) w |= unchecked((int)0xFF000000); v = w / 8388608.0; }
                    else if (bits == 32) v = Marshal.ReadInt32(data, idx * 4) / 2147483648.0;
                    sum += v;
                }
                dst[i] = sum / channels;
            }
            return frames;
        }

        // One capture session on the default render device; returns when the device changes or fails.
        static void CaptureSession(IMMDeviceEnumerator en, double fps)
        {
            IMMDevice dev = null; IAudioClient client = null; IAudioCaptureClient cap = null; IntPtr fmt = IntPtr.Zero; bool started = false;
            try
            {
                int hr = en.GetDefaultAudioEndpoint(0, 0, out dev);
                if (hr != 0 || dev == null) { Status("waiting", "No audio output device found", "", 0); Thread.Sleep(1500); return; }
                string devId; dev.GetId(out devId);
                string name = FriendlyName(dev, devId);
                object o; Guid iid = IID_IAudioClient;
                hr = dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o);
                if (hr != 0) { Status("error", "Cannot open the output device (0x" + hr.ToString("X8") + ")", name, 0); Thread.Sleep(2000); return; }
                client = (IAudioClient)o;
                hr = client.GetMixFormat(out fmt);
                if (hr != 0) { Status("error", "Cannot read the device format (0x" + hr.ToString("X8") + ")", name, 0); Thread.Sleep(2000); return; }
                int tag = Marshal.ReadInt16(fmt, 0), channels = Marshal.ReadInt16(fmt, 2), rate = Marshal.ReadInt32(fmt, 4), bits = Marshal.ReadInt16(fmt, 14);
                bool isFloat = tag == 3;
                if (tag == -2) { int sub = Marshal.ReadInt32(fmt, 24); isFloat = sub == 3; }
                if (channels < 1 || rate < 8000) { Status("error", "Unsupported device format", name, 0); Thread.Sleep(2000); return; }
                hr = client.Initialize(0, LOOPBACK, 10000000L, 0, fmt, IntPtr.Zero);
                if (hr != 0) { Status("error", "Cannot capture this device (0x" + hr.ToString("X8") + "). Is it in exclusive mode?", name, rate); Thread.Sleep(2000); return; }
                Guid ccid = IID_IAudioCaptureClient; object co;
                hr = client.GetService(ref ccid, out co);
                if (hr != 0) { Status("error", "Cannot start capture (0x" + hr.ToString("X8") + ")", name, rate); Thread.Sleep(2000); return; }
                cap = (IAudioCaptureClient)co;
                hr = client.Start();
                if (hr != 0) { Status("error", "Cannot start capture (0x" + hr.ToString("X8") + ")", name, rate); Thread.Sleep(2000); return; }
                started = true;
                Status("ok", "Capturing " + name + " (" + rate + " Hz)", name, rate);

                PcDsp dsp = new PcDsp(rate);
                double[] buf = new double[rate]; // up to 1 s per packet
                double[] zeros = new double[rate];
                Stopwatch sw = Stopwatch.StartNew();
                double period = 1000.0 / fps, nextTick = period, lastTick = 0, lastIdCheck = 0, lastParent = 0;
                long samplesSinceTick = 0;
                while (true)
                {
                    int pkt;
                    hr = cap.GetNextPacketSize(out pkt);
                    if (hr != 0) { Status("waiting", "Audio device changed, reconnecting", name, rate); return; }
                    while (pkt > 0)
                    {
                        IntPtr data; int frames, flags; long dp, qp;
                        hr = cap.GetBuffer(out data, out frames, out flags, out dp, out qp);
                        if (hr != 0) { Status("waiting", "Audio device changed, reconnecting", name, rate); return; }
                        int n = Math.Min(frames, buf.Length);
                        ToMono(data, n, channels, bits, isFloat, (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0, buf);
                        cap.ReleaseBuffer(frames);
                        dsp.Push(buf, n); samplesSinceTick += n;
                        hr = cap.GetNextPacketSize(out pkt);
                        if (hr != 0) { Status("waiting", "Audio device changed, reconnecting", name, rate); return; }
                    }
                    double now = sw.Elapsed.TotalMilliseconds;
                    if (now >= nextTick)
                    {
                        double dt = (now - lastTick) / 1000.0; lastTick = now;
                        nextTick = now + period;
                        if (samplesSinceTick == 0)
                        {   // loopback delivers NO packets while nothing plays: feed silence on the clock
                            int z = (int)Math.Min(zeros.Length, dt * rate); dsp.Push(zeros, z);
                        }
                        samplesSinceTick = 0;
                        Write(ToJson(dsp.Frame(dt)));
                    }
                    if (now - lastIdCheck > 1000)
                    {
                        lastIdCheck = now;
                        string cur = DefaultDeviceId(en);
                        if (cur != devId) { Status("waiting", "Default output device changed, reconnecting", name, rate); return; }
                    }
                    if (now - lastParent > 2000) { lastParent = now; if (ParentGone()) Environment.Exit(0); }
                    Thread.Sleep(4);
                }
            }
            catch (COMException e) { Status("waiting", "Audio device error 0x" + e.ErrorCode.ToString("X8") + ", reconnecting", "", 0); }
            finally
            {
                try { if (started && client != null) client.Stop(); } catch (Exception) { }
                if (fmt != IntPtr.Zero) Marshal.FreeCoTaskMem(fmt);
                if (cap != null) Marshal.ReleaseComObject(cap);
                if (client != null) Marshal.ReleaseComObject(client);
                if (dev != null) Marshal.ReleaseComObject(dev);
            }
        }

        // Entry point used by pc-audio.ps1
        public static void Run(double fps, int hubPid)
        {
            parentPid = hubPid;
            outw = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            if (fps < 10) fps = 10; if (fps > 90) fps = 90;
            while (true)
            {
                IMMDeviceEnumerator en = null;
                try
                {
                    en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
                    CaptureSession(en, fps);
                }
                catch (Exception e) { Status("error", "Windows audio is not available: " + e.Message, "", 0); Thread.Sleep(3000); }
                finally { if (en != null) Marshal.ReleaseComObject(en); }
                if (ParentGone()) return;
                Thread.Sleep(500);
            }
        }

        // Developer self-test (Mono/Linux or Windows): mcs windows/pc-audio.cs && mono pc-audio.exe --selftest in.f32 48000 40 > out.jsonl
        // in.f32 = mono little-endian float32 samples. Prints one JSON audio line per hop (rate/fps samples).
        public static int Main(string[] args)
        {
            if (args.Length >= 4 && args[0] == "--selftest")
            {
                byte[] raw = File.ReadAllBytes(args[1]);
                int rate = int.Parse(args[2], CultureInfo.InvariantCulture); double fps = double.Parse(args[3], CultureInfo.InvariantCulture);
                outw = Console.Out;
                PcDsp dsp = new PcDsp(rate);
                int hop = (int)Math.Round(rate / fps), total = raw.Length / 4;
                double[] chunk = new double[hop];
                for (int pos = 0; pos + hop <= total; pos += hop)
                {
                    for (int i = 0; i < hop; i++) chunk[i] = BitConverter.ToSingle(raw, (pos + i) * 4);
                    dsp.Push(chunk, hop);
                    Console.WriteLine(ToJson(dsp.Frame(1.0 / fps)));
                }
                return 0;
            }
            Run(40, 0);
            return 0;
        }
    }
}
