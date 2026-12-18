// Generiše JMeter test planove (ip1-single.jmx, ip2-depth.jmx, ip3-scenarios.jmx, ip4-batching.jmx).
// Pokretanje (iz performance-tests/jmeter): node build-plans.mjs
//
// Zašto generator: svi planovi koriste iste delove (talase zahteva, pripremu id-jeva, učitavanje
// tokena i upita), pa ih jedna skripta pravi na potpuno isti način za sve varijante.
// IP1 koristi JMeter HTTP sampler; IP2–IP4 sve zahteve (REST i GraphQL) šalju kroz BrowserHttp.groovy.
// Scenariji i varijante su opisani u performance-tests/README.md.
import { writeFileSync } from 'node:fs'

const CONNECT_TIMEOUT = 5000
const RESPONSE_TIMEOUT = 60000

const attr = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const text = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// ---------- osnovni elementi ----------

const groovy = (testclass, name, script) => `<${testclass} guiclass="TestBeanGUI" testclass="${testclass}" testname="${attr(name)}">
  <stringProp name="scriptLanguage">groovy</stringProp>
  <stringProp name="parameters"></stringProp>
  <stringProp name="filename"></stringProp>
  <stringProp name="cacheKey">true</stringProp>
  <stringProp name="script">${text(script.trim())}</stringProp>
</${testclass}>
<hashTree/>`

// JSR223 Sampler koji ne ulazi u rezultate (SampleResult.setIgnore() na kraju).
// Ako skripta pukne, uzorak ostaje kao neuspešan „setup-…“ red i obrada ga broji kao grešku toka.
const setupStep = (name, script) => groovy('JSR223Sampler', `setup-${name}`, `${script.trim()}\nSampleResult.setIgnore()`)

const noErrorsAssertion = `<JSONPathAssertion guiclass="JSONPathAssertionGui" testclass="JSONPathAssertion" testname="no GraphQL errors">
  <stringProp name="JSON_PATH">$.errors</stringProp>
  <stringProp name="EXPECTED_VALUE"></stringProp>
  <boolProp name="JSONVALIDATION">false</boolProp>
  <boolProp name="EXPECT_NULL">false</boolProp>
  <boolProp name="INVERT">true</boolProp>
  <boolProp name="ISREGEX">false</boolProp>
</JSONPathAssertion>
<hashTree/>
<JSONPathAssertion guiclass="JSONPathAssertionGui" testclass="JSONPathAssertion" testname="data present">
  <stringProp name="JSON_PATH">$.data</stringProp>
  <stringProp name="EXPECTED_VALUE"></stringProp>
  <boolProp name="JSONVALIDATION">false</boolProp>
  <boolProp name="EXPECT_NULL">false</boolProp>
  <boolProp name="INVERT">false</boolProp>
  <boolProp name="ISREGEX">false</boolProp>
</JSONPathAssertion>
<hashTree/>`

const jsonHeader = `<HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="Content-Type">
  <collectionProp name="HeaderManager.headers">
    <elementProp name="" elementType="Header"><stringProp name="Header.name">Content-Type</stringProp><stringProp name="Header.value">application/json</stringProp></elementProp>
  </collectionProp>
</HeaderManager>
<hashTree/>`

const http = ({ label, method = 'GET', path, body = null, children = '' }) => `<HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="${attr(label)}">
  <stringProp name="HTTPSampler.path">${attr(path)}</stringProp>
  <stringProp name="HTTPSampler.method">${method}</stringProp>
  <boolProp name="HTTPSampler.use_keepalive">true</boolProp>
  <boolProp name="HTTPSampler.follow_redirects">false</boolProp>${body === null ? `
  <elementProp name="HTTPsampler.Arguments" elementType="Arguments"><collectionProp name="Arguments.arguments"/></elementProp>` : `
  <boolProp name="HTTPSampler.postBodyRaw">true</boolProp>
  <elementProp name="HTTPsampler.Arguments" elementType="Arguments">
    <collectionProp name="Arguments.arguments">
      <elementProp name="" elementType="HTTPArgument">
        <boolProp name="HTTPArgument.always_encode">false</boolProp>
        <stringProp name="Argument.value">${attr(body)}</stringProp>
        <stringProp name="Argument.metadata">=</stringProp>
      </elementProp>
    </collectionProp>
  </elementProp>`}
</HTTPSamplerProxy>
<hashTree>
${body === null ? '' : jsonHeader}
${children}
</hashTree>`

