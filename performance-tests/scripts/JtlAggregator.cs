// Obrada jednog .jtl fajla za summarize.ps1.
// U C#-u je zato što PowerShell petlja nad milionima redova traje desetine minuta.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

public class Acc
{
    public List<double> Values = new List<double>();
    public int Errors;
    // Od grešaka: istek vremena (uzorak, odnosno tok ili ekran sa bar jednim takvim uzorkom)
    public int Timeouts;
    public double Bytes;
    public double Connect;
    public long Http;
}

public class JtlResult
{
    public Acc Total = new Acc();
    public List<string> ScreenOrder = new List<string>();
    public Dictionary<string, Acc> Screens = new Dictionary<string, Acc>();
    public List<string> LabelOrder = new List<string>();
    public Dictionary<string, Acc> Labels = new Dictionary<string, Acc>();
    public HashSet<string> ParentLabels = new HashSet<string>();
    public int ExpectedHttp, Kept, Warmup, Cut, Incomplete, NoFlowId;
    public double WindowSec;
}

class Sample
{
    public long Ts, Elapsed, Bytes, Connect;
    public string Label;
    public bool Ok, Http, Timeout;
}

class Flow
{
    public List<Sample> Samples = new List<Sample>();
    public long Start = long.MaxValue;
    public int Http;
}

class Span
{
    public long Start = long.MaxValue, End;
    public bool Failed, TimedOut;
    public double Bytes, Connect;
    public long Http;
}

