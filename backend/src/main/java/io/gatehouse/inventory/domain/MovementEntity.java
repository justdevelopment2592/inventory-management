package io.gatehouse.inventory.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "movements")
public class MovementEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "movement_date", nullable = false)
    private LocalDate movementDate;

    @Column(name = "product_id", nullable = false, length = 36)
    private String productId;

    @Column(nullable = false, length = 16)
    private String type; // "in", "out", "adj"

    @Column(nullable = false)
    private int qty; // positive for in/out, signed (+/-) for adj

    @Column(name = "ref_type", nullable = false, length = 100)
    private String refType;

    @Column(name = "ref_no", nullable = false, length = 120)
    private String refNo;

    @Column
    private String party;

    @Column(length = 500)
    private String note;

    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public LocalDate getMovementDate() { return movementDate; }
    public void setMovementDate(LocalDate movementDate) { this.movementDate = movementDate; }
    public String getProductId() { return productId; }
    public void setProductId(String productId) { this.productId = productId; }
    public String getType() { return type; }
    public void setType(String type) { this.type = type; }
    public int getQty() { return qty; }
    public void setQty(int qty) { this.qty = qty; }
    public String getRefType() { return refType; }
    public void setRefType(String refType) { this.refType = refType; }
    public String getRefNo() { return refNo; }
    public void setRefNo(String refNo) { this.refNo = refNo; }
    public String getParty() { return party; }
    public void setParty(String party) { this.party = party; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