// IP1: GraphQL zahtev kroz JMeter HTTP sampler
const gqlRequest = (label) => http({ label, method: 'POST', path: '/graphql', body: '${gqlBody}', children: noErrorsAssertion })

const simpleController = (name, children) => `<GenericController guiclass="LogicControllerGui" testclass="GenericController" testname="${attr(name)}"/>
<hashTree>
${children}
</hashTree>`

const think = `<TestAction guiclass="TestActionGui" testclass="TestAction" testname="think">
  <intProp name="ActionProcessor.action">1</intProp>
  <intProp name="ActionProcessor.target">0</intProp>
  <stringProp name="ActionProcessor.duration">\${__P(think,3000)}</stringProp>
</TestAction>
<hashTree/>`

// ---------- koraci toka (IP2–IP4, kroz BrowserHttp) ----------

// Početak svakog talasa: odgovori prethodnog talasa (red "bodies") i pomoćne funkcije za id-jeve
const PREP_HEAD = `
def queue = vars.getObject("bodies")
def all = queue.collect { it }
queue.clear()
def slurper = new groovy.json.JsonSlurper()
def body = { String label -> def b = all.find { it[0] == label }; b == null ? null : slurper.parseText(b[1]) }
def bodies = { String label -> all.findAll { it[0] == label }.collect { slurper.parseText(it[1]) } }
def paths = []
String single = null
def http = props.get("tb.http")
String me = ctx.getThread().getThreadName()
`
// Jedan JSR223 Sampler po talasu: priprema napuni `paths` ([labela, putanja]) ili `single`, pa BrowserHttp
// pošalje zahteve. keep: odgovori idu u red "bodies", jer ih čita sledeći talas.
// Talas sa više zahteva: roditeljski uzorak + pojedinačni zahtevi (6 traka VU, zajednički red)
const parallel = (name, code, { keep = true } = {}) => groovy('JSR223Sampler', name, `${PREP_HEAD}${code}
http.wave(SampleResult, vars, me, paths.collect { [it[0], "GET", it[1], null] }, ${keep})
return null`)
// Talas sa jednim zahtevom: jedan HTTP uzorak sa labelom talasa
const single = (name, code, { keep = true } = {}) => groovy('JSR223Sampler', name, `${PREP_HEAD}${code}
http.single(SampleResult, vars, me, ["${name}", "GET", single, null], ${keep}, false)
return null`)
// GraphQL zahtev kroz isti klijent; proverava da nema "errors" i da postoji "data"
const gqlCall = (label) => groovy('JSR223Sampler', label, `
def http = props.get("tb.http")
http.single(SampleResult, vars, ctx.getThread().getThreadName(), ["${label}", "POST", "/graphql", vars.get("gqlBody")], false, true)
return null`)

// Početak iteracije: flow_id, token virtuelnog korisnika, prazan red odgovora, GraphQL telo
const START = (extra = '') => setupStep('start', `
vars.put("flow_id", ctx.getThreadNum() + "-" + vars.getIteration())
if (vars.get("token") == null) {
    int user = ctx.getThreadNum() % 50 + 1
    vars.put("token", props.get("token_" + user))
}
vars.putObject("bodies", new java.util.concurrent.ConcurrentLinkedQueue())
def gqlKey = "body_" + props.get("scenario") + "_" + props.get("fields")
if (props.get(gqlKey) != null) vars.put("gqlBody", props.get(gqlKey))
${extra}`)

