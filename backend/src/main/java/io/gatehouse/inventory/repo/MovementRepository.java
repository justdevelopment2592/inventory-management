package io.gatehouse.inventory.repo;

import io.gatehouse.inventory.domain.MovementEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface MovementRepository extends JpaRepository<MovementEntity, String> {
    boolean existsByTypeAndRefTypeIgnoreCaseAndRefNoIgnoreCaseAndPartyIgnoreCase(
            String type, String refType, String refNo, String party
    );
    List<MovementEntity> findAllByOrderByMovementDateAscCreatedAtAsc();
    List<MovementEntity> findByTypeOrderByMovementDateDescCreatedAtDesc(String type);
}
