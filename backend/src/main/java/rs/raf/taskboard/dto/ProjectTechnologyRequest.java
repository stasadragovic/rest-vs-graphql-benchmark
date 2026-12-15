package rs.raf.taskboard.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ProjectTechnologyRequest(@NotBlank @Size(max = 30) String version) {
}