// ---------- test plan ----------

// setUp: tokeni (tokens.csv), GraphQL upiti (queries/*.graphql) → gotova JSON tela u properties
const SETUP = (bodies, extra = '') => `<SetupThreadGroup guiclass="SetupThreadGroupGui" testclass="SetupThreadGroup" testname="setUp">
  <stringProp name="ThreadGroup.on_sample_error">stoptest</stringProp>
  <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController">
    <stringProp name="LoopController.loops">1</stringProp>
    <boolProp name="LoopController.continue_forever">false</boolProp>
  </elementProp>
  <stringProp name="ThreadGroup.num_threads">1</stringProp>
  <stringProp name="ThreadGroup.ramp_time">0</stringProp>
</SetupThreadGroup>
<hashTree>
${setupStep('load', `
new File(props.get("tokens")).readLines().drop(1).findAll { it.trim() }.each { line ->
    def (index, userId, token) = line.split(",")
    props.put("token_" + index, token)
}
def queries = props.get("queries")
def bodies = [${bodies.map(([key, op, file, variables]) => `\n    "${key}": ["${op}", "${file}", ${variables}]`).join(',')}
]
bodies.each { key, b ->
    def query = new File(queries, b[1]).text
    props.put("body_" + key, groovy.json.JsonOutput.toJson([operationName: b[0], query: query, variables: b[2]]))
}
${extra}`)}
</hashTree>`

// IP2–IP4: setUp učita klijent (putanja u property httpEngine, postavlja je common.ps1) i deli ga svim VU
const LOAD_ENGINE = `
def cls = new GroovyClassLoader(this.class.classLoader).parseClass(new File(props.get("httpEngine")))
props.put("tb.http", cls.newInstance("http://" + props.getProperty("host", "localhost") + ":" + props.getProperty("port", "8080"), ${CONNECT_TIMEOUT}, ${RESPONSE_TIMEOUT}))`

// tearDown: broj otvorenih konekcija u JMeter log (run-experiment.ps1 ga prepisuje u run.log)
const TEARDOWN = `<PostThreadGroup guiclass="PostThreadGroupGui" testclass="PostThreadGroup" testname="tearDown">
  <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
  <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController">
    <stringProp name="LoopController.loops">1</stringProp>
    <boolProp name="LoopController.continue_forever">false</boolProp>
  </elementProp>
  <stringProp name="ThreadGroup.num_threads">1</stringProp>
  <stringProp name="ThreadGroup.ramp_time">0</stringProp>
</PostThreadGroup>
<hashTree>
${setupStep('connections', 'log.info(props.get("tb.http").connectionSummary())')}
</hashTree>`

