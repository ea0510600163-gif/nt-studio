export const PS_WORKER_SCRIPT = `
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$csharp = @'
using System;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;

public class NtDesktopWin32 {
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("winmm.dll")]
    public static extern uint timeBeginPeriod(uint uPeriod);

    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    public static extern IntPtr WindowFromPoint(POINT point);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    public static extern int GetSystemMetrics(int nIndex);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public INPUTUNION U;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct INPUTUNION {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;
    public const uint MOUSEEVENTF_HWHEEL = 0x01000;

    public const uint INPUT_KEYBOARD = 1;
    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const uint KEYEVENTF_UNICODE = 0x0004;

    public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
    public static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
    public const uint SWP_NOSIZE = 0x0001;
    public const uint SWP_NOMOVE = 0x0002;
    public const uint SWP_SHOWWINDOW = 0x0040;

    private static readonly Random rng = new Random();

    static NtDesktopWin32() {
        try {
            if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware();
        } catch { try { SetProcessDPIAware(); } catch {} }
        try { timeBeginPeriod(1); } catch {}
    }

    public const uint INPUT_MOUSE = 0;
    public const uint MOUSEEVENTF_MOVE = 0x0001;
    public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

    private static int AbsCoord(int v, int originMetric, int sizeMetric) {
        int origin = GetSystemMetrics(originMetric);
        int size = Math.Max(1, GetSystemMetrics(sizeMetric));
        double n = (v - origin) * 65535.0 / size;
        if (n < 0) return 0;
        if (n > 65535) return 65535;
        return (int)Math.Round(n);
    }

    private static INPUT MouseInput(int dx, int dy, uint flags, uint data) {
        INPUT inp = new INPUT();
        inp.type = INPUT_MOUSE;
        inp.U.mi.dx = dx;
        inp.U.mi.dy = dy;
        inp.U.mi.mouseData = (uint)data;
        inp.U.mi.dwFlags = flags;
        inp.U.mi.time = 0;
        inp.U.mi.dwExtraInfo = IntPtr.Zero;
        return inp;
    }

    private static bool SendAll(INPUT[] arr) {
        if (arr.Length == 0) return true;
        return SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT))) == (uint)arr.Length;
    }

    private static bool CursorAt(int x, int y, int tol) {
        POINT p;
        return GetCursorPos(out p) && Math.Abs(p.X - x) <= tol && Math.Abs(p.Y - y) <= tol;
    }

    private static void RestoreIfStillAt(int targetX, int targetY, int restoreX, int restoreY) {
        if (restoreX < 0 || restoreY < 0) return;
        if (CursorAt(targetX, targetY, 3)) SetCursorPos(restoreX, restoreY);
    }

    private static bool TryMoveTo(int x, int y) {
        int ax = AbsCoord(x, 76, 78);
        int ay = AbsCoord(y, 77, 79);
        if (!SendAll(new INPUT[] { MouseInput(ax, ay, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE, 0) })) return false;
        return CursorAt(x, y, 3);
    }

    public static int ScreenWidth() { return GetSystemMetrics(0); }
    public static int ScreenHeight() { return GetSystemMetrics(1); }

    public static string ActiveWindowTitle() {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return "";
        StringBuilder sb = new StringBuilder(512);
        GetWindowText(h, sb, 512);
        return sb.ToString();
    }

    public static string ActiveWindowProcess() {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return "";
        uint pid = 0;
        GetWindowThreadProcessId(h, out pid);
        try { return Process.GetProcessById((int)pid).ProcessName; } catch { return ""; }
    }

    public static int AutoDuration(double dist) {
        double d = 52 + 28 * Math.Log(1 + dist / 80.0, 2);
        d += rng.Next(-6, 10);
        return (int)Math.Max(50, Math.Min(185, d));
    }

    private static double Smoother(double t) { return t * t * t * (t * (t * 6 - 15) + 10); }

    public static bool SettleAt(int x, int y) {
        for (int k = 0; k < 4; k++) {
            SetCursorPos(x, y);
            POINT p;
            if (GetCursorPos(out p) && Math.Abs(p.X - x) <= 1 && Math.Abs(p.Y - y) <= 1) return true;
            Thread.Sleep(5);
        }
        return false;
    }

    public static void SmoothMove(int targetX, int targetY, int durationMs, bool straight = false) {
        POINT start;
        if (!GetCursorPos(out start)) { SettleAt(targetX, targetY); return; }
        double dx = targetX - start.X;
        double dy = targetY - start.Y;
        double dist = Math.Sqrt(dx * dx + dy * dy);
        if (dist < 3) { SettleAt(targetX, targetY); return; }
        if (durationMs < 0) durationMs = AutoDuration(dist);
        if (durationMs > 2500) durationMs = 2500;
        if (durationMs <= 8) { SettleAt(targetX, targetY); return; }

        double nx = -dy / dist;
        double ny = dx / dist;
        double bend = straight ? 0 : Math.Min(28.0, dist * 0.045) * (rng.Next(0, 2) == 0 ? 1 : -1) * (0.5 + rng.NextDouble() * 0.5);
        double c1x = start.X + dx * 0.30 + nx * bend, c1y = start.Y + dy * 0.30 + ny * bend;
        double c2x = start.X + dx * 0.72 + nx * bend * 0.5, c2y = start.Y + dy * 0.72 + ny * bend * 0.5;

        int steps = Math.Max(8, Math.Min(45, durationMs / 6));
        Stopwatch sw = Stopwatch.StartNew();
        int lastX = start.X, lastY = start.Y;
        for (int i = 1; i <= steps; i++) {
            POINT now;
            if (i > 1 && GetCursorPos(out now) && (Math.Abs(now.X - lastX) > 12 || Math.Abs(now.Y - lastY) > 12)) return;
            double t = Smoother((double)i / steps);
            double u = 1.0 - t;
            double px = u * u * u * start.X + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * targetX;
            double py = u * u * u * start.Y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * targetY;
            lastX = (int)Math.Round(px);
            lastY = (int)Math.Round(py);
            SetCursorPos(lastX, lastY);
            int due = (int)((long)durationMs * i / steps);
            int wait = due - (int)sw.ElapsedMilliseconds;
            if (wait > 0) Thread.Sleep(wait);
        }
        if (CursorAt(lastX, lastY, 6)) SettleAt(targetX, targetY);
    }

    public static void Click(string button, int x, int y, int count, int moveMs) {
        uint down = MOUSEEVENTF_LEFTDOWN;
        uint up = MOUSEEVENTF_LEFTUP;
        if (button == "right") { down = MOUSEEVENTF_RIGHTDOWN; up = MOUSEEVENTF_RIGHTUP; }
        else if (button == "middle") { down = MOUSEEVENTF_MIDDLEDOWN; up = MOUSEEVENTF_MIDDLEUP; }
        bool haveTarget = x >= 0 && y >= 0;
        int savedX = -1, savedY = -1;
        if (haveTarget) {
            POINT saved;
            if (!GetCursorPos(out saved)) return;
            savedX = saved.X; savedY = saved.Y;
            if (!TryMoveTo(x, y)) return;
            Thread.Sleep(2);
        }
        try {
            int n = Math.Max(1, Math.Min(3, count));
            for (int i = 0; i < n; i++) {
                SendAll(new INPUT[] { MouseInput(0, 0, down, 0) });
                Thread.Sleep(6);
                SendAll(new INPUT[] { MouseInput(0, 0, up, 0) });
                if (i + 1 < n) Thread.Sleep(14);
            }
        } finally {
            if (haveTarget) RestoreIfStillAt(x, y, savedX, savedY);
        }
    }

    public static void MouseButton(string button, bool isDown, int x, int y, int moveMs, int restoreX = -1, int restoreY = -1) {
        uint flag = isDown ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
        if (button == "right") flag = isDown ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
        else if (button == "middle") flag = isDown ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
        bool haveTarget = x >= 0 && y >= 0;
        bool placed = true;
        if (haveTarget) {
            placed = TryMoveTo(x, y);
            if (placed) Thread.Sleep(2);
        }
        if (isDown && haveTarget && !placed) return;
        SendAll(new INPUT[] { MouseInput(0, 0, flag, 0) });
        if (!isDown && haveTarget && placed) RestoreIfStillAt(x, y, restoreX, restoreY);
    }

    public static void Scroll(string dir, int amount, int x, int y, int moveMs) {
        bool haveTarget = x >= 0 && y >= 0;
        int savedX = -1, savedY = -1;
        if (haveTarget) {
            POINT saved;
            if (!GetCursorPos(out saved)) return;
            savedX = saved.X; savedY = saved.Y;
            if (!TryMoveTo(x, y)) return;
            Thread.Sleep(2);
        }
        try {
            int clicks = Math.Max(1, Math.Min(60, amount));
            bool horizontal = (dir == "left" || dir == "right");
            int sign = (dir == "up" || dir == "right") ? 1 : -1;
            uint wheelFlag = horizontal ? MOUSEEVENTF_HWHEEL : MOUSEEVENTF_WHEEL;
            INPUT[] batch = new INPUT[clicks];
            for (int i = 0; i < clicks; i++) batch[i] = MouseInput(0, 0, wheelFlag, (uint)(120 * sign));
            SendAll(batch);
        } finally {
            if (haveTarget) RestoreIfStillAt(x, y, savedX, savedY);
        }
    }

    public static void DragPath(int startX, int startY, int targetX, int targetY, int durationMs, int restoreX, int restoreY) {
        int rx = restoreX, ry = restoreY;
        POINT cur;
        if (rx < 0 && GetCursorPos(out cur)) { rx = cur.X; ry = cur.Y; }
        if (!TryMoveTo(startX, startY)) return;
        Thread.Sleep(4);
        bool aborted = false;
        bool downSent = false;
        int lastX = startX, lastY = startY;
        try {
            SendAll(new INPUT[] { MouseInput(0, 0, MOUSEEVENTF_LEFTDOWN, 0) });
            downSent = true;
            Thread.Sleep(10);
            int total = Math.Max(40, Math.Min(3000, durationMs));
            Stopwatch sw = Stopwatch.StartNew();
            while (true) {
                double t = Math.Min(1.0, (double)sw.ElapsedMilliseconds / total);
                double e = Smoother(t);
                int px = (int)Math.Round(startX + (targetX - startX) * e);
                int py = (int)Math.Round(startY + (targetY - startY) * e);
                POINT now;
                if (GetCursorPos(out now) && (Math.Abs(now.X - lastX) > 14 || Math.Abs(now.Y - lastY) > 14)) { aborted = true; break; }
                lastX = px; lastY = py;
                SetCursorPos(px, py);
                if (t >= 1.0) break;
                int due = (int)Math.Round(total * t);
                int wait = due + 8 - (int)sw.ElapsedMilliseconds;
                if (wait > 0) Thread.Sleep(wait);
            }
        } finally {
            if (downSent) SendAll(new INPUT[] { MouseInput(0, 0, MOUSEEVENTF_LEFTUP, 0) });
        }
        if (!aborted) RestoreIfStillAt(targetX, targetY, rx, ry);
    }

    public static void DragPathPoints(int[] xs, int[] ys, int durationMs, int restoreX, int restoreY) {
        if (xs == null || ys == null || xs.Length < 2 || xs.Length != ys.Length) return;
        int rx = restoreX, ry = restoreY;
        POINT cur;
        if (rx < 0 && GetCursorPos(out cur)) { rx = cur.X; ry = cur.Y; }
        if (!TryMoveTo(xs[0], ys[0])) return;
        Thread.Sleep(4);
        double[] cum = new double[xs.Length];
        for (int i = 1; i < xs.Length; i++) {
            double seg = Math.Sqrt(Math.Pow(xs[i] - xs[i - 1], 2) + Math.Pow(ys[i] - ys[i - 1], 2));
            cum[i] = cum[i - 1] + seg;
        }
        double totalDist = Math.Max(1.0, cum[xs.Length - 1]);
        bool aborted = false;
        bool downSent = false;
        int lastX = xs[0], lastY = ys[0];
        try {
            SendAll(new INPUT[] { MouseInput(0, 0, MOUSEEVENTF_LEFTDOWN, 0) });
            downSent = true;
            Thread.Sleep(10);
            int total = Math.Max(40, Math.Min(4000, durationMs));
            Stopwatch sw = Stopwatch.StartNew();
            while (true) {
                double t = Math.Min(1.0, (double)sw.ElapsedMilliseconds / total);
                double e = Smoother(t);
                double d = e * totalDist;
                int k = 0;
                while (k < xs.Length - 1 && cum[k + 1] < d) k++;
                double segLen = Math.Max(1.0, cum[k + 1] - cum[k]);
                double frac = Math.Max(0.0, Math.Min(1.0, (d - cum[k]) / segLen));
                int px = (int)Math.Round(xs[k] + (xs[k + 1] - xs[k]) * frac);
                int py = (int)Math.Round(ys[k] + (ys[k + 1] - ys[k]) * frac);
                POINT now;
                if (GetCursorPos(out now) && (Math.Abs(now.X - lastX) > 14 || Math.Abs(now.Y - lastY) > 14)) { aborted = true; break; }
                lastX = px; lastY = py;
                SetCursorPos(px, py);
                if (t >= 1.0) break;
                int due = (int)Math.Round(total * t);
                int wait = due + 8 - (int)sw.ElapsedMilliseconds;
                if (wait > 0) Thread.Sleep(wait);
            }
        } finally {
            if (downSent) SendAll(new INPUT[] { MouseInput(0, 0, MOUSEEVENTF_LEFTUP, 0) });
        }
        if (!aborted) RestoreIfStillAt(xs[xs.Length - 1], ys[ys.Length - 1], rx, ry);
    }

    private static void FlushUnicode(List<ushort> buf) {
        if (buf.Count == 0) return;
        INPUT[] inputs = new INPUT[buf.Count * 2];
        for (int i = 0; i < buf.Count; i++) {
            inputs[2 * i].type = INPUT_KEYBOARD;
            inputs[2 * i].U.ki.wVk = 0;
            inputs[2 * i].U.ki.wScan = buf[i];
            inputs[2 * i].U.ki.dwFlags = KEYEVENTF_UNICODE;
            inputs[2 * i + 1].type = INPUT_KEYBOARD;
            inputs[2 * i + 1].U.ki.wVk = 0;
            inputs[2 * i + 1].U.ki.wScan = buf[i];
            inputs[2 * i + 1].U.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
        }
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        buf.Clear();
    }

    public static void TypeUnicode(string text, int delayMs) {
        if (string.IsNullOrEmpty(text)) return;
        bool burst = delayMs <= 0 || text.Length > 70;
        int baseD = delayMs > 0 ? Math.Min(40, delayMs) : 6;
        List<ushort> buf = new List<ushort>();
        for (int idx = 0; idx < text.Length; idx++) {
            char ch = text[idx];
            if (ch == (char)13) continue;
            if (ch == (char)10 || ch == (char)9) {
                FlushUnicode(buf);
                byte vk = ch == (char)10 ? (byte)0x0D : (byte)0x09;
                keybd_event(vk, 0, 0, UIntPtr.Zero);
                Thread.Sleep(10);
                keybd_event(vk, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                Thread.Sleep(burst ? 2 : 12);
                continue;
            }
            buf.Add((ushort)ch);
            if (burst) {
                if (buf.Count >= 64 && !(char.IsHighSurrogate(ch) && idx + 1 < text.Length)) { FlushUnicode(buf); Thread.Sleep(1); }
                continue;
            }
            if (buf.Count >= 2) {
                FlushUnicode(buf);
                Thread.Sleep(Math.Max(3, baseD));
            }
        }
        FlushUnicode(buf);
    }

    public static void PressVk(byte[] modifiers, byte mainKey, int holdMs) {
        foreach (byte m in modifiers) {
            keybd_event(m, 0, 0, UIntPtr.Zero);
            Thread.Sleep(12);
        }
        if (mainKey != 0) {
            keybd_event(mainKey, 0, 0, UIntPtr.Zero);
            Thread.Sleep(Math.Max(25, Math.Min(5000, holdMs)));
            keybd_event(mainKey, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        } else if (holdMs > 0) {
            Thread.Sleep(Math.Min(5000, holdMs));
        }
        for (int i = modifiers.Length - 1; i >= 0; i--) {
            Thread.Sleep(10);
            keybd_event(modifiers[i], 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        }
    }

    public static bool IsForeground(IntPtr hWnd) {
        return hWnd != IntPtr.Zero && GetForegroundWindow() == hWnd;
    }

    private static bool ForceForeground(IntPtr hWnd) {
        IntPtr fg = GetForegroundWindow();
        uint dummy = 0;
        uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
        uint targetThread = GetWindowThreadProcessId(hWnd, out dummy);
        uint curThread = GetCurrentThreadId();
        bool attachedFg = false, attachedTarget = false;
        try {
            if (fgThread != 0 && fgThread != curThread) attachedFg = AttachThreadInput(curThread, fgThread, true);
            if (targetThread != 0 && targetThread != curThread) attachedTarget = AttachThreadInput(curThread, targetThread, true);
            BringWindowToTop(hWnd);
            SetWindowPos(hWnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetWindowPos(hWnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetForegroundWindow(hWnd);
        } finally {
            if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
            if (attachedFg) AttachThreadInput(curThread, fgThread, false);
        }
        Thread.Sleep(90);
        return IsForeground(hWnd);
    }

    private static bool ForceForegroundWithAltUnlock(IntPtr hWnd) {
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        Thread.Sleep(30);
        keybd_event(0x12, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        Thread.Sleep(70);
        return ForceForeground(hWnd);
    }

    public static int FocusWindowByQuery(string query, bool maximize) {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(q)) return 0;
        if (q.EndsWith(".exe")) q = q.Substring(0, q.Length - 4);
        IntPtr found = IntPtr.Zero;
        int bestScore = 0;
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            StringBuilder sb = new StringBuilder(512);
            GetWindowText(hWnd, sb, 512);
            string title = sb.ToString();
            if (string.IsNullOrWhiteSpace(title)) return true;
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            string procName = "";
            try { procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
            string p = procName.ToLowerInvariant();
            string t = title.ToLowerInvariant();
            int score = 0;
            if (p == q) score = 100;
            else if ((q == "mspaint" && p == "paint") || (q == "paint" && p == "mspaint")) score = 100;
            else if (p.Contains(q)) score = 80;
            else if (t.StartsWith(q)) score = 70;
            else if (t.Contains(q)) score = 60;
            if (score > bestScore) {
                bestScore = score;
                found = hWnd;
            }
            return score < 100;
        }, IntPtr.Zero);

        if (found == IntPtr.Zero) return 0;
        if (IsIconic(found)) ShowWindow(found, 9);
        if (maximize) ShowWindow(found, 3);
        if (IsForeground(found)) return 1;
        if (ForceForeground(found)) return 1;
        if (ForceForegroundWithAltUnlock(found)) return 1;
        return IsForeground(found) ? 1 : 2;
    }

    public static string EscJson(string s) {
        if (string.IsNullOrEmpty(s)) return "";
        StringBuilder sb = new StringBuilder(s.Length + 8);
        for (int i = 0; i < s.Length; i++) {
            char c = s[i];
            if (c == '\\\\') sb.Append("\\\\\\\\");
            else if (c == '\\"') sb.Append("\\\\\\"");
            else if (c == '\\r' || c == '\\n' || c == '\\t') sb.Append(" ");
            else if (c < 0x20) sb.Append("\\\\u" + ((int)c).ToString("x4"));
            else if (char.IsHighSurrogate(c) && (i + 1 >= s.Length || !char.IsLowSurrogate(s[i + 1]))) sb.Append("\\\\uFFFD");
            else if (char.IsLowSurrogate(c) && (i == 0 || !char.IsHighSurrogate(s[i - 1]))) sb.Append("\\\\uFFFD");
            else sb.Append(c);
        }
        return sb.ToString();
    }

    public static string ListWindowsJson() {
        List<string> items = new List<string>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            StringBuilder sb = new StringBuilder(512);
            GetWindowText(hWnd, sb, 512);
            string title = sb.ToString().Trim();
            if (string.IsNullOrEmpty(title)) return true;
            RECT r;
            GetWindowRect(hWnd, out r);
            int w = Math.Max(0, r.Right - r.Left);
            int h = Math.Max(0, r.Bottom - r.Top);
            if (w < 40 && h < 40 && !IsIconic(hWnd)) return true;
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            string procName = "";
            try { procName = Process.GetProcessById((int)pid).ProcessName; } catch {}
            string item = "{"
                + "\\"hwnd\\":" + hWnd.ToInt64() + ","
                + "\\"title\\":\\"" + EscJson(title) + "\\","
                + "\\"process\\":\\"" + EscJson(procName) + "\\","
                + "\\"pid\\":" + pid + ","
                + "\\"x\\":" + r.Left + ","
                + "\\"y\\":" + r.Top + ","
                + "\\"width\\":" + w + ","
                + "\\"height\\":" + h + ","
                + "\\"minimized\\":" + (IsIconic(hWnd) ? "true" : "false") + ","
                + "\\"maximized\\":" + (IsZoomed(hWnd) ? "true" : "false")
                + "}";
            items.Add(item);
            return items.Count < 40;
        }, IntPtr.Zero);
        return "[" + string.Join(",", items.ToArray()) + "]";
    }

    private static string CleanRole(ControlType ct) {
        if (ct == null) return "Control";
        string p = ct.ProgrammaticName ?? "Control";
        int dot = p.IndexOf('.');
        return dot >= 0 ? p.Substring(dot + 1) : p;
    }

    private static bool HasInvoke(AutomationElement el) {
        try { return el.GetCurrentPattern(InvokePattern.Pattern) != null; } catch { return false; }
    }

    private static bool TryValue(AutomationElement el, out string val, out bool readOnly) {
        val = null; readOnly = true;
        try {
            ValuePattern vp = el.GetCurrentPattern(ValuePattern.Pattern) as ValuePattern;
            if (vp == null) return false;
            val = vp.Current.Value ?? "";
            readOnly = vp.Current.IsReadOnly;
            return true;
        } catch { return false; }
    }

    private static string PatternsJson(AutomationElement el, bool enabled) {
        string val = null; bool ro = true;
        bool hasVal = TryValue(el, out val, out ro);
        return "\\"enabled\\":" + (enabled ? "true" : "false")
            + ",\\"invoke\\":" + (HasInvoke(el) ? "true" : "false")
            + ",\\"setValue\\":" + (hasVal ? "true" : "false")
            + ",\\"readOnly\\":" + (hasVal && ro ? "true" : "false");
    }

    private static string ElementJson(AutomationElement el, bool enabled) {
        string name = (el.Current.Name ?? "").Trim();
        string role = CleanRole(el.Current.ControlType);
        Rect r = el.Current.BoundingRectangle;
        int rx = (int)Math.Round(r.Left);
        int ry = (int)Math.Round(r.Top);
        int rw = (int)Math.Round(r.Width);
        int rh = (int)Math.Round(r.Height);
        if (name.Length > 80) name = name.Substring(0, 80);
        return "{\\"role\\":\\"" + EscJson(role) + "\\",\\"name\\":\\"" + EscJson(name) + "\\","
            + "\\"cx\\":" + (rx + rw / 2) + ",\\"cy\\":" + (ry + rh / 2) + ","
            + "\\"x\\":" + rx + ",\\"y\\":" + ry + ",\\"width\\":" + rw + ",\\"height\\":" + rh + ","
            + PatternsJson(el, enabled) + ",\\"offscreen\\":" + (el.Current.IsOffscreen ? "true" : "false") + "}";
    }

    private static int NameScore(string nl, string q) {
        if (nl == q) return 100;
        if (nl.StartsWith(q)) return 85;
        if (nl.Contains(q)) return 70;
        if (q.Contains(nl) && nl.Length >= 3) return 55;
        return 0;
    }

    private static AutomationElement FindBestByNameEx(string query, bool includeDisabled, out int matchCount, out bool bestEnabled) {
        matchCount = 0; bestEnabled = false;
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (q.Length == 0) return null;
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero) return null;
        AutomationElement win = AutomationElement.FromHandle(fg);
        if (win == null) return null;
        CacheRequest cache = new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);
        cache.Add(AutomationElement.IsOffscreenProperty);
        cache.Add(AutomationElement.IsEnabledProperty);
        cache.TreeScope = TreeScope.Element | TreeScope.Descendants;
        Condition cond = new OrCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Slider),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Spinner)
        );
        int sw = ScreenWidth();
        int sh = ScreenHeight();
        AutomationElement best = null;
        int bestScore = 0;
        using (cache.Activate()) {
            AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
            if (els == null) return null;
            foreach (AutomationElement el in els) {
                try {
                    if (el.Cached.IsOffscreen) continue;
                    bool enabled = el.Cached.IsEnabled;
                    if (!includeDisabled && !enabled) continue;
                    string name = (el.Cached.Name ?? "").Trim();
                    if (name.Length == 0) continue;
                    Rect r = el.Cached.BoundingRectangle;
                    if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 6 || r.Height < 6) continue;
                    int cx = (int)Math.Round(r.Left) + (int)Math.Round(r.Width) / 2;
                    int cy = (int)Math.Round(r.Top) + (int)Math.Round(r.Height) / 2;
                    if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;
                    string nl = name.ToLowerInvariant();
                    int score = NameScore(nl, q);
                    if (score == 0) continue;
                    if (CleanRole(el.Cached.ControlType) != "Text") score += 5;
                    if (score > bestScore) { bestScore = score; best = el; bestEnabled = enabled; matchCount = 1; }
                    else if (score == bestScore && best != null) {
                        Rect br = best.Cached.BoundingRectangle;
                        int bcx = (int)Math.Round(br.Left) + (int)Math.Round(br.Width) / 2;
                        int bcy = (int)Math.Round(br.Top) + (int)Math.Round(br.Height) / 2;
                        int bw = (int)Math.Round(br.Width);
                        int bh = (int)Math.Round(br.Height);
                        int ew = (int)Math.Round(r.Width);
                        int eh = (int)Math.Round(r.Height);
                        if (Math.Abs(bcx - cx) > 8 || Math.Abs(bcy - cy) > 8 || Math.Abs(bw - ew) > 4 || Math.Abs(bh - eh) > 4) matchCount++;
                    }
                } catch { continue; }
            }
        }
        return best;
    }

    public static string Bounded(Func<string> fn, int timeoutMs) {
        string result = null;
        System.Threading.Thread th = new System.Threading.Thread(() => {
            try { result = fn(); } catch { }
        });
        th.IsBackground = true;
        th.Start();
        if (!th.Join(timeoutMs)) return null;
        return result;
    }

    public static string FastHitTestJson(int x, int y) {
        IntPtr hwnd = WindowFromPoint(new POINT { X = x, Y = y });
        if (hwnd == IntPtr.Zero) return "null";
        StringBuilder cls = new StringBuilder(256);
        StringBuilder txt = new StringBuilder(512);
        GetClassName(hwnd, cls, cls.Capacity);
        GetWindowText(hwnd, txt, txt.Capacity);
        RECT r;
        GetWindowRect(hwnd, out r);
        string name = txt.ToString().Trim();
        if (name.Length > 240) name = name.Substring(0, 240);
        return "{\\\"role\\\":\\\"" + EscJson(cls.ToString()) + "\\\",\\\"name\\\":\\\"" + EscJson(name) + "\\\",\\\"cx\\\":" + x + ",\\\"cy\\\":" + y + ",\\\"x\\\":" + r.Left + ",\\\"y\\\":" + r.Top + ",\\\"width\\\":" + (r.Right-r.Left) + ",\\\"height\\\":" + (r.Bottom-r.Top) + "}";
    }

    public static string InspectUiJson(int maxItems, bool useRegion, int r1x, int r1y, int r2x, int r2y) {
        try {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return "[]";
            AutomationElement win = AutomationElement.FromHandle(fg);
            if (win == null) return "[]";

            CacheRequest cache = new CacheRequest();
            cache.Add(AutomationElement.NameProperty);
            cache.Add(AutomationElement.ControlTypeProperty);
            cache.Add(AutomationElement.BoundingRectangleProperty);
            cache.Add(AutomationElement.IsOffscreenProperty);
            cache.Add(AutomationElement.IsEnabledProperty);
            cache.TreeScope = TreeScope.Element | TreeScope.Descendants;

            Condition cond = new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton)
            );

            int sw = ScreenWidth();
            int sh = ScreenHeight();
            List<string> items = new List<string>();
            HashSet<string> seen = new HashSet<string>();
            int seq = 0;

            using (cache.Activate()) {
                AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
                if (els == null) return "[]";
                foreach (AutomationElement el in els) {
                    if (items.Count >= maxItems) break;
                    try {
                        if (el.Cached.IsOffscreen) continue;
                        Rect r = el.Cached.BoundingRectangle;
                        if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 8 || r.Height < 8) continue;
                        int rx = (int)Math.Round(r.Left);
                        int ry = (int)Math.Round(r.Top);
                        int rw = (int)Math.Round(r.Width);
                        int rh = (int)Math.Round(r.Height);
                        int cx = rx + rw / 2;
                        int cy = ry + rh / 2;
                        if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;
                        if (useRegion && (cx < r1x || cx > r2x || cy < r1y || cy > r2y)) continue;
                        string name = (el.Cached.Name ?? "").Trim();
                        string role = CleanRole(el.Cached.ControlType);
                        if (string.IsNullOrEmpty(name) && role != "Edit") continue;
                        if (name.Length > 80) name = name.Substring(0, 80);
                        string dedup = role + "|" + name + "|" + (cx / 8) + "," + (cy / 8);
                        if (seen.Contains(dedup)) continue;
                        seen.Add(dedup);
                        seq++;
                        items.Add("{"
                            + "\\"id\\":" + seq + ","
                            + "\\"role\\":\\"" + EscJson(role) + "\\","
                            + "\\"name\\":\\"" + EscJson(name) + "\\","
                            + "\\"cx\\":" + cx + ","
                            + "\\"cy\\":" + cy + ","
                            + "\\"x\\":" + rx + ","
                            + "\\"y\\":" + ry + ","
                            + "\\"width\\":" + rw + ","
                            + "\\"height\\":" + rh + ","
                            + PatternsJson(el, el.Cached.IsEnabled)
                            + "}");
                    } catch { continue; }
                }
            }
            return "[" + string.Join(",", items.ToArray()) + "]";
        } catch {
            return "[]";
        }
    }

    public static string InspectUiBounded(int maxItems, int timeoutMs, bool useRegion, int r1x, int r1y, int r2x, int r2y) {
        return Bounded(() => InspectUiJson(maxItems, useRegion, r1x, r1y, r2x, r2y), timeoutMs) ?? "[]";
    }

    public static string FindTargetJson(string query) {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(q)) return "null";
        try {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return "null";
            AutomationElement win = AutomationElement.FromHandle(fg);
            if (win == null) return "null";

            CacheRequest cache = new CacheRequest();
            cache.Add(AutomationElement.NameProperty);
            cache.Add(AutomationElement.ControlTypeProperty);
            cache.Add(AutomationElement.BoundingRectangleProperty);
            cache.Add(AutomationElement.IsOffscreenProperty);
            cache.Add(AutomationElement.IsEnabledProperty);
            cache.TreeScope = TreeScope.Element | TreeScope.Descendants;

            Condition cond = new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text)
            );

            int sw = ScreenWidth();
            int sh = ScreenHeight();
            int bestScore = 0;
            string bestJson = "null";

            using (cache.Activate()) {
                AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
                if (els == null) return "null";
                foreach (AutomationElement el in els) {
                    try {
                        if (el.Cached.IsOffscreen || !el.Cached.IsEnabled) continue;
                        string name = (el.Cached.Name ?? "").Trim();
                        if (string.IsNullOrEmpty(name)) continue;
                        Rect r = el.Cached.BoundingRectangle;
                        if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 6 || r.Height < 6) continue;
                        int rx = (int)Math.Round(r.Left);
                        int ry = (int)Math.Round(r.Top);
                        int rw = (int)Math.Round(r.Width);
                        int rh = (int)Math.Round(r.Height);
                        int cx = rx + rw / 2;
                        int cy = ry + rh / 2;
                        if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;

                        string nl = name.ToLowerInvariant();
                        int score = 0;
                        if (nl == q) score = 100;
                        else if (nl.StartsWith(q)) score = 85;
                        else if (nl.Contains(q)) score = 70;
                        else if (q.Contains(nl) && nl.Length >= 3) score = 55;
                        if (score == 0) continue;

                        string role = CleanRole(el.Cached.ControlType);
                        if (role != "Text") score += 5;

                        if (score > bestScore) {
                            bestScore = score;
                            bestJson = "{"
                                + "\\"role\\":\\"" + EscJson(role) + "\\","
                                + "\\"name\\":\\"" + EscJson(name.Length > 80 ? name.Substring(0, 80) : name) + "\\","
                                + "\\"cx\\":" + cx + ","
                                + "\\"cy\\":" + cy + ","
                                + "\\"x\\":" + rx + ","
                                + "\\"y\\":" + ry + ","
                                + "\\"width\\":" + rw + ","
                                + "\\"height\\":" + rh + ","
                                + PatternsJson(el, el.Cached.IsEnabled)
                                + "}";
                        }
                    } catch { continue; }
                }
            }
            return bestJson;
        } catch {
            return "null";
        }
    }

    public static string FindTargetBounded(string query, int timeoutMs) {
        return Bounded(() => FindTargetJson(query), timeoutMs) ?? "null";
    }

    private static volatile bool directBusy = false;

    public static string ElementStateJson(string query, int expectedX, int expectedY) {
        try {
            int matches; bool enabled;
            AutomationElement el = FindBestByNameEx(query, true, out matches, out enabled);
            if (el == null) return "{\\"found\\":false,\\"matches\\":0}";
            string elJson = ElementJson(el, enabled);
            if (CenterMoved(el, expectedX, expectedY)) return "{\\"found\\":true,\\"stale\\":true,\\"matches\\":" + matches + ",\\"element\\":" + elJson + "}";
            return "{\\"found\\":true,\\"matches\\":" + matches + ",\\"element\\":" + elJson + "}";
        } catch {
            return "{\\"found\\":false,\\"matches\\":0}";
        }
    }

    public static string ElementStateBounded(string query, int expectedX, int expectedY, int timeoutMs) {
        return Bounded(() => ElementStateJson(query, expectedX, expectedY), timeoutMs) ?? "{\\"status\\":\\"timeout\\"}";
    }

    private static bool CenterMoved(AutomationElement el, int expectedX, int expectedY) {
        if (expectedX < 0 || expectedY < 0) return false;
        Rect r = el.Current.BoundingRectangle;
        int cx = (int)Math.Round(r.Left) + (int)Math.Round(r.Width) / 2;
        int cy = (int)Math.Round(r.Top) + (int)Math.Round(r.Height) / 2;
        return Math.Abs(cx - expectedX) > 8 || Math.Abs(cy - expectedY) > 8;
    }

    public static string InvokeTargetJson(string query, int expectedX, int expectedY) {
        try {
            int matches; bool enabled;
            AutomationElement el = FindBestByNameEx(query, true, out matches, out enabled);
            if (el == null) return "{\\"status\\":\\"notfound\\"}";
            string elJson = ElementJson(el, enabled);
            if (matches > 1) return "{\\"status\\":\\"ambiguous\\",\\"matches\\":" + matches + ",\\"element\\":" + elJson + "}";
            if (!enabled) return "{\\"status\\":\\"disabled\\",\\"element\\":" + elJson + "}";
            if (CenterMoved(el, expectedX, expectedY)) return "{\\"status\\":\\"stale\\",\\"element\\":" + elJson + "}";
            InvokePattern ip = null;
            try { ip = el.GetCurrentPattern(InvokePattern.Pattern) as InvokePattern; } catch { ip = null; }
            if (ip == null) return "{\\"status\\":\\"unsupported\\",\\"element\\":" + elJson + "}";
            string fgBefore = ActiveWindowTitle();
            ip.Invoke();
            Thread.Sleep(90);
            string fgAfter = ActiveWindowTitle();
            return "{\\"status\\":\\"invoked\\",\\"element\\":" + elJson
                + ",\\"fgBefore\\":\\"" + EscJson(fgBefore) + "\\",\\"fgAfter\\":\\"" + EscJson(fgAfter) + "\\"}";
        } catch (Exception ex) {
            return "{\\"status\\":\\"error\\",\\"error\\":\\"" + EscJson(ex.Message) + "\\"}";
        }
    }

    public static string InvokeTargetBounded(string query, int expectedX, int expectedY, int timeoutMs) {
        if (directBusy) return "{\\"status\\":\\"busy\\"}";
        directBusy = true;
        try {
            return Bounded(() => {
                try { return InvokeTargetJson(query, expectedX, expectedY); }
                finally { directBusy = false; }
            }, timeoutMs) ?? "{\\"status\\":\\"timeout\\"}";
        } catch {
            directBusy = false;
            return "{\\"status\\":\\"timeout\\"}";
        }
    }

    public static string SetValueTargetJson(string query, string text, int expectedX, int expectedY) {
        try {
            int matches; bool enabled;
            AutomationElement el = FindBestByNameEx(query, true, out matches, out enabled);
            if (el == null) return "{\\"status\\":\\"notfound\\"}";
            string elJson = ElementJson(el, enabled);
            if (matches > 1) return "{\\"status\\":\\"ambiguous\\",\\"matches\\":" + matches + ",\\"element\\":" + elJson + "}";
            if (!enabled) return "{\\"status\\":\\"disabled\\",\\"element\\":" + elJson + "}";
            if (CenterMoved(el, expectedX, expectedY)) return "{\\"status\\":\\"stale\\",\\"element\\":" + elJson + "}";
            ValuePattern vp = null;
            try { vp = el.GetCurrentPattern(ValuePattern.Pattern) as ValuePattern; } catch { vp = null; }
            if (vp == null) return "{\\"status\\":\\"unsupported\\",\\"element\\":" + elJson + "}";
            bool ro = false;
            try { ro = vp.Current.IsReadOnly; } catch { ro = true; }
            if (ro) return "{\\"status\\":\\"readonly\\",\\"element\\":" + elJson + "}";
            string fgBefore = ActiveWindowTitle();
            vp.SetValue(text ?? "");
            Thread.Sleep(40);
            string readBack = null;
            try {
                int m2; bool en2;
                AutomationElement post = FindBestByNameEx(query, true, out m2, out en2);
                if (post != null) {
                    ValuePattern vp2 = post.GetCurrentPattern(ValuePattern.Pattern) as ValuePattern;
                    if (vp2 != null) readBack = vp2.Current.Value ?? "";
                }
            } catch { }
            string fgAfter = ActiveWindowTitle();
            bool verified = readBack != null && readBack == (text ?? "");
            string rbJson = readBack == null ? "null" : "\\"" + EscJson(readBack.Length > 200 ? readBack.Substring(0, 200) : readBack) + "\\"";
            return "{\\"status\\":\\"set\\",\\"element\\":" + elJson + ",\\"readBack\\":" + rbJson
                + ",\\"verified\\":" + (verified ? "true" : "false")
                + ",\\"fgBefore\\":\\"" + EscJson(fgBefore) + "\\",\\"fgAfter\\":\\"" + EscJson(fgAfter) + "\\"}";
        } catch (Exception ex) {
            return "{\\"status\\":\\"error\\",\\"error\\":\\"" + EscJson(ex.Message) + "\\"}";
        }
    }

    public static string SetValueTargetBounded(string query, string text, int expectedX, int expectedY, int timeoutMs) {
        if (directBusy) return "{\\"status\\":\\"busy\\"}";
        directBusy = true;
        try {
            return Bounded(() => {
                try { return SetValueTargetJson(query, text, expectedX, expectedY); }
                finally { directBusy = false; }
            }, timeoutMs) ?? "{\\"status\\":\\"timeout\\"}";
        } catch {
            directBusy = false;
            return "{\\"status\\":\\"timeout\\"}";
        }
    }

    public static string FocusTargetJson(string query) {
        try {
            AutomationElement el = FindBestByName(query);
            if (el == null) return "null";
            string name = (el.Current.Name ?? "").Trim();
            string role = CleanRole(el.Current.ControlType);
            Rect r = el.Current.BoundingRectangle;
            bool focused = false;
            try { el.SetFocus(); focused = true; } catch { focused = false; }
            Thread.Sleep(25);
            int rx = (int)Math.Round(r.Left);
            int ry = (int)Math.Round(r.Top);
            int rw = (int)Math.Round(r.Width);
            int rh = (int)Math.Round(r.Height);
            return "{"
                + "\\"role\\":\\"" + EscJson(role) + "\\","
                + "\\"name\\":\\"" + EscJson(name.Length > 80 ? name.Substring(0, 80) : name) + "\\","
                + "\\"cx\\":" + (rx + rw / 2) + ","
                + "\\"cy\\":" + (ry + rh / 2) + ","
                + "\\"x\\":" + rx + ","
                + "\\"y\\":" + ry + ","
                + "\\"width\\":" + rw + ","
                + "\\"height\\":" + rh + ","
                + "\\"focused\\":" + (focused ? "true" : "false")
                + "}";
        } catch {
            return "null";
        }
    }

    public static string FocusTargetBounded(string query, int timeoutMs) {
        return Bounded(() => FocusTargetJson(query), timeoutMs) ?? "null";
    }

    public static string EnsureNoDialogJson() {
        try {
            IntPtr fg = GetForegroundWindow();
            StringBuilder cls = new StringBuilder(256);
            GetClassName(fg, cls, 256);
            bool dialog = cls.ToString() == "#32770";
            return "{\\"dialog\\":" + (dialog ? "true" : "false") + ",\\"window\\":\\"" + EscJson(ActiveWindowTitle()) + "\\"}";
        } catch {
            return "{\\"dialog\\":false,\\"window\\":\\"\\"}";
        }
    }

    private static AutomationElement FindBestByName(string query) {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (q.Length == 0) return null;
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero) return null;
        AutomationElement win = AutomationElement.FromHandle(fg);
        if (win == null) return null;

        CacheRequest cache = new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);
        cache.Add(AutomationElement.IsOffscreenProperty);
        cache.Add(AutomationElement.IsEnabledProperty);
        cache.TreeScope = TreeScope.Element | TreeScope.Descendants;

        Condition cond = new OrCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text)
        );

        int sw = ScreenWidth();
        int sh = ScreenHeight();
        AutomationElement best = null;
        int bestScore = 0;

        using (cache.Activate()) {
            AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
            if (els == null) return null;
            foreach (AutomationElement el in els) {
                try {
                    if (el.Cached.IsOffscreen || !el.Cached.IsEnabled) continue;
                    string name = (el.Cached.Name ?? "").Trim();
                    if (name.Length == 0) continue;
                    Rect r = el.Cached.BoundingRectangle;
                    if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 6 || r.Height < 6) continue;
                    int cx = (int)Math.Round(r.Left) + (int)Math.Round(r.Width) / 2;
                    int cy = (int)Math.Round(r.Top) + (int)Math.Round(r.Height) / 2;
                    if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;
                    string nl = name.ToLowerInvariant();
                    int score = 0;
                    if (nl == q) score = 100;
                    else if (nl.StartsWith(q)) score = 85;
                    else if (nl.Contains(q)) score = 70;
                    else if (q.Contains(nl) && nl.Length >= 3) score = 55;
                    if (score == 0) continue;
                    if (CleanRole(el.Cached.ControlType) != "Text") score += 5;
                    if (score > bestScore) { bestScore = score; best = el; }
                } catch { continue; }
            }
        }
        return best;
    }
}
'@

Add-Type -TypeDefinition $csharp -Language CSharp -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase

function Resolve-VkCode([string]$k) {
    $u = $k.Trim().ToLowerInvariant()
    switch ($u) {
        "return" { return 0x0D }
        "enter" { return 0x0D }
        "kp_enter" { return 0x0D }
        "escape" { return 0x1B }
        "esc" { return 0x1B }
        "tab" { return 0x09 }
        "backspace" { return 0x08 }
        "back_space" { return 0x08 }
        "delete" { return 0x2E }
        "del" { return 0x2E }
        "insert" { return 0x2D }
        "space" { return 0x20 }
        " " { return 0x20 }
        "up" { return 0x26 }
        "arrowup" { return 0x26 }
        "down" { return 0x28 }
        "arrowdown" { return 0x28 }
        "left" { return 0x25 }
        "arrowleft" { return 0x25 }
        "right" { return 0x27 }
        "arrowright" { return 0x27 }
        "home" { return 0x24 }
        "end" { return 0x23 }
        "pageup" { return 0x21 }
        "page_up" { return 0x21 }
        "prior" { return 0x21 }
        "pagedown" { return 0x22 }
        "page_down" { return 0x22 }
        "next" { return 0x22 }
        "win" { return 0x5B }
        "super" { return 0x5B }
        "super_l" { return 0x5B }
        "meta" { return 0x5B }
        "f1" { return 0x70 }
        "f2" { return 0x71 }
        "f3" { return 0x72 }
        "f4" { return 0x73 }
        "f5" { return 0x74 }
        "f6" { return 0x75 }
        "f7" { return 0x76 }
        "f8" { return 0x77 }
        "f9" { return 0x78 }
        "f10" { return 0x79 }
        "f11" { return 0x7A }
        "f12" { return 0x7B }
        "plus" { return 0xBB }
        "equal" { return 0xBB }
        "=" { return 0xBB }
        "minus" { return 0xBD }
        "-" { return 0xBD }
        default {
            if ($u.Length -eq 1) {
                $ch = [int][char]$u.ToUpperInvariant()
                if (($ch -ge 0x30 -and $ch -le 0x39) -or ($ch -ge 0x41 -and $ch -le 0x5A)) {
                    return [byte]$ch
                }
            }
            return 0
        }
    }
}

Write-Output '{"ready":true}'

:ntloop while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $id = 0
    try {
        $req = $line | ConvertFrom-Json
        $id = $req.id
        $cmd = [string]$req.cmd

        switch ($cmd) {
            "exit" {
                break ntloop
            }
            "cursor" {
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $res = @{
                    id = $id
                    ok = $true
                    x = $pt.X
                    y = $pt.Y
                    screenW = [NtDesktopWin32]::ScreenWidth()
                    screenH = [NtDesktopWin32]::ScreenHeight()
                    activeTitle = [NtDesktopWin32]::ActiveWindowTitle()
                    activeProc = [NtDesktopWin32]::ActiveWindowProcess()
                }
                Write-Output ($res | ConvertTo-Json -Compress)
            }
            "move" {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { -1 }
                [NtDesktopWin32]::SmoothMove([int]$req.x, [int]$req.y, $dur, [bool]$req.straight)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $hit = [NtDesktopWin32]::FastHitTestJson($pt.X, $pt.Y)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                Write-Output ("{""id"":$id,""ok"":true,""x"":$($pt.X),""y"":$($pt.Y),""activeTitle"":""$at"",""hit"":$hit}")
            }
            "click" {
                $btn = if ($req.button) { [string]$req.button } else { "left" }
                $cnt = if ($null -ne $req.count) { [int]$req.count } elseif ([bool]$req.double) { 2 } else { 1 }
                $mv = if ($null -ne $req.moveMs) { [int]$req.moveMs } else { -1 }
                [NtDesktopWin32]::Click($btn, [int]$req.x, [int]$req.y, $cnt, $mv)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $hx = if ([int]$req.x -ge 0) { [int]$req.x } else { $pt.X }
                $hy = if ([int]$req.y -ge 0) { [int]$req.y } else { $pt.Y }
                $hit = [NtDesktopWin32]::FastHitTestJson($hx, $hy)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                Write-Output ("{""id"":$id,""ok"":true,""x"":$($pt.X),""y"":$($pt.Y),""tx"":$hx,""ty"":$hy,""activeTitle"":""$at"",""hit"":$hit}")
            }
            "mouseButton" {
                $btn = if ($req.button) { [string]$req.button } else { "left" }
                $mv = if ($null -ne $req.moveMs) { [int]$req.moveMs } else { -1 }
                $rx2 = if ($null -ne $req.restoreX) { [int]$req.restoreX } else { -1 }
                $ry2 = if ($null -ne $req.restoreY) { [int]$req.restoreY } else { -1 }
                [NtDesktopWin32]::MouseButton($btn, [bool]$req.down, [int]$req.x, [int]$req.y, $mv, $rx2, $ry2)
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "dragPath" {
                $rx3 = if ($null -ne $req.restoreX) { [int]$req.restoreX } else { -1 }
                $ry3 = if ($null -ne $req.restoreY) { [int]$req.restoreY } else { -1 }
                $dur3 = if ($null -ne $req.durMs) { [int]$req.durMs } else { 400 }
                [NtDesktopWin32]::DragPath([int]$req.x1, [int]$req.y1, [int]$req.x2, [int]$req.y2, $dur3, $rx3, $ry3)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $hit = [NtDesktopWin32]::FastHitTestJson([int]$req.x2, [int]$req.y2)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                Write-Output ("{""id"":$id,""ok"":true,""x"":$($pt.X),""y"":$($pt.Y),""activeTitle"":""$at"",""hit"":$hit}")
            }
            "dragPathPoints" {
                $rx4 = if ($null -ne $req.restoreX) { [int]$req.restoreX } else { -1 }
                $ry4 = if ($null -ne $req.restoreY) { [int]$req.restoreY } else { -1 }
                $dur4 = if ($null -ne $req.durMs) { [int]$req.durMs } else { 400 }
                [NtDesktopWin32]::DragPathPoints([int[]]$req.xs, [int[]]$req.ys, $dur4, $rx4, $ry4)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $lastX = [int]$req.xs[$req.xs.Length - 1]
                $lastY = [int]$req.ys[$req.ys.Length - 1]
                $hit = [NtDesktopWin32]::FastHitTestJson($lastX, $lastY)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                Write-Output ("{""id"":$id,""ok"":true,""x"":$($pt.X),""y"":$($pt.Y),""activeTitle"":""$at"",""hit"":$hit}")
            }
            "restoreCursor" {
                [void][NtDesktopWin32]::SetCursorPos([int]$req.x, [int]$req.y)
                Write-Output (@{ id = $id; ok = $true } | ConvertTo-Json -Compress)
            }
            "scroll" {
                $dir = if ($req.direction) { [string]$req.direction } else { "down" }
                $amt = if ($null -ne $req.amount) { [int]$req.amount } else { 3 }
                $sx = if ($null -ne $req.x) { [int]$req.x } else { -1 }
                $sy = if ($null -ne $req.y) { [int]$req.y } else { -1 }
                $mv2 = if ($null -ne $req.moveMs) { [int]$req.moveMs } else { -1 }
                [NtDesktopWin32]::Scroll($dir, $amt, $sx, $sy, $mv2)
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "type" {
                if ([bool]$req.clear) {
                    [NtDesktopWin32]::PressVk([byte[]]@(0x11), [byte]0x41, 20)
                    [System.Threading.Thread]::Sleep(15)
                    [NtDesktopWin32]::PressVk([byte[]]@(), [byte]0x08, 20)
                    [System.Threading.Thread]::Sleep(15)
                }
                $dl = if ($null -ne $req.delayMs) { [int]$req.delayMs } else { 0 }
                [NtDesktopWin32]::TypeUnicode([string]$req.text, $dl)
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "key" {
                $combo = ([string]$req.key).Trim()
                $parts = $combo -split '\\+'
                $mods = New-Object System.Collections.Generic.List[byte]
                $mainKey = [byte]0
                foreach ($p in $parts) {
                    $pl = $p.Trim().ToLowerInvariant()
                    if ($pl -eq "ctrl" -or $pl -eq "control") { $mods.Add(0x11) }
                    elseif ($pl -eq "alt" -or $pl -eq "menu") { $mods.Add(0x12) }
                    elseif ($pl -eq "shift") { $mods.Add(0x10) }
                    elseif ($pl -eq "win" -or $pl -eq "super" -or $pl -eq "meta" -or $pl -eq "cmd") { $mods.Add(0x5B) }
                    else { $mainKey = Resolve-VkCode $pl }
                }
                $hm = if ($null -ne $req.holdMs) { [int]$req.holdMs } else { 30 }
                if ($mainKey -eq 0 -and $mods.Count -eq 0 -and $combo.Length -eq 1) {
                    [NtDesktopWin32]::TypeUnicode($combo, 10)
                } else {
                    [NtDesktopWin32]::PressVk($mods.ToArray(), $mainKey, $hm)
                }
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "windows" {
                $jsonArr = [NtDesktopWin32]::ListWindowsJson()
                Write-Output ("{""id"":$id,""ok"":true,""windows"":$jsonArr}")
            }
            "focusWindow" {
                $r = [NtDesktopWin32]::FocusWindowByQuery([string]$req.query, [bool]$req.maximize)
                $at = [NtDesktopWin32]::ActiveWindowTitle()
                $ap = [NtDesktopWin32]::ActiveWindowProcess()
                Write-Output (@{ id = $id; ok = $true; found = ($r -ne 0); focused = ($r -eq 1); activeTitle = $at; activeProc = $ap } | ConvertTo-Json -Compress)
            }
            "foreground" {
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle(); activeProc = [NtDesktopWin32]::ActiveWindowProcess() } | ConvertTo-Json -Compress)
            }
            "hitTest" {
                $hit = [NtDesktopWin32]::FastHitTestJson([int]$req.x, [int]$req.y)
                Write-Output ("{""id"":$id,""ok"":true,""hit"":$hit}")
            }
            "inspectUi" {
                $max = if ($null -ne $req.maxItems) { [int]$req.maxItems } else { 40 }
                $useR = $null -ne $req.regionX1
                $r1x = if ($useR) { [int]$req.regionX1 } else { 0 }
                $r1y = if ($useR) { [int]$req.regionY1 } else { 0 }
                $r2x = if ($useR) { [int]$req.regionX2 } else { 0 }
                $r2y = if ($useR) { [int]$req.regionY2 } else { 0 }
                $arr = [NtDesktopWin32]::InspectUiBounded($max, 6000, $useR, $r1x, $r1y, $r2x, $r2y)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                $ap = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowProcess())
                Write-Output ("{""id"":$id,""ok"":true,""activeTitle"":""$at"",""activeProc"":""$ap"",""elements"":$arr}")
            }
            "findTarget" {
                $found = [NtDesktopWin32]::FindTargetBounded([string]$req.query, 3000)
                Write-Output ("{""id"":$id,""ok"":true,""element"":$found}")
            }
            "focusTarget" {
                $found = [NtDesktopWin32]::FocusTargetBounded([string]$req.query, 3000)
                Write-Output ("{""id"":$id,""ok"":true,""element"":$found}")
            }
            "elementState" {
                $ex = if ($null -ne $req.expectedX) { [int]$req.expectedX } else { -1 }
                $ey = if ($null -ne $req.expectedY) { [int]$req.expectedY } else { -1 }
                $st = [NtDesktopWin32]::ElementStateBounded([string]$req.query, $ex, $ey, 3000)
                Write-Output ("{""id"":$id,""ok"":true,""state"":$st}")
            }
            "invokeTarget" {
                $ex = if ($null -ne $req.expectedX) { [int]$req.expectedX } else { -1 }
                $ey = if ($null -ne $req.expectedY) { [int]$req.expectedY } else { -1 }
                $rr = [NtDesktopWin32]::InvokeTargetBounded([string]$req.query, $ex, $ey, 6000)
                Write-Output ("{""id"":$id,""ok"":true,""result"":$rr}")
            }
            "setValueTarget" {
                $ex = if ($null -ne $req.expectedX) { [int]$req.expectedX } else { -1 }
                $ey = if ($null -ne $req.expectedY) { [int]$req.expectedY } else { -1 }
                $rr = [NtDesktopWin32]::SetValueTargetBounded([string]$req.query, [string]$req.text, $ex, $ey, 6000)
                Write-Output ("{""id"":$id,""ok"":true,""result"":$rr}")
            }
            "ensureNoDialog" {
                $r = [NtDesktopWin32]::EnsureNoDialogJson()
                Write-Output ("{""id"":$id,""ok"":true,""result"":$r}")
            }
            default {
                Write-Output (@{ id = $id; ok = $false; error = "Unknown cmd: $cmd" } | ConvertTo-Json -Compress)
            }
        }
    } catch {
        Write-Output (@{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
    }
}
`
