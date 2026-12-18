// HTTP klijent za IP2–IP4 (REST i GraphQL), ponaša se kao pregledač.
// Svaki VU ima 6 traka; traka je nit sa sopstvenom keep-alive konekcijom (Apache HttpClient 4.5,
// ista biblioteka kao JMeter HTTP sampler). Zahtevi talasa idu u zajednički red, slobodna traka
// uzima sledeći; talasi idu redom. Trake i konekcije traju kroz sve talase i iteracije.
// Učitava ga setUp test plana (build-plans.mjs) i čuva u props pod "tb.http".
import org.apache.http.HttpHost
import org.apache.http.HttpResponseInterceptor
import org.apache.http.client.config.RequestConfig
import org.apache.http.client.methods.HttpGet
import org.apache.http.client.methods.HttpPost
import org.apache.http.client.protocol.HttpClientContext
import org.apache.http.config.RegistryBuilder
import org.apache.http.conn.socket.PlainConnectionSocketFactory
import org.apache.http.entity.StringEntity
import org.apache.http.impl.client.CloseableHttpClient
import org.apache.http.impl.client.HttpClients
import org.apache.http.impl.conn.PoolingHttpClientConnectionManager
import org.apache.http.protocol.HttpContext
import org.apache.http.protocol.HttpCoreContext
import org.apache.http.util.EntityUtils
import org.apache.jmeter.samplers.SampleResult

import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory
import java.util.concurrent.atomic.AtomicInteger

class BrowserHttp {
    static final int LANES = 6
    final String base
    final int connectTimeout
    final int responseTimeout
    // Broj otvorenih konekcija po VU (upisuje se u log na kraju testa)
    final ConcurrentHashMap<String, AtomicInteger> connects = new ConcurrentHashMap<>()
    final long offsetNanos = System.currentTimeMillis() * 1000000L - System.nanoTime()

    BrowserHttp(String base, int connectTimeout, int responseTimeout) {
        this.base = base
        this.connectTimeout = connectTimeout
        this.responseTimeout = responseTimeout
    }

    long now() { (System.nanoTime() + offsetNanos).intdiv(1000000L) }

    CloseableHttpClient newClient(String vuName) {
        def counter = connects.computeIfAbsent(vuName, { new AtomicInteger() } as java.util.function.Function)
        def registry = RegistryBuilder.create().register('http', new TimedSocketFactory(this, counter)).build()
        def cm = new PoolingHttpClientConnectionManager(registry)
        cm.maxTotal = 1
        cm.defaultMaxPerRoute = 1
        return HttpClients.custom()
            .setConnectionManager(cm)
            .setDefaultRequestConfig(RequestConfig.custom().setConnectTimeout(connectTimeout).setSocketTimeout(responseTimeout).build())
            // Kao JMeter: bajtovi se čitaju iz brojača konekcije posle odgovora
            .addInterceptorLast({ resp, ctx ->
                ctx.setAttribute('tb.metrics', ctx.getAttribute(HttpCoreContext.HTTP_CONNECTION).metrics)
            } as HttpResponseInterceptor)
            .disableAutomaticRetries().disableRedirectHandling().disableCookieManagement().disableContentCompression()
            .build()
    }

    VuLanes lanes(vars, String threadName) {
        def v = vars.getObject('tb.lanes')
        if (v == null) { v = new VuLanes(this, threadName); vars.putObject('tb.lanes', v) }
        return v
    }

    // req = [labela, metod, putanja, telo]. Vremena kao JMeter HTTP sampler:
    // elapsed od slanja (uključujući otvaranje konekcije) do kraja čitanja odgovora, latency do zaglavlja odgovora.
    SampleResult execute(VuLanes vu, List req, String token) {
        String label = req[0], method = req[1], path = req[2], body = req[3]
        def r = method == 'POST' ? new HttpPost(base + path) : new HttpGet(base + path)
        r.setHeader('Authorization', 'Bearer ' + token)
        if (body != null) {
            r.setHeader('Content-Type', 'application/json')
            r.entity = new StringEntity(body, 'UTF-8')
        }
        def ctx = HttpClientContext.create()
        long start = now(), latency = 0, end
        String code, msg
        boolean ok
        byte[] data = new byte[0]
        long received = 0, sent = 0
        try {
            def resp = vu.client.get().execute(r, ctx)
            try {
                latency = now() - start
                if (resp.entity != null) data = EntityUtils.toByteArray(resp.entity)
                end = now()
                code = String.valueOf(resp.statusLine.statusCode)
                msg = resp.statusLine.reasonPhrase ?: ''
                ok = resp.statusLine.statusCode >= 200 && resp.statusLine.statusCode < 400
            } finally {
                resp.close()
            }
            def m = ctx.getAttribute('tb.metrics')
            if (m != null) { received = m.receivedBytesCount; sent = m.sentBytesCount; m.reset() }
        } catch (Exception e) {
            // Isti zapis kao JMeter, npr. java.net.SocketTimeoutException / Read timed out
            end = now()
            code = 'Non HTTP response code: ' + e.class.name
            msg = 'Non HTTP response message: ' + e.message
            ok = false
        }
        def res = new SampleResult(start, end - start)
        res.sampleLabel = label
        res.threadName = vu.name
        res.responseCode = code
        res.responseMessage = msg
        res.successful = ok
        res.latency = latency
        def connectEnd = ctx.getAttribute('tb.connectEnd')
        res.connectTime = connectEnd != null ? (long) connectEnd - start : 0L
        res.setBodySize((long) data.length)
        res.headersSize = (int) Math.max(0L, received - data.length)
        res.bytes = received
        res.sentBytes = sent
        res.URL = new URL(base + path)
        res.dataType = SampleResult.TEXT
        res.responseData = data
        return res
    }