// Switch Controller bira granu po imenu: case = "<scenario>|<rest-naive|rest-batch|rest|gql>"
const plan = ({ name, setup, cases, engine = false }) => `<?xml version="1.0" encoding="UTF-8"?>
<!-- GENERISANO skriptom build-plans.mjs – ne menjati ručno -->
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
<hashTree>
<TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="${name}">
  <elementProp name="TestPlan.user_defined_variables" elementType="Arguments"><collectionProp name="Arguments.arguments"/></elementProp>
</TestPlan>
<hashTree>
<ConfigTestElement guiclass="HttpDefaultsGui" testclass="ConfigTestElement" testname="HTTP Request Defaults">
  <elementProp name="HTTPsampler.Arguments" elementType="Arguments"><collectionProp name="Arguments.arguments"/></elementProp>
  <stringProp name="HTTPSampler.domain">\${__P(host,localhost)}</stringProp>
  <stringProp name="HTTPSampler.port">\${__P(port,8080)}</stringProp>
  <stringProp name="HTTPSampler.protocol">http</stringProp>
  <stringProp name="HTTPSampler.implementation">HttpClient4</stringProp>
  <stringProp name="HTTPSampler.connect_timeout">${CONNECT_TIMEOUT}</stringProp>
  <stringProp name="HTTPSampler.response_timeout">${RESPONSE_TIMEOUT}</stringProp>
</ConfigTestElement>
<hashTree/>
<HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="Authorization">
  <collectionProp name="HeaderManager.headers">
    <elementProp name="" elementType="Header"><stringProp name="Header.name">Authorization</stringProp><stringProp name="Header.value">Bearer \${token}</stringProp></elementProp>
  </collectionProp>
</HeaderManager>
<hashTree/>
${setup}
<ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="VU">
  <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
  <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController">
    <stringProp name="LoopController.loops">\${__P(loops,-1)}</stringProp>
    <boolProp name="LoopController.continue_forever">false</boolProp>
  </elementProp>
  <stringProp name="ThreadGroup.num_threads">\${__P(users,1)}</stringProp>
  <stringProp name="ThreadGroup.ramp_time">\${__P(rampup,0)}</stringProp>
  <boolProp name="ThreadGroup.scheduler">true</boolProp>
  <stringProp name="ThreadGroup.duration">\${__P(duration,10)}</stringProp>
  <stringProp name="ThreadGroup.delay">0</stringProp>
  <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
</ThreadGroup>
<hashTree>
<SwitchController guiclass="SwitchControllerGui" testclass="SwitchController" testname="case">
  <stringProp name="SwitchController.value">\${__P(case)}</stringProp>
</SwitchController>
<hashTree>
${simpleController('default', groovy('JSR223Sampler', 'setup-unknown-case', `
log.error("Nepoznat case: " + props.get("case"))
SampleResult.setSuccessful(false)
ctx.getEngine().stopTest()`))}
${Object.entries(cases).map(([caseName, steps]) => simpleController(caseName, steps.join('\n'))).join('\n')}
</hashTree>
</hashTree>
${engine ? TEARDOWN + '\n' : ''}</hashTree>
</hashTree>
</jmeterTestPlan>
`

// ---------- IP1: pojedinačni zahtevi (zadatak 6, svi korisnici, upis statusa) ----------

const ip1 = plan({
  name: 'IP1 single requests',
  setup: SETUP([
    ['A_same', 'IP1A', 'ip1-A-same.graphql', '[id: 6]'],
    ['A_needed', 'IP1A', 'ip1-A-needed.graphql', '[id: 6]'],
    ['B_same', 'IP1B', 'ip1-B-same.graphql', '[:]'],
    ['B_needed', 'IP1B', 'ip1-B-needed.graphql', '[:]'],
    ['C_same', 'IP1C', 'ip1-C-same.graphql', '[:]'],
    ['C_needed', 'IP1C', 'ip1-C-needed.graphql', '[:]'],
  ], `
def tasks = new File(props.get("writeTasks")).readLines().drop(1).findAll { it.trim() }
tasks.eachWithIndex { id, i -> props.put("writeTask_" + i, id.trim()) }
props.put("writeTask_count", String.valueOf(tasks.size()))`),
  cases: (() => {
    // IP1-C: svaki VU menja svoj zadatak; status se smenjuje (neparna iteracija IN_PROGRESS, parna TODO),
    // jer ista vrednost ne pravi UPDATE (Hibernate dirty checking)
    const write = `
int count = props.get("writeTask_count") as int
vars.put("w_task", props.get("writeTask_" + (ctx.getThreadNum() % count)))
vars.put("w_status", vars.getIteration() % 2 == 1 ? "IN_PROGRESS" : "TODO")
def b = new groovy.json.JsonSlurper().parseText(vars.get("gqlBody") ?: "{}")
if (b.query != null) {
    b.variables = [id: vars.get("w_task") as long, status: vars.get("w_status")]
    vars.put("gqlBody", groovy.json.JsonOutput.toJson(b))
}`
    return {
      'A|rest': [START(), http({ label: '1-request', path: '/api/tasks/6' })],
      'B|rest': [START(), http({ label: '1-request', path: '/api/users' })],
      'C|rest': [START(write), http({ label: '1-request', method: 'PATCH', path: '/api/tasks/${w_task}/status', body: '{"status":"${w_status}"}' })],
      'A|gql': [START(), gqlRequest('1-request')],
      'B|gql': [START(), gqlRequest('1-request')],
      'C|gql': [START(write), gqlRequest('1-request')],
    }
  })(),
})

