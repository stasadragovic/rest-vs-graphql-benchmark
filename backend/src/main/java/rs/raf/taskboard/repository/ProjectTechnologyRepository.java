package rs.raf.taskboard.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import rs.raf.taskboard.model.ProjectTechnology;
import rs.raf.taskboard.model.ProjectTechnologyId;

import java.util.Collection;
import java.util.List;

// "IdProjectId" = polje projectId u složenom ključu id
public interface ProjectTechnologyRepository extends JpaRepository<ProjectTechnology, ProjectTechnologyId> {

    List<ProjectTechnology> findByIdProjectIdOrderByIdTechnologyIdAsc(Long projectId);

    List<ProjectTechnology> findByIdProjectIdInOrderByIdProjectIdAscIdTechnologyIdAsc(Collection<Long> projectIds);
}
