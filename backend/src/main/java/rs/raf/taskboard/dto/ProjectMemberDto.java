package rs.raf.taskboard.dto;

import rs.raf.taskboard.model.ProjectMember;
import rs.raf.taskboard.model.ProjectRole;

import java.time.Instant;

public record ProjectMemberDto(Long projectId, Long userId, ProjectRole role, Instant joinedAt) {

    public static ProjectMemberDto from(ProjectMember member) {
        return new ProjectMemberDto(
                member.getId().getProjectId(),
                member.getId().getUserId(),
                member.getRole(),
                member.getJoinedAt());
    }
}