// ---------- IP2: dubina (projekat 1 → zadaci → komentari → autor) ----------

// Koreni za projekat 1: projekat ‖ zadaci (paralelno, kao Promise.all u frontendu)
const ROOTS_P1 = `paths << ["1-roots/project", "/api/projects/1"]
paths << ["1-roots/tasks", "/api/projects/1/tasks"]`

// Komentari svih zadataka projekta 1: naivno po zadatku, batch jednim pozivom.
// saveTasks: zadaci ostaju za treći talas (zaduženi u IP4 S1), jer se red odgovora prazni posle svakog talasa.
// keep: čuvaju se odgovori, jer ih čita sledeći talas.
const commentsWave = (naive, { keep, saveTasks = false }) => {
  const head = `def tasks = body("1-roots/tasks")
${saveTasks ? 'vars.putObject("s1_tasks", tasks)' : ''}
def taskIds = tasks.collect { it.id }`
  return naive
    ? parallel('2-comments', `${head}\ntaskIds.each { paths << ["2-comments/item", "/api/tasks/" + it + "/comments"] }`, { keep })
    : single('2-comments', `${head}\nsingle = "/api/comments?taskIds=" + taskIds.join(",")`, { keep })
}
// Komentari iz prethodnog talasa, bez obzira da li su stigli u jednom ili u više odgovora
const COMMENTS = (naive) => naive ? 'bodies("2-comments/item").flatten()' : 'body("2-comments")'

const ip2Cases = {}
for (const variant of ['rest-naive', 'rest-batch']) {
  const naive = variant === 'rest-naive'
  ip2Cases[`D1|${variant}`] = [START(), single('1-project', 'single = "/api/projects/1"', { keep: false })]
  ip2Cases[`D2|${variant}`] = [START(), parallel('1-roots', ROOTS_P1, { keep: false })]
  ip2Cases[`D3|${variant}`] = [START(), parallel('1-roots', ROOTS_P1), commentsWave(naive, { keep: false })]
  ip2Cases[`D4|${variant}`] = [
    START(),
    parallel('1-roots', ROOTS_P1),
    commentsWave(naive, { keep: true }),
    (naive ? parallel : single)('3-users', `
def authors = new LinkedHashSet(${COMMENTS(naive)}.collect { it.authorId })
${naive ? 'authors.each { paths << ["3-users/item", "/api/users/" + it] }' : 'single = "/api/users?ids=" + authors.join(",")'}`, { keep: false }),
  ]
}
for (const d of ['D1', 'D2', 'D3', 'D4']) ip2Cases[`${d}|gql`] = [START(), gqlCall('1-query')]

const ip2 = plan({
  name: 'IP2 nesting depth',
  setup: SETUP(['D1', 'D2', 'D3', 'D4'].map((d) => [`${d}_same`, d, `ip2-${d}.graphql`, '[id: 1]']), LOAD_ENGINE),
  cases: ip2Cases,
  engine: true,
})

// ---------- IP4: grupisanje (S1 = projekat 1 sa zadacima, zaduženima, komentarima, autorima; SN = projects(limit: N)) ----------

