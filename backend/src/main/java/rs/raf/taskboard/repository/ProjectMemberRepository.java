package rs.raf.taskboard.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import rs.raf.taskboard.model.ProjectMember;
import rs.raf.taskboard.model.ProjectMemberId;

import java.util.Collection;
import java.util.List;

public interface ProjectMemberRepository extends JpaRepository<ProjectMember, ProjectMemberId> {

    List<ProjectMember> findByIdProjectIdOrderByIdUserIdAsc(Long projectId);

    List<ProjectMember> findByIdProjectIdInOrderByIdProjectIdAscIdUserIdAsc(Collection<Long> projectIds);

    List<ProjectMember> findByIdUserIdOrderByIdProjectIdAsc(Long userId);

    List<ProjectMember> findByIdUserIdInOrderByIdUserIdAscIdProjectIdAsc(Collection<Long> userIds);
}
