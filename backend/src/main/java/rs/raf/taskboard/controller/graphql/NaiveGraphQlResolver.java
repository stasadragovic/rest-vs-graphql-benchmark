package rs.raf.taskboard.controller.graphql;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.graphql.data.method.annotation.SchemaMapping;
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

// Naivna varijanta: svako ugnežđeno polje se razrešava posebnim upitom za svaki objekat (N+1)
@Controller
@ConditionalOnProperty(name = "taskboard.graphql.batching", havingValue = "false")
@RequiredArgsConstructor
public class NaiveGraphQlResolver {

    private final ProjectService projectService;
    private final TaskService taskService;
    private final CommentService commentService;
    private final UserService userService;
    private final TechnologyService technologyService;
    private final ProjectMemberService projectMemberService;

    @SchemaMapping(typeName = "Project")
    public UserDto owner(ProjectDto project) {
        return userService.findById(project.ownerId()).orElseThrow();
    }

    @SchemaMapping(typeName = "Project")
    public List<TaskDto> tasks(ProjectDto project) {
        return taskService.findByProject(project.id());
    }

    @SchemaMapping(typeName = "Task")
    public ProjectDto project(TaskDto task) {
        return projectService.findById(task.projectId()).orElseThrow();
    }

    @SchemaMapping(typeName = "Task")
    public UserDto assignee(TaskDto task) {
        return task.assigneeId() != null ? userService.findById(task.assigneeId()).orElseThrow() : null;
    }

    @SchemaMapping(typeName = "Task")
    public List<CommentDto> comments(TaskDto task) {
        return commentService.findByTask(task.id());
    }

    @SchemaMapping(typeName = "Comment")
    public TaskDto task(CommentDto comment) {
        return taskService.findById(comment.taskId()).orElseThrow();
    }

    @SchemaMapping(typeName = "Comment")
    public UserDto author(CommentDto comment) {
        return userService.findById(comment.authorId()).orElseThrow();
    }

    @SchemaMapping(typeName = "User")
    public List<TaskDto> assignedTasks(UserDto user) {
        return taskService.findByAssignee(user.id());
    }

    @SchemaMapping(typeName = "User")
    public List<ProjectDto> ownedProjects(UserDto user) {
        return projectService.findByOwner(user.id());
    }

    @SchemaMapping(typeName = "Project")
    public List<ProjectTechnologyDto> technologies(ProjectDto project) {
        return technologyService.findByProject(project.id());
    }

    @SchemaMapping(typeName = "Project")
    public List<ProjectMemberDto> members(ProjectDto project) {
        return projectMemberService.findByProject(project.id());
    }

    @SchemaMapping(typeName = "User")
    public List<ProjectMemberDto> memberships(UserDto user) {
        return projectMemberService.findByUser(user.id());
    }

    // Polje "project" postoji na više tipova, pa je ime metode drugačije, a polje zadato sa field
    @SchemaMapping(typeName = "ProjectTechnology", field = "technology")
    public TechnologyDto projectTechnologyTechnology(ProjectTechnologyDto projectTechnology) {
        return technologyService.findById(projectTechnology.technologyId()).orElseThrow();
    }

    @SchemaMapping(typeName = "ProjectTechnology", field = "project")
    public ProjectDto projectTechnologyProject(ProjectTechnologyDto projectTechnology) {
        return projectService.findById(projectTechnology.projectId()).orElseThrow();
    }

    @SchemaMapping(typeName = "ProjectMember", field = "user")
    public UserDto memberUser(ProjectMemberDto member) {
        return userService.findById(member.userId()).orElseThrow();
    }

    @SchemaMapping(typeName = "ProjectMember", field = "project")
    public ProjectDto memberProject(ProjectMemberDto member) {
        return projectService.findById(member.projectId()).orElseThrow();
    }
}