const ip4Cases = {}
for (const variant of ['rest-naive', 'rest-batch']) {
  const naive = variant === 'rest-naive'
  // S1
  // S1: zaduženi ∪ autori, svaki korisnik jednom
  ip4Cases[`S1|${variant}`] = [
    START(),
    parallel('1-roots', ROOTS_P1),
    commentsWave(naive, { keep: true, saveTasks: true }),
    (naive ? parallel : single)('3-users', `
def users = new LinkedHashSet()
vars.getObject("s1_tasks").each { if (it.assigneeId != null) users << it.assigneeId }
${COMMENTS(naive)}.each { users << it.authorId }
${naive ? 'users.each { paths << ["3-users/item", "/api/users/" + it] }' : 'single = "/api/users?ids=" + users.join(",")'}`, { keep: false }),
  ]
  // SN
  for (const n of [10, 50, 100]) {
    ip4Cases[`S${n}|${variant}`] = [
      START(),
      single('1-projects', `single = "/api/projects?limit=${n}"`),
      (naive ? parallel : single)('2-tasks', `
def projects = body("1-projects")
vars.putObject("sn_owners", projects.collect { it.ownerId })
${naive ? 'projects.each { paths << ["2-tasks/item", "/api/projects/" + it.id + "/tasks"] }' : 'single = "/api/tasks?projectIds=" + projects.collect { it.id }.join(",")'}`),
      (naive ? parallel : single)('3-users', `
def users = new LinkedHashSet(vars.getObject("sn_owners"))
${naive ? 'bodies("2-tasks/item").each { list -> list.each { if (it.assigneeId != null) users << it.assigneeId } }' : 'body("2-tasks").each { if (it.assigneeId != null) users << it.assigneeId }'}
${naive ? 'users.each { paths << ["3-users/item", "/api/users/" + it] }' : 'single = "/api/users?ids=" + users.join(",")'}`, { keep: false }),
    ]
  }
}
for (const s of ['S1', 'S10', 'S50', 'S100']) ip4Cases[`${s}|gql`] = [START(), gqlCall('1-query')]

const ip4 = plan({
  name: 'IP4 batching',
  setup: SETUP([
    ['S1_needed', 'S1', 'ip4-S1.graphql', '[id: 1]'],
    ['S10_needed', 'SN', 'ip4-SN.graphql', '[limit: 10]'],
    ['S50_needed', 'SN', 'ip4-SN.graphql', '[limit: 50]'],
    ['S100_needed', 'SN', 'ip4-SN.graphql', '[limit: 100]'],
  ], LOAD_ENGINE),
  cases: ip4Cases,
  engine: true,
})

// ---------- IP3: tok kroz aplikaciju (tabla 1 → zadatak 6 → tim 1 → profil 38 → moji zadaci 38) ----------

