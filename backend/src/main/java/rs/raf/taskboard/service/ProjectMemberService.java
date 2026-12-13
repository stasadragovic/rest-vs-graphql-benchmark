package rs.raf.taskboard.service;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import rs.raf.taskboard.dto.ProjectMemberDto;
import rs.raf.taskboard.dto.ProjectMemberRequest;
import rs.raf.taskboard.exception.BusinessRuleException;
import rs.raf.taskboard.exception.NotFoundException;
import rs.raf.taskboard.model.Project;
import rs.raf.taskboard.model.ProjectMember;
import rs.raf.taskboard.model.ProjectMemberId;
import rs.raf.taskboard.model.ProjectRole;
import rs.raf.taskboard.repository.ProjectMemberRepository;
import rs.raf.taskboard.repository.ProjectRepository;
import rs.raf.taskboard.repository.TaskRepository;
import rs.raf.taskboard.repository.UserRepository;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@Validated
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class ProjectMemberService {

    private final ProjectMemberRepository projectMemberRepository;
    private final ProjectRepository projectRepository;
    private final UserRepository userRepository;
    private final TaskRepository taskRepository;

    public List<ProjectMemberDto> findByProject(Long projectId) {
        return projectMemberRepository.findByIdProjectIdOrderByIdUserIdAsc(projectId).stream()
                .map(ProjectMemberDto::from)
                .toList();
    }

    public Map<Long, List<ProjectMemberDto>> findByProjects(Collection<Long> projectIds) {
        return projectMemberRepository.findByIdProjectIdInOrderByIdProjectIdAscIdUserIdAsc(projectIds).stream()
                .map(ProjectMemberDto::from)
                .collect(Collectors.groupingBy(ProjectMemberDto::projectId));
    }

    public List<ProjectMemberDto> findByUser(Long userId) {
        return projectMemberRepository.findByIdUserIdOrderByIdProjectIdAsc(userId).stream()
                .map(ProjectMemberDto::from)
                .toList();
    }

    public Map<Long, List<ProjectMemberDto>> findByUsers(Collection<Long> userIds) {
        return projectMemberRepository.findByIdUserIdInOrderByIdUserIdAscIdProjectIdAsc(userIds).stream()
                .map(ProjectMemberDto::from)
                .collect(Collectors.groupingBy(ProjectMemberDto::userId));
    }

    // Upsert: dodaje člana ili mu menja ulogu; vlasnik uvek ostaje MANAGER
    @Transactional
    public ProjectMemberDto setMember(Long projectId, Long userId, @Valid ProjectMemberRequest request) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new NotFoundException("Project", projectId));
        if (isOwner(project, userId) && request.role() != ProjectRole.MANAGER) {
            throw new BusinessRuleException("The role of the project owner cannot be changed");
        }
        ProjectMember member = projectMemberRepository.findById(new ProjectMemberId(projectId, userId))
                .orElseGet(() -> new ProjectMember(project, userRepository.findById(userId)
                        .orElseThrow(() -> new NotFoundException("User", userId)), request.role()));
        member.setRole(request.role());
        // flush odmah, da @CreationTimestamp postavi joinedAt pre pravljenja DTO-a
        return ProjectMemberDto.from(projectMemberRepository.saveAndFlush(member));
    }

    @Transactional
    public void removeMember(Long projectId, Long userId) {
        ProjectMember member = projectMemberRepository.findById(new ProjectMemberId(projectId, userId))
                .orElseThrow(() -> new NotFoundException(
                        "User " + userId + " is not a member of project " + projectId));
        if (isOwner(member.getProject(), userId)) {
            throw new BusinessRuleException("The project owner cannot be removed from the project");
        }
        if (taskRepository.existsByProjectIdAndAssigneeId(projectId, userId)) {
            throw new BusinessRuleException(
                    "User " + userId + " has assigned tasks in project " + projectId + " and cannot be removed");
        }
        projectMemberRepository.delete(member);
    }

    // getOwner().getId() ne učitava korisnika – id je već u proxy objektu
    private static boolean isOwner(Project project, Long userId) {
        return project.getOwner().getId().equals(userId);
    }
}
