package rs.raf.taskboard.equality;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.skyscreamer.jsonassert.JSONAssert;
import org.skyscreamer.jsonassert.JSONCompareMode;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.NullNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Za isti scenario REST i GraphQL moraju da vrate iste podatke.
 * GraphQL vraća stablo jednim upitom; za REST test radi pozive kao frontend i
 * od odgovora slaže isto stablo. Potklase pokreću iste testove za obe GraphQL varijante.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
abstract class ApiEqualityTests {

    private static final String USER = "id name email createdAt";
    private static final String PROJECT = "id name description createdAt";
    private static final String TASK = "id title description status priority dueDate createdAt updatedAt";
    private static final String COMMENT = "id text createdAt";
    private static final String TECHNOLOGY = "id name type";
    private static final String MEMBER = "role joinedAt";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort
    private int port;

    private RestClient client;

    @BeforeEach
    void logIn() {
        RestClient anonymous = RestClient.create("http://localhost:" + port);
        String response = anonymous.post().uri("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"email\": \"korisnik1@example.com\", \"password\": \"password123\"}")
                .retrieve()
                .body(String.class);
        client = anonymous.mutate()
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + JSON.readTree(response).get("token").asString())
                .build();
    }

    @Test
    void projectList() throws Exception {
        JsonNode rest = rest("/api/projects?limit=20");

        JsonNode graphql = graphql("""
                { projects(limit: 20) { %s owner { id } } }
                """.formatted(PROJECT)).get("projects");

        assertSameData(rest, graphql);
    }

    @Test
    void taskWithComments() throws Exception {
        ObjectNode rest = (ObjectNode) rest("/api/tasks/123");
        rest.set("comments", rest("/api/tasks/123/comments"));

        JsonNode graphql = graphql("""
                { task(id: 123) {
                    %s project { id } assignee { id }
                    comments { %s task { id } author { id } } } }
                """.formatted(TASK, COMMENT)).get("task");

        assertSameData(rest, graphql);
    }

    // IP2: svaki nivo dodaje jedan stepen ugnežđenosti
    @ParameterizedTest(name = "dubina {0}")
    @ValueSource(ints = {1, 2, 3, 4})
    void nestingDepth(int depth) throws Exception {
        ArrayNode rest = (ArrayNode) rest("/api/projects?limit=5");
        if (depth >= 2) {
            for (JsonNode project : rest) {
                ArrayNode tasks = (ArrayNode) rest("/api/projects/" + id(project) + "/tasks");
                ((ObjectNode) project).set("tasks", tasks);
                if (depth >= 3) {
                    for (JsonNode task : tasks) {
                        ((ObjectNode) task).set("comments", rest("/api/tasks/" + id(task) + "/comments"));
                    }
                }
            }
        }
        if (depth == 4) {
            List<JsonNode> comments = rest.valueStream()
                    .flatMap(p -> p.get("tasks").valueStream())
                    .flatMap(t -> t.get("comments").valueStream())
                    .toList();
            Map<String, JsonNode> users = users(comments.stream().map(c -> c.get("authorId").asString()).toList());
            comments.forEach(c -> ((ObjectNode) c).set("author", users.get(c.get("authorId").asString())));
        }

        String[] queries = {
                "{ projects(limit: 5) { %1$s owner { id } } }",
                "{ projects(limit: 5) { %1$s owner { id } tasks { %2$s project { id } assignee { id } } } }",
                "{ projects(limit: 5) { %1$s owner { id } tasks { %2$s project { id } assignee { id }"
                        + " comments { %3$s task { id } author { id } } } } }",
                "{ projects(limit: 5) { %1$s owner { id } tasks { %2$s project { id } assignee { id }"
                        + " comments { %3$s task { id } author { %4$s } } } } }"
        };
        JsonNode graphql = graphql(queries[depth - 1].formatted(PROJECT, TASK, COMMENT, USER)).get("projects");

        assertSameData(rest, graphql);
    }

    // IP3: otvaranje table projekta – REST više poziva, GraphQL jedan upit
    @Test
    void projectBoard() throws Exception {
        ObjectNode rest = (ObjectNode) rest("/api/projects/7");
        ArrayNode tasks = (ArrayNode) rest("/api/projects/7/tasks");
        rest.set("tasks", tasks);
        for (JsonNode task : tasks) {
            ((ObjectNode) task).set("comments", rest("/api/tasks/" + id(task) + "/comments"));
        }

        Set<String> userIds = new LinkedHashSet<>();
        userIds.add(rest.get("ownerId").asString());
        for (JsonNode task : tasks) {
            if (!task.get("assigneeId").isNull()) {
                userIds.add(task.get("assigneeId").asString());
            }
            task.get("comments").forEach(c -> userIds.add(c.get("authorId").asString()));
        }
        Map<String, JsonNode> users = users(userIds);

        rest.set("owner", users.get(rest.get("ownerId").asString()));
        for (JsonNode task : tasks) {
            JsonNode assigneeId = task.get("assigneeId");
            ((ObjectNode) task).set("assignee", assigneeId.isNull() ? NullNode.instance : users.get(assigneeId.asString()));
            task.get("comments").forEach(c -> ((ObjectNode) c).set("author", users.get(c.get("authorId").asString())));
        }

        JsonNode graphql = graphql("""
                { project(id: 7) {
                    %1$s owner { %4$s }
                    tasks { %2$s project { id } assignee { %4$s }
                        comments { %3$s task { id } author { %4$s } } } } }
                """.formatted(PROJECT, TASK, COMMENT, USER)).get("project");

        assertSameData(rest, graphql);
    }

    // IP4 S1 preko batch endpoint-a: projekat → zadaci → komentari svih zadataka jednim pozivom → korisnici
    @Test
    void projectTreeWithBatchEndpoints() throws Exception {
        ObjectNode rest = (ObjectNode) rest("/api/projects/1");
        ArrayNode tasks = (ArrayNode) rest("/api/projects/1/tasks");
        rest.set("tasks", tasks);
        JsonNode allComments = rest("/api/comments?taskIds=" + joinIds(tasks));
        Map<String, ArrayNode> comments = groupBy(allComments, "taskId");

        Set<String> userIds = new LinkedHashSet<>();
        for (JsonNode task : tasks) {
            ArrayNode taskComments = comments.getOrDefault(id(task), JSON.createArrayNode());
            ((ObjectNode) task).set("comments", taskComments);
            if (!task.get("assigneeId").isNull()) {
                userIds.add(task.get("assigneeId").asString());
            }
            taskComments.forEach(c -> userIds.add(c.get("authorId").asString()));
        }
        Map<String, JsonNode> users = users(userIds);
        for (JsonNode task : tasks) {
            JsonNode assigneeId = task.get("assigneeId");
            ((ObjectNode) task).set("assignee", assigneeId.isNull() ? NullNode.instance : users.get(assigneeId.asString()));
            task.get("comments").forEach(c -> ((ObjectNode) c).set("author", users.get(c.get("authorId").asString())));
        }

        JsonNode graphql = graphql("""
                { project(id: 1) {
                    %1$s owner { id }
                    tasks { %2$s project { id } assignee { %4$s }
                        comments { %3$s task { id } author { %4$s } } } } }
                """.formatted(PROJECT, TASK, COMMENT, USER)).get("project");

        assertThat(allComments).isNotEmpty();
        assertSameData(rest, graphql);
    }

    // IP4 SN: projects(limit: N) sa zadacima; REST: projekti → zadaci svih projekata jednim pozivom → korisnici
    @ParameterizedTest(name = "limit {0}")
    @ValueSource(ints = {10, 100})
    void projectsWithTasksWithBatchEndpoints(int limit) throws Exception {
        ArrayNode projects = (ArrayNode) rest("/api/projects?limit=" + limit);
        Map<String, ArrayNode> tasks = groupBy(rest("/api/tasks?projectIds=" + joinIds(projects)), "projectId");

        Set<String> userIds = new LinkedHashSet<>();
        for (JsonNode project : projects) {
            ArrayNode projectTasks = tasks.getOrDefault(id(project), JSON.createArrayNode());
            ((ObjectNode) project).set("tasks", projectTasks);
            userIds.add(project.get("ownerId").asString());
            for (JsonNode task : projectTasks) {
                if (!task.get("assigneeId").isNull()) {
                    userIds.add(task.get("assigneeId").asString());
                }
            }
        }
        Map<String, JsonNode> users = users(userIds);
        for (JsonNode project : projects) {
            ((ObjectNode) project).set("owner", users.get(project.get("ownerId").asString()));
            for (JsonNode task : project.get("tasks")) {
                JsonNode assigneeId = task.get("assigneeId");
                ((ObjectNode) task).set("assignee", assigneeId.isNull() ? NullNode.instance : users.get(assigneeId.asString()));
            }
        }

        JsonNode graphql = graphql("""
                { projects(limit: %1$d) { %2$s owner { %4$s }
                    tasks { %3$s project { id } assignee { %4$s } } } }
                """.formatted(limit, PROJECT, TASK, USER)).get("projects");

        assertThat(projects).hasSize(limit);
        assertSameData(projects, graphql);
    }

    @Test
    void userWithTasksAndProjects() throws Exception {
        ObjectNode rest = (ObjectNode) rest("/api/users/7");
        rest.set("assignedTasks", rest("/api/users/7/tasks"));
        rest.set("ownedProjects", rest("/api/users/7/projects"));

        JsonNode graphql = graphql("""
                { user(id: 7) {
                    %s
                    assignedTasks { %s project { id } assignee { id } }
                    ownedProjects { %s owner { id } } } }
                """.formatted(USER, TASK, PROJECT)).get("user");

        assertSameData(rest, graphql);
    }

    @Test
    void selectedUsersWithTasks() throws Exception {
        JsonNode rest = rest("/api/users?ids=1,5,7");
        for (JsonNode user : rest) {
            ((ObjectNode) user).set("assignedTasks", rest("/api/users/" + id(user) + "/tasks"));
        }

        JsonNode graphql = graphql("""
                { users(ids: [1, 5, 7]) { %s assignedTasks { %s project { id } assignee { id } } } }
                """.formatted(USER, TASK)).get("users");

        assertSameData(rest, graphql);
    }

    // Ekran „My tasks“: jedan poziv za sve projekte; nepostojeći id (999999) se samo izostavlja
    @Test
    void selectedProjects() throws Exception {
        JsonNode rest = rest("/api/projects?ids=3,1,150,999999");

        JsonNode graphql = graphql("""
                { projects(ids: [3, 1, 150, 999999]) { %s owner { id } } }
                """.formatted(PROJECT)).get("projects");

        assertThat(rest.valueStream().map(ApiEqualityTests::id).toList()).containsExactly("1", "3", "150");
        assertSameData(rest, graphql);
    }

    @Test
    void allUsers() throws Exception {
        assertSameData(rest("/api/users"), graphql("{ users { %s } }".formatted(USER)).get("users"));
    }

    @Test
    void currentUser() throws Exception {
        assertSameData(rest("/api/users/me"), graphql("{ me { %s } }".formatted(USER)).get("me"));
    }

    // Nepostojeći projekat: REST vraća 404, GraphQL null – oba kažu „nema ga“
    @Test
    void missingProject() {
        HttpStatusCode status = client.get().uri("/api/projects/999999")
                .exchange((request, response) -> response.getStatusCode());

        assertThat(status.value()).isEqualTo(404);
        assertThat(graphql("{ project(id: 999999) { id } }").get("project").isNull()).isTrue();
    }

    @Test
    void projectTechnologies() throws Exception {
        ArrayNode technologies = (ArrayNode) rest("/api/projects/7/technologies");
        Map<String, JsonNode> byId = technologies(technologies.valueStream()
                .map(t -> t.get("technologyId").asString()).toList());
        technologies.forEach(t -> ((ObjectNode) t).set("technology", byId.get(t.get("technologyId").asString())));
        ObjectNode rest = JSON.createObjectNode();
        rest.set("technologies", technologies);

        JsonNode graphql = graphql("""
                { project(id: 7) { technologies { version project { id } technology { %s } } } }
                """.formatted(TECHNOLOGY)).get("project");

        assertThat(technologies).isNotEmpty();
        assertSameData(rest, graphql);
    }

    @Test
    void projectMembers() throws Exception {
        ArrayNode members = (ArrayNode) rest("/api/projects/7/members");
        Map<String, JsonNode> users = users(members.valueStream().map(m -> m.get("userId").asString()).toList());
        members.forEach(m -> ((ObjectNode) m).set("user", users.get(m.get("userId").asString())));
        ObjectNode rest = JSON.createObjectNode();
        rest.set("members", members);

        JsonNode graphql = graphql("""
                { project(id: 7) { members { %s project { id } user { %s } } } }
                """.formatted(MEMBER, USER)).get("project");

        assertThat(members).isNotEmpty();
        assertSameData(rest, graphql);
    }

    // Profil korisnika: REST ima tri talasa (članstva → projekti i njihove tehnologije → tehnologije)
    @Test
    void userProfile() throws Exception {
        ObjectNode rest = (ObjectNode) rest("/api/users/7");
        ArrayNode memberships = (ArrayNode) rest("/api/users/7/memberships");
        String projectIds = memberships.valueStream()
                .map(m -> m.get("projectId").asString())
                .collect(Collectors.joining(","));

        Map<String, ObjectNode> projects = new HashMap<>();
        rest("/api/projects?ids=" + projectIds).forEach(p -> {
            ObjectNode project = (ObjectNode) p;
            project.set("technologies", JSON.createArrayNode());
            projects.put(id(project), project);
        });
        ArrayNode projectTechnologies = (ArrayNode) rest("/api/project-technologies?projectIds=" + projectIds);
        Map<String, JsonNode> technologies = technologies(projectTechnologies.valueStream()
                .map(pt -> pt.get("technologyId").asString()).toList());
        for (JsonNode pt : projectTechnologies) {
            ((ObjectNode) pt).set("technology", technologies.get(pt.get("technologyId").asString()));
            ((ArrayNode) projects.get(pt.get("projectId").asString()).get("technologies")).add(pt);
        }
        memberships.forEach(m -> ((ObjectNode) m).set("project", projects.get(m.get("projectId").asString())));
        rest.set("memberships", memberships);

        JsonNode graphql = graphql("""
                { user(id: 7) { %1$s memberships { %2$s user { id }
                    project { %3$s owner { id } technologies { version project { id } technology { %4$s } } } } } }
                """.formatted(USER, MEMBER, PROJECT, TECHNOLOGY)).get("user");

        assertThat(memberships).isNotEmpty();
        assertSameData(rest, graphql);
    }

    // Novi projekat (preko oba API-ja) ima vlasnika kao MANAGER-a; pravila članstva važe isto u oba API-ja
    @Test
    void projectMembershipRules() throws Exception {
        String restProjectId = id(JSON.readTree(client.post().uri("/api/projects")
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"name\": \"Test projekat\"}")
                .retrieve()
                .body(String.class)));
        String graphqlProjectId = id(graphql("mutation { createProject(input: {name: \"Test projekat\"}) { id } }")
                .get("createProject"));
        try {
            for (String projectId : List.of(restProjectId, graphqlProjectId)) {
                ArrayNode members = (ArrayNode) rest("/api/projects/" + projectId + "/members");
                assertThat(members).hasSize(1);
                assertThat(members.get(0).get("userId").asString()).isEqualTo("1");
                assertThat(members.get(0).get("role").asString()).isEqualTo("MANAGER");
                ObjectNode rest = JSON.createObjectNode();
                rest.set("members", members);
                assertSameData(rest, graphql("{ project(id: %s) { members { %s project { id } user { id } } } }"
                        .formatted(projectId, MEMBER)).get("project"));
            }

            String p = restProjectId;
            // Korisnik 2 nije član novog projekta
            assertSameError(HttpMethod.POST, "/api/projects/" + p + "/tasks", "{\"title\": \"X\", \"assigneeId\": 2}",
                    "mutation { createTask(projectId: %s, input: {title: \"X\", assigneeId: 2}) { id } }".formatted(p),
                    "User 2 is not a member of project " + p);
            assertThat(rest("/api/projects/" + p + "/tasks")).isEmpty();

            assertSameError(HttpMethod.DELETE, "/api/projects/" + p + "/members/1", null,
                    "mutation { removeProjectMember(projectId: %s, userId: 1) }".formatted(p),
                    "The project owner cannot be removed from the project");
            assertSameError(HttpMethod.PUT, "/api/projects/" + p + "/members/1", "{\"role\": \"TESTER\"}",
                    "mutation { setProjectMember(projectId: %s, userId: 1, role: TESTER) { role } }".formatted(p),
                    "The role of the project owner cannot be changed");

            // Kad postane član, može dobiti zadatak, a tada ne može biti uklonjen
            graphql("mutation { setProjectMember(projectId: %s, userId: 2, role: DEVELOPER) { role } }".formatted(p));
            client.post().uri("/api/projects/" + p + "/tasks")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"title\": \"X\", \"assigneeId\": 2}")
                    .retrieve()
                    .toBodilessEntity();
            assertSameError(HttpMethod.DELETE, "/api/projects/" + p + "/members/2", null,
                    "mutation { removeProjectMember(projectId: %s, userId: 2) }".formatted(p),
                    "User 2 has assigned tasks in project " + p + " and cannot be removed");
        } finally {
            client.delete().uri("/api/projects/" + restProjectId).retrieve().toBodilessEntity();
            client.delete().uri("/api/projects/" + graphqlProjectId).retrieve().toBodilessEntity();
        }
    }

    // REST: 409 sa porukom u "detail"; GraphQL: greška BAD_REQUEST sa istom porukom
    private void assertSameError(HttpMethod method, String path, String body, String mutation, String message) {
        RestClient.RequestBodySpec request = client.method(method).uri(path).contentType(MediaType.APPLICATION_JSON);
        if (body != null) {
            request.body(body);
        }
        JsonNode restError = request.exchange((req, response) -> {
            assertThat(response.getStatusCode().value()).isEqualTo(409);
            return JSON.readTree(response.getBody());
        });
        assertThat(restError.get("detail").asString()).isEqualTo(message);

        JsonNode graphqlError = graphqlResponse(mutation).get("errors").get(0);
        assertThat(graphqlError.get("message").asString()).isEqualTo(message);
        assertThat(graphqlError.get("extensions").get("classification").asString()).isEqualTo("BAD_REQUEST");
    }

    private JsonNode rest(String path) {
        return JSON.readTree(client.get().uri(path).retrieve().body(String.class));
    }

    private JsonNode graphql(String query) {
        JsonNode json = graphqlResponse(query);
        assertThat(json.has("errors")).as(json.toString()).isFalse();
        return json.get("data");
    }

    private JsonNode graphqlResponse(String query) {
        return JSON.readTree(client.post().uri("/graphql")
                .contentType(MediaType.APPLICATION_JSON)
                .body(JSON.writeValueAsString(Map.of("query", query)))
                .retrieve()
                .body(String.class));
    }

    private Map<String, JsonNode> technologies(Collection<String> ids) {
        Map<String, JsonNode> technologies = new HashMap<>();
        rest("/api/technologies?ids=" + String.join(",", new LinkedHashSet<>(ids)))
                .forEach(technology -> technologies.put(id(technology), technology));
        return technologies;
    }

    // Jedan REST poziv za sve potrebne korisnike, kao što bi uradio frontend
    private Map<String, JsonNode> users(Collection<String> ids) {
        Map<String, JsonNode> users = new HashMap<>();
        rest("/api/users?ids=" + String.join(",", new LinkedHashSet<>(ids)))
                .forEach(user -> users.put(id(user), user));
        return users;
    }

    private static String id(JsonNode node) {
        return node.get("id").asString();
    }

    private static String joinIds(JsonNode nodes) {
        return nodes.valueStream().map(ApiEqualityTests::id).collect(Collectors.joining(","));
    }

    // Ravnu listu iz batch endpoint-a deli po roditelju; redosled unutar grupe ostaje kao u odgovoru
    private static Map<String, ArrayNode> groupBy(JsonNode nodes, String field) {
        Map<String, ArrayNode> groups = new HashMap<>();
        nodes.forEach(node -> groups.computeIfAbsent(node.get(field).asString(), key -> JSON.createArrayNode()).add(node));
        return groups;
    }

    // STRICT: isti redosled u listama i nijedno polje viška ni manjka
    private static void assertSameData(JsonNode rest, JsonNode graphql) throws Exception {
        JSONAssert.assertEquals(
                normalizeIds(toGraphQlShape(rest)).toString(),
                normalizeIds(graphql).toString(),
                JSONCompareMode.STRICT);
    }

    // REST vraća id povezanog objekta (ownerId: 5), a GraphQL sam objekat (owner: { id: "5" }).
    // Ako je test već ubacio ceo objekat (npr. owner), polje ownerId se samo uklanja.
    private static JsonNode toGraphQlShape(JsonNode node) {
        if (node.isArray()) {
            node.forEach(ApiEqualityTests::toGraphQlShape);
        } else if (node.isObject()) {
            ObjectNode object = (ObjectNode) node;
            for (Map.Entry<String, JsonNode> field : List.copyOf(object.properties())) {
                String name = field.getKey();
                JsonNode value = field.getValue();
                if (name.endsWith("Id")) {
                    String relation = name.substring(0, name.length() - 2);
                    object.remove(name);
                    if (!object.has(relation)) {
                        object.set(relation, value.isNull() ? NullNode.instance : JSON.createObjectNode().set("id", value));
                    }
                } else {
                    toGraphQlShape(value);
                }
            }
        }
        return node;
    }

    // GraphQL tip ID je uvek string ("5"), a REST vraća broj (5)
    private static JsonNode normalizeIds(JsonNode node) {
        if (node.isArray()) {
            node.forEach(ApiEqualityTests::normalizeIds);
        } else if (node.isObject()) {
            ObjectNode object = (ObjectNode) node;
            if (object.has("id") && !object.get("id").isNull()) {
                object.put("id", object.get("id").asString());
            }
            object.forEach(ApiEqualityTests::normalizeIds);
        }
        return node;
    }
}