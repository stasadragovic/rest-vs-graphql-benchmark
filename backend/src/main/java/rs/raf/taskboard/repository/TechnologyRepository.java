package rs.raf.taskboard.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import rs.raf.taskboard.model.Technology;

import java.util.Collection;
import java.util.List;

public interface TechnologyRepository extends JpaRepository<Technology, Long> {

    List<Technology> findByOrderByIdAsc();

    List<Technology> findByIdInOrderByIdAsc(Collection<Long> ids);
}
