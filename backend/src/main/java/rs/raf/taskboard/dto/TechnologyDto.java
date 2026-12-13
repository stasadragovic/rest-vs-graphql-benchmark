package rs.raf.taskboard.dto;

import rs.raf.taskboard.model.Technology;
import rs.raf.taskboard.model.TechnologyType;

public record TechnologyDto(Long id, String name, TechnologyType type) {

    public static TechnologyDto from(Technology technology) {
        return new TechnologyDto(technology.getId(), technology.getName(), technology.getType());
    }
}
