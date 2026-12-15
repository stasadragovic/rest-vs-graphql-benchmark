package rs.raf.taskboard.service;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import rs.raf.taskboard.dto.ProjectTechnologyDto;
import rs.raf.taskboard.dto.ProjectTechnologyRequest;
import rs.raf.taskboard.dto.TechnologyDto;
import rs.raf.taskboard.exception.NotFoundException;
import rs.raf.taskboard.model.ProjectTechnology;
import rs.raf.taskboard.model.ProjectTechnologyId;
import rs.raf.taskboard.model.Technology;
import rs.raf.taskboard.repository.ProjectRepository;
import rs.raf.taskboard.repository.ProjectTechnologyRepository;
import rs.raf.taskboard.repository.TechnologyRepository;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@Validated
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class TechnologyService {

    private final TechnologyRepository technologyRepository;
    private final ProjectTechnologyRepository projectTechnologyRepository;
    private final ProjectRepository projectRepository;

    // ids == null znači „sve tehnologije“, kao UserService.findAll
    public List<TechnologyDto> findAll(Collection<Long> ids) {
        List<Technology> technologies = ids == null
                ? technologyRepository.findByOrderByIdAsc()
                : technologyRepository.findByIdInOrderByIdAsc(ids);
        return technologies.stream().map(TechnologyDto::from).toList();
    }

    public Optional<TechnologyDto> findById(Long id) {
        return technologyRepository.findById(id).map(TechnologyDto::from);
    }

    public Map<Long, TechnologyDto> findByIds(Collection<Long> ids) {
        return technologyRepository.findAllById(ids).stream()
                .map(TechnologyDto::from)
                .collect(Collectors.toMap(TechnologyDto::id, Function.identity()));
    }

    public List<ProjectTechnologyDto> findByProject(Long projectId) {
        return projectTechnologyRepository.findByIdProjectIdOrderByIdTechnologyIdAsc(projectId).stream()
                .map(ProjectTechnologyDto::from)
                .toList();
    }

    // Ravna lista za REST batch endpoint, sortirana po projektu pa po tehnologiji
    public List<ProjectTechnologyDto> findAllByProjects(Collection<Long> projectIds) {
        return projectTechnologyRepository.findByIdProjectIdInOrderByIdProjectIdAscIdTechnologyIdAsc(projectIds).stream()
                .map(ProjectTechnologyDto::from)
                .toList();
    }

    public Map<Long, List<ProjectTechnologyDto>> findByProjects(Collection<Long> projectIds) {
        return findAllByProjects(projectIds).stream()
                .collect(Collectors.groupingBy(ProjectTechnologyDto::projectId));
    }

    // Upsert: dodaje tehnologiju projektu ili menja njenu verziju
    @Transactional
    public ProjectTechnologyDto setTechnology(Long projectId, Long technologyId, @Valid ProjectTechnologyRequest request) {
        ProjectTechnology projectTechnology = projectTechnologyRepository
                .findById(new ProjectTechnologyId(projectId, technologyId))
                .orElseGet(() -> newProjectTechnology(projectId, technologyId));
        projectTechnology.setVersion(request.version());
        return ProjectTechnologyDto.from(projectTechnologyRepository.saveAndFlush(projectTechnology));
    }

    @Transactional
    public void removeTechnology(Long projectId, Long technologyId) {
        ProjectTechnology projectTechnology = projectTechnologyRepository
                .findById(new ProjectTechnologyId(projectId, technologyId))
                .orElseThrow(() -> new NotFoundException(
                        "Technology " + technologyId + " is not used in project " + projectId));
        projectTechnologyRepository.delete(projectTechnology);
    }

    private ProjectTechnology newProjectTechnology(Long projectId, Long technologyId) {
        ProjectTechnology projectTechnology = new ProjectTechnology();
        projectTechnology.setId(new ProjectTechnologyId(projectId, technologyId));
        projectTechnology.setProject(projectRepository.findById(projectId)
                .orElseThrow(() -> new NotFoundException("Project", projectId)));
        projectTechnology.setTechnology(technologyRepository.findById(technologyId)
                .orElseThrow(() -> new NotFoundException("Technology", technologyId)));
        return projectTechnology;
    }
}