    List<SampleResult> runAll(vars, String threadName, List reqs, boolean gql) {
        def vu = lanes(vars, threadName)
        String token = vars.get('token')
        def futures = reqs.collect { req -> vu.pool.submit({ execute(vu, req, token) } as Callable) }
        def results = futures.collect { it.get() }
        if (gql) results.findAll { it.successful }.each { checkGraphql(it) }
        return results
    }

    // Kao ranije asercije: nema polja "errors", postoji "data"
    static void checkGraphql(SampleResult r) {
        def j = new groovy.json.JsonSlurper().parse(r.responseData)
        if (j.errors != null || j.data == null) {
            r.successful = false
            r.responseMessage = 'GraphQL errors'
        }
    }

    static void keepBodies(vars, List<SampleResult> results) {
        def queue = vars.getObject('bodies')
        results.each { queue.add([it.sampleLabel, it.responseDataAsString]) }
    }

    // Talas sa više zahteva: uzorak sampler-a postaje roditelj (trajanje talasa), zahtevi su njegova deca
    void wave(SampleResult parent, vars, String threadName, List reqs, boolean keep) {
        long t0 = now()
        def results = runAll(vars, threadName, reqs, false)
        long t1 = now()
        parent.setStartTime(t0)
        parent.setEndTime(t1)
        parent.successful = results.every { it.successful }
        parent.bytes = (long) results.sum(0L) { it.bytesAsLong }
        parent.sentBytes = (long) results.sum(0L) { it.sentBytes }
        def failed = results.find { !it.successful }
        if (failed != null) { parent.responseCode = failed.responseCode; parent.responseMessage = failed.responseMessage }
        // addRawSubResult preimenuje dete u "<roditelj>-<i>", pa se labela vraća
        results.each { String l = it.sampleLabel; parent.addRawSubResult(it); it.sampleLabel = l }
        if (keep) keepBodies(vars, results)
    }

    // Talas sa jednim zahtevom: uzorak sampler-a postaje taj HTTP zahtev
    void single(SampleResult main, vars, String threadName, List req, boolean keep, boolean gql) {
        def r = runAll(vars, threadName, [req], gql)[0]
        main.setStartTime(r.startTime)
        main.setEndTime(r.endTime)
        main.latency = r.latency
        main.connectTime = r.connectTime
        main.setBodySize(r.bodySizeAsLong)
        main.headersSize = r.headersSize
        main.bytes = r.bytesAsLong
        main.sentBytes = r.sentBytes
        main.URL = r.URL
        main.responseCode = r.responseCode
        main.responseMessage = r.responseMessage
        main.successful = r.successful
        main.dataType = r.dataType
        main.responseData = r.responseData
        if (keep) keepBodies(vars, [r])
    }

    // Red za JMeter log (čita ga run-experiment.ps1)
    String connectionSummary() {
        def counts = connects.values()*.get()
        return 'BrowserHttp: konekcija otvoreno ' + (counts.sum() ?: 0) + ', najvise po VU ' + (counts.max() ?: 0) + ', VU ' + counts.size()
    }
}

class VuLanes {
    final String name
    final ExecutorService pool
    final ThreadLocal<CloseableHttpClient> client

    VuLanes(BrowserHttp http, String name) {
        this.name = name
        def n = new AtomicInteger()
        // Nepromenljiv broj niti i neograničen red: slobodna traka uzima sledeći zahtev
        pool = Executors.newFixedThreadPool(BrowserHttp.LANES, { Runnable r ->
            def t = new Thread(r, name + ' lane-' + n.incrementAndGet())
            t.daemon = true
            t
        } as ThreadFactory)
        client = ThreadLocal.withInitial({ http.newClient(name) } as java.util.function.Supplier)
    }
}

class TimedSocketFactory extends PlainConnectionSocketFactory {
    final BrowserHttp http
    final AtomicInteger counter

    TimedSocketFactory(BrowserHttp http, AtomicInteger counter) { this.http = http; this.counter = counter }

    @Override
    Socket connectSocket(int timeout, Socket sock, HttpHost host, InetSocketAddress remote, InetSocketAddress local, HttpContext ctx) {
        def s = super.connectSocket(timeout, sock, host, remote, local, ctx)
        ctx.setAttribute('tb.connectEnd', http.now())
        counter.incrementAndGet()
        return s
    }
}
