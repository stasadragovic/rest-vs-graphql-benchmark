package rs.raf.taskboard.controller.graphql;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.graphql.data.method.annotation.BatchMapping;
import org.springframework.stereotype.Controller;
import rs.raf.taskboard.dto.CommentDto;
import rs.raf.taskboard.dto.ProjectDto;
import rs.raf.taskboard.dto.ProjectMemberDto;
import rs.raf.taskboard.dto.ProjectTechnologyDto;
import rs.raf.taskboard.dto.TaskDto;
import rs.raf.taskboard.dto.TechnologyDto;
import rs.raf.taskboard.dto.UserDto;
import rs.raf.taskboard.service.CommentService;
import rs.raf.taskboard.service.ProjectMemberService;
import rs.raf.taskboard.service.ProjectService;
import rs.raf.taskboard.service.TaskService;
import rs.raf.taskboard.service.TechnologyService;
import rs.raf.taskboard.service.UserService;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

// Optimizovana varijanta: polje se razrešava jednim upitom za sve roditelje na istom nivou upita
@Controller
@ConditionalOnProperty(name = "taskboard.graphql.batching", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class BatchGraphQlResolver {

    private final ProjectService projectService;
    private final TaskService taskService;
    private final CommentService commentService;
    private final UserService userService;
    private final TechnologyService technologyService;
    private final ProjectMemberService projectMemberService;

    @BatchMapping(typeName = "Project")
    public List<UserDto> owner(List<ProjectDto> projects) {
        Map<Long, UserDto> users = userService.findByIds(projects.stream().map(ProjectDto::ownerId).distinct().toList());
        return projects.stream().map(p -> users.get(p.ownerId())).toList();
    }

    @BatchMapping(typeName = "Project")
    public List<List<TaskDto>> tasks(List<ProjectDto> projects) {
        Map<Long, List<TaskDto>> tasks = taskService.findByProjects(projects.stream().map(ProjectDto::id).toList());
        return projects.stream().map(p -> tasks.getOrDefault(p.id(), List.of())).toList();
    }

    @BatchMapping(typeName = "Task")
    public List<ProjectDto> project(List<TaskDto> tasks) {
        Map<Long, ProjectDto> projects = projectService.findByIds(tasks.stream().map(TaskDto::projectId).distinct().toList());
        return tasks.stream().map(t -> projects.get(t.projectId())).toList();
    }

    // Map umesto List jer lista ne sme da sadrži null; zadatak bez zaduženog korisnika nema ključ u mapi
    @BatchMapping(typeName = "Task")
    public Map<TaskDto, UserDto> assignee(List<TaskDto> tasks) {
        Map<Long, UserDto> users = userService.findByIds(
                tasks.stream().map(TaskDto::assigneeId).filter(Objects::nonNull).distinct().toList());
        return tasks.stream()
                .filter(t -> t.assigneeId() != null)
                .collect(Collectors.toMap(Function.identity(), t -> users.get(t.assigneeId())));
    }

    @BatchMapping(typeName = "Task")
    public List<List<CommentDto>> comments(List<TaskDto> tasks) {
        Map<Long, List<CommentDto>> comments = commentService.findByTasks(tasks.stream().map(TaskDto::id).toList());
        return tasks.stream().map(t -> comments.getOrDefault(t.id(), List.of())).toList();
    }

    @BatchMapping(typeName = "Comment")
    public List<TaskDto> task(List<CommentDto> comments) {
        Map<Long, TaskDto> tasks = taskService.findByIds(comments.stream().map(CommentDto::taskId).distinct().toList());
        return comments.stream().map(c -> tasks.get(c.taskId())).toList();
    }

    @BatchMapping(typeName = "Comment")
    public List<UserDto> author(List<CommentDto> comments) {
        Map<Long, UserDto> users = userService.findByIds(comments.stream().map(CommentDto::authorId).distinct().toList());
        return comments.stream().map(c -> users.get(c.authorId())).toList();
    }

    @BatchMapping(typeName = "User")
    public List<List<TaskDto>> assignedTasks(List<UserDto> users) {
        Map<Long, List<TaskDto>> tasks = taskService.findByAssignees(users.stream().map(UserDto::id).toList());
        return users.stream().map(u -> tasks.getOrDefault(u.id(), List.of())).toList();
    }

    @BatchMapping(typeName = "User")
    public List<List<ProjectDto>> ownedProjects(List<UserDto> users) {
        Map<Long, List<ProjectDto>> projects = projectService.findByOwners(users.stream().map(UserDto::id).toList());
        return users.stream().map(u -> projects.getOrDefault(u.id(), List.of())).toList();
    }

    @BatchMapping(typeName = "Project")
    public List<List<ProjectTechnologyDto>> technologies(List<ProjectDto> projects) {
        Map<Long, List<ProjectTechnologyDto>> technologies =
                technologyService.findByProjects(projects.stream().map(ProjectDto::id).toList());
        return projects.stream().map(p -> technologies.getOrDefault(p.id(), List.of())).toList();
    }

    @BatchMapping(typeName = "Project")
    public List<List<ProjectMemberDto>> members(List<ProjectDto> projects) {
        Map<Long, List<ProjectMemberDto>> members =
                projectMemberService.findByProjects(projects.stream().map(ProjectDto::id).toList());
        return projects.stream().map(p -> members.getOrDefault(p.id(), List.of())).toList();
    }

    @BatchMapping(typeName = "User")
    public List<List<ProjectMemberDto>> memberships(List<UserDto> users) {
        Map<Long, List<ProjectMemberDto>> memberships =
                projectMemberService.findByUsers(users.stream().map(UserDto::id).toList());
        return users.stream().map(u -> memberships.getOrDefault(u.id(), List.of())).toList();
    }

    // Isto ime metode za dva tipa ne može (List<A> i List<B> su za Javu isti tip), pa se polje zadaje sa field
    @BatchMapping(typeName = "ProjectTechnology", field = "technology")
    public List<TechnologyDto> projectTechnologyTechnology(List<ProjectTechnologyDto> projectTechnologies) {
        Map<Long, TechnologyDto> technologies = technologyService.findByIds(
                projectTechnologies.stream().map(ProjectTechnologyDto::technologyId).distinct().toList());
        return projectTechnologies.stream().map(pt -> technologies.get(pt.technologyId())).toList();
    }

    @BatchMapping(typeName = "ProjectTechnology", field = "project")
    public List<ProjectDto> projectTechnologyProject(List<ProjectTechnologyDto> projectTechnologies) {
        Map<Long, ProjectDto> projects = projectService.findByIds(
                projectTechnologies.stream().map(ProjectTechnologyDto::projectId).distinct().toList());
        return projectTechnologies.stream().map(pt -> projects.get(pt.projectId())).toList();
    }

    @BatchMapping(typeName = "ProjectMember", field = "user")
    public List<UserDto> memberUser(List<ProjectMemberDto> members) {
        Map<Long, UserDto> users = userService.findByIds(
                members.stream().map(ProjectMemberDto::userId).distinct().toList());
        return members.stream().map(m -> users.get(m.userId())).toList();
    }

    @BatchMapping(typeName = "ProjectMember", field = "project")
    public List<ProjectDto> memberProject(List<ProjectMemberDto> members) {
        Map<Long, ProjectDto> projects = projectService.findByIds(
                members.stream().map(ProjectMemberDto::projectId).distinct().toList());
        return members.stream().map(m -> projects.get(m.projectId())).toList();
    }
}
