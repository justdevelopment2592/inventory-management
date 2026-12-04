package io.gatehouse.inventory.repo;

import io.gatehouse.inventory.domain.CountSessionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface CountSessionRepository extends JpaRepository<CountSessionEntity, String> {
    List<CountSessionEntity> findAllByOrderByCountDateDescCreatedAtDesc();
}