public static class JtlAggregator
{
    // expectedHttp < 0: uzima se najčešći broj HTTP zahteva po toku u fajlu
    public static JtlResult Aggregate(string path, int expectedHttp, double warmupSeconds, bool byScreen)
    {
        var flows = new Dictionary<string, Flow>();
        var res = new JtlResult();
        long t0 = long.MaxValue, tEnd = 0;

        using (var reader = new StreamReader(path, Encoding.UTF8))
        {
            var h = ReadRecord(reader);
            int iTs = h.IndexOf("timeStamp"), iEl = h.IndexOf("elapsed"), iLabel = h.IndexOf("label"),
                iOk = h.IndexOf("success"), iBytes = h.IndexOf("bytes"), iUrl = h.IndexOf("URL"),
                iConn = h.IndexOf("Connect"), iFlow = h.IndexOf("flow_id"), iCode = h.IndexOf("responseCode");
            List<string> f;
            while ((f = ReadRecord(reader)) != null)
            {
                if (f.Count < h.Count) continue;
                var s = new Sample
                {
                    Ts = long.Parse(f[iTs]), Elapsed = long.Parse(f[iEl]), Label = f[iLabel], Ok = f[iOk] == "true",
                    Bytes = long.Parse(f[iBytes]), Connect = long.Parse(f[iConn])
                };
                s.Timeout = !s.Ok && IsTimeout(f[iCode]);
                // Roditeljski uzorak paralelnog bloka ima URL "null"; setup-* koraci nisu HTTP
                s.Http = f[iUrl] != "null" && f[iUrl] != "" && !s.Label.StartsWith("setup-");
                t0 = Math.Min(t0, s.Ts);
                tEnd = Math.Max(tEnd, s.Ts + s.Elapsed);

                string id = f[iFlow];
                if (id == "") { res.NoFlowId++; continue; }
                Flow flow;
                if (!flows.TryGetValue(id, out flow)) { flow = new Flow(); flows[id] = flow; }
                flow.Samples.Add(s);
                flow.Start = Math.Min(flow.Start, s.Ts);
                if (s.Http) flow.Http++;
            }
        }
        if (flows.Count == 0) return res;

        // Očekivani broj HTTP zahteva po toku
        int need = expectedHttp;
        if (need < 0)
        {
            var freq = new Dictionary<int, int>();
            foreach (var fl in flows.Values) { int c; freq.TryGetValue(fl.Http, out c); freq[fl.Http] = c + 1; }
            int best = -1;
            foreach (var kv in freq) if (best < 0 || kv.Value > freq[best]) best = kv.Key;
            need = best;
        }
        res.ExpectedHttp = need;

        // Poslednja iteracija svake niti (flow_id = <nit>-<iteracija>)
        var lastIter = new Dictionary<string, int>();
        foreach (var id in flows.Keys)
        {
            var p = id.Split('-');
            int it = int.Parse(p[1]), cur;
            if (!lastIter.TryGetValue(p[0], out cur) || it > cur) lastIter[p[0]] = it;
        }

        long windowStart = t0 + (long)(warmupSeconds * 1000);
        res.WindowSec = Math.Max(0.001, (tEnd - windowStart) / 1000.0);

        foreach (var entry in flows)
        {
            var flow = entry.Value;
            // Tok koji je počeo u zagrevanju se odbacuje
            if (flow.Start < windowStart) { res.Warmup++; continue; }
            bool failed = false, timedOut = false;
            if (flow.Http < need)
            {
                // Poslednji tok niti je prekinut krajem testa; svaki drugi nepotpun tok je greška
                var p = entry.Key.Split('-');
                if (int.Parse(p[1]) == lastIter[p[0]]) { res.Cut++; continue; }
                res.Incomplete++;
                failed = true;
            }
            if (flow.Http > need) failed = true;
            res.Kept++;

            var spans = new Dictionary<string, Span>();
            var spanOrder = new List<string>();
            foreach (var s in flow.Samples)
            {
                string screen = byScreen ? s.Label.Split('/')[0] : "";
                if (!s.Ok) failed = true;
                if (s.Timeout) timedOut = true;
                if (s.Label.StartsWith("setup-")) continue;

                var acc = Get(res.Labels, res.LabelOrder, s.Label);
                acc.Values.Add(s.Elapsed);
                if (!s.Ok) acc.Errors++;
                if (s.Timeout) acc.Timeouts++;
                if (!s.Http) { res.ParentLabels.Add(s.Label); continue; }
                acc.Bytes += s.Bytes; acc.Connect += s.Connect; acc.Http++;
                res.Total.Bytes += s.Bytes; res.Total.Connect += s.Connect; res.Total.Http++;

                Span span;
                if (!spans.TryGetValue(screen, out span)) { span = new Span(); spans[screen] = span; spanOrder.Add(screen); }
                span.Start = Math.Min(span.Start, s.Ts);
                span.End = Math.Max(span.End, s.Ts + s.Elapsed);
                span.Bytes += s.Bytes; span.Connect += s.Connect; span.Http++;
            }
            // Ekran je neuspešan ako je neuspešan bilo koji njegov uzorak (i roditeljski)
            foreach (var s in flow.Samples)
                if (!s.Ok && byScreen) { Span sp; if (spans.TryGetValue(s.Label.Split('/')[0], out sp)) { sp.Failed = true; if (s.Timeout) sp.TimedOut = true; } }

            // Trajanje toka: kraj poslednjeg - početak prvog HTTP uzorka; u IP3 zbir trajanja ekrana
            double flowMs = 0;
            foreach (var screen in spanOrder)
            {
                var span = spans[screen];
                flowMs += span.End - span.Start;
                if (!byScreen) continue;
                var acc = Get(res.Screens, res.ScreenOrder, screen);
                acc.Values.Add(span.End - span.Start);
                if (span.Failed) acc.Errors++;
                if (span.TimedOut) acc.Timeouts++;
                acc.Bytes += span.Bytes; acc.Connect += span.Connect; acc.Http += span.Http;
            }
            res.Total.Values.Add(flowMs);
            if (failed) res.Total.Errors++;
            if (timedOut) res.Total.Timeouts++;
        }
        return res;
    }

    // Isti obrazac kao $TimeoutPattern u common.ps1
    static bool IsTimeout(string code)
    {
        return code.Contains("SocketTimeoutException") || code.Contains("ConnectTimeoutException");
    }

    static Acc Get(Dictionary<string, Acc> map, List<string> order, string key)
    {
        Acc acc;
        if (!map.TryGetValue(key, out acc)) { acc = new Acc(); map[key] = acc; order.Add(key); }
        return acc;
    }

    // Jedan CSV zapis; polje pod navodnicima može da sadrži zarez, "" i novi red
    static List<string> ReadRecord(TextReader reader)
    {
        string line = reader.ReadLine();
        if (line == null) return null;
        var fields = new List<string>();
        var sb = new StringBuilder();
        bool quoted = false;
        while (true)
        {
            for (int i = 0; i < line.Length; i++)
            {
                char c = line[i];
                if (quoted)
                {
                    if (c == '"' && i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; }
                    else if (c == '"') quoted = false;
                    else sb.Append(c);
                }
                else if (c == '"') quoted = true;
                else if (c == ',') { fields.Add(sb.ToString()); sb.Clear(); }
                else sb.Append(c);
            }
            if (!quoted) break;
            line = reader.ReadLine();
            if (line == null) break;
            sb.Append('\n');
        }
        fields.Add(sb.ToString());
        return fields;
    }
}
