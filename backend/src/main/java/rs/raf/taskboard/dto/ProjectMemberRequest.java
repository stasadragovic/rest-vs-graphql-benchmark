package rs.raf.taskboard.dto;

import jakarta.validation.constraints.NotNull;
import rs.raf.taskboard.model.ProjectRole;

public record ProjectMemberRequest(@NotNull ProjectRole role) {
}