const ip3Rest = (naive) => {
  const users = (label, setExpr) => naive
    ? `${setExpr}.each { paths << ["${label}", "/api/users/" + it] }`
    : `paths << ["${label}", "/api/users?ids=" + ${setExpr}.join(",")]`
  return [
    START(),
    // tabla
    parallel('board/1-roots', `
paths << ["board/1-roots/project", "/api/projects/1"]
paths << ["board/1-roots/tasks", "/api/projects/1/tasks"]
paths << ["board/1-roots/technologies", "/api/projects/1/technologies"]`),
    parallel('board/2-related', `
def users = new LinkedHashSet([body("board/1-roots/project").ownerId])
body("board/1-roots/tasks").each { if (it.assigneeId != null) users << it.assigneeId }
def techs = new LinkedHashSet(body("board/1-roots/technologies").collect { it.technologyId })
${users('board/2-related/users', 'users')}
${naive ? 'techs.each { paths << ["board/2-related/technologies", "/api/technologies?ids=" + it] }' : 'paths << ["board/2-related/technologies", "/api/technologies?ids=" + techs.join(",")]'}`, { keep: false }),
    think,
    // detalji zadatka
    parallel('task/1-roots', `
paths << ["task/1-roots/task", "/api/tasks/6"]
paths << ["task/1-roots/comments", "/api/tasks/6/comments"]`),
    parallel('task/2-related', `
def task = body("task/1-roots/task")
def users = new LinkedHashSet(body("task/1-roots/comments").collect { it.authorId })
if (task.assigneeId != null) users << task.assigneeId
paths << ["task/2-related/project", "/api/projects/" + task.projectId]
${users('task/2-related/users', 'users')}`, { keep: false }),
    think,
    // panel „Team“
    single('team/1-members', 'single = "/api/projects/1/members"'),
    (naive ? parallel : single)('team/2-users', `
def users = body("team/1-members").collect { it.userId }
${naive ? 'users.each { paths << ["team/2-users/item", "/api/users/" + it] }' : 'single = "/api/users?ids=" + users.join(",")'}`, { keep: false }),
    think,
    // profil korisnika 38
    parallel('profile/1-roots', `
paths << ["profile/1-roots/user", "/api/users/38"]
paths << ["profile/1-roots/memberships", "/api/users/38/memberships"]`),
    parallel('profile/2-projects', `
def projectIds = body("profile/1-roots/memberships").collect { it.projectId }
${naive
    ? `projectIds.each { paths << ["profile/2-projects/projects", "/api/projects/" + it] }
projectIds.each { paths << ["profile/2-projects/technologies", "/api/projects/" + it + "/technologies"] }`
    : `paths << ["profile/2-projects/projects", "/api/projects?ids=" + projectIds.join(",")]
paths << ["profile/2-projects/technologies", "/api/project-technologies?projectIds=" + projectIds.join(",")]`}`),
    (naive ? parallel : single)('profile/3-technologies', `
def techs = new LinkedHashSet()
bodies("profile/2-projects/technologies").each { list -> list.each { techs << it.technologyId } }
${naive ? 'techs.each { paths << ["profile/3-technologies/item", "/api/technologies?ids=" + it] }' : 'single = "/api/technologies?ids=" + techs.join(",")'}`, { keep: false }),
    think,
    // moji zadaci korisnika 38
    single('my-tasks/1-tasks', 'single = "/api/users/38/tasks"'),
    (naive ? parallel : single)('my-tasks/2-projects', `
def projectIds = new LinkedHashSet(body("my-tasks/1-tasks").collect { it.projectId })
${naive ? 'projectIds.each { paths << ["my-tasks/2-projects/item", "/api/projects/" + it] }' : 'single = "/api/projects?ids=" + projectIds.join(",")'}`, { keep: false }),
    think,
  ]
}

const gqlScreen = (screen) => [
  setupStep(`body ${screen}`, `vars.put("gqlBody", props.get("body_${screen}_needed"))`),
  gqlCall(`${screen}/1-query`),
  think,
]

const ip3 = plan({
  name: 'IP3 application flow',
  setup: SETUP([
    ['board_needed', 'ProjectBoard', 'ip3-board.graphql', '[id: 1]'],
    ['task_needed', 'TaskDetails', 'ip3-task.graphql', '[id: 6]'],
    ['team_needed', 'ProjectMembers', 'ip3-team.graphql', '[id: 1]'],
    ['profile_needed', 'UserProfile', 'ip3-profile.graphql', '[id: 38]'],
    ['my-tasks_needed', 'UserTasks', 'ip3-my-tasks.graphql', '[id: 38]'],
  ], LOAD_ENGINE),
  engine: true,
  cases: {
    'flow|rest-naive': ip3Rest(true),
    'flow|rest-batch': ip3Rest(false),
    'flow|gql': [START(), ...['board', 'task', 'team', 'profile', 'my-tasks'].flatMap(gqlScreen)],
  },
})

writeFileSync('ip1-single.jmx', ip1)
writeFileSync('ip2-depth.jmx', ip2)
writeFileSync('ip3-scenarios.jmx', ip3)
writeFileSync('ip4-batching.jmx', ip4)
console.log('ip1-single.jmx, ip2-depth.jmx, ip3-scenarios.jmx, ip4-batching.jmx')
