package rs.raf.taskboard.dto;

import rs.raf.taskboard.model.ProjectTechnology;


public record ProjectTechnologyDto(Long projectId, Long technologyId, String version) {

    public static ProjectTechnologyDto from(ProjectTechnology projectTechnology) {
        return new ProjectTechnologyDto(
                projectTechnology.getId().getProjectId(),
                projectTechnology.getId().getTechnologyId(),
                projectTechnology.getVersion());
    }
}
