CREATE TABLE app_user (
 id VARCHAR(36) PRIMARY KEY, wallet_address VARCHAR(42) NOT NULL UNIQUE,
 nickname VARCHAR(32) NOT NULL, avatar_file_id VARCHAR(36), bio VARCHAR(500) NOT NULL,
 created_at VARCHAR(40) NOT NULL
);
CREATE TABLE auth_challenge (
 id VARCHAR(36) PRIMARY KEY, wallet_address VARCHAR(42) NOT NULL,
 chain_id VARCHAR(78) NOT NULL, origin VARCHAR(255) NOT NULL,
 nonce VARCHAR(64) NOT NULL UNIQUE, message TEXT NOT NULL,
 expires_at VARCHAR(40) NOT NULL, used_flag INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE file_info (
 id VARCHAR(36) PRIMARY KEY, owner_address VARCHAR(42) NOT NULL,
 original_name VARCHAR(255) NOT NULL, content_type VARCHAR(100) NOT NULL,
 size_bytes BIGINT NOT NULL, sha256 VARCHAR(66) NOT NULL, created_at VARCHAR(40) NOT NULL
);
CREATE INDEX idx_file_owner ON file_info(owner_address);
CREATE TABLE task_info (
 id VARCHAR(36) PRIMARY KEY, network_key VARCHAR(160) NOT NULL,
 chain_id VARCHAR(78) NOT NULL, escrow_address VARCHAR(42) NOT NULL,
 metadata_id VARCHAR(66) NOT NULL, chain_task_id VARCHAR(78),
 publisher VARCHAR(42) NOT NULL, worker VARCHAR(42),
 title VARCHAR(100) NOT NULL, category VARCHAR(30) NOT NULL,
 record_status VARCHAR(20) NOT NULL, chain_status VARCHAR(20),
 sync_status VARCHAR(20) NOT NULL, version INTEGER NOT NULL,
 ever_published INTEGER NOT NULL DEFAULT 0,
 payload TEXT NOT NULL, created_at VARCHAR(40) NOT NULL, updated_at VARCHAR(40) NOT NULL,
 CONSTRAINT uq_task_metadata UNIQUE(network_key,escrow_address,publisher,metadata_id),
 CONSTRAINT uq_task_chain UNIQUE(network_key,escrow_address,chain_task_id)
);
CREATE INDEX idx_task_list ON task_info(network_key,record_status,created_at);
CREATE INDEX idx_task_publisher ON task_info(publisher);
CREATE INDEX idx_task_worker ON task_info(worker);
CREATE TABLE task_snapshot (
 id VARCHAR(36) PRIMARY KEY, task_id VARCHAR(36) NOT NULL,
 kind VARCHAR(20) NOT NULL, author VARCHAR(42) NOT NULL,
 digest VARCHAR(66) NOT NULL, payload TEXT NOT NULL,
 confirmation_status VARCHAR(20) NOT NULL, tx_hash VARCHAR(66), created_at VARCHAR(40) NOT NULL,
 CONSTRAINT fk_snapshot_task FOREIGN KEY(task_id) REFERENCES task_info(id)
);
CREATE INDEX idx_snapshot_task ON task_snapshot(task_id,kind,created_at);
CREATE TABLE file_link (
 file_id VARCHAR(36) NOT NULL, task_id VARCHAR(36) NOT NULL,
 kind VARCHAR(20) NOT NULL, record_id VARCHAR(36) NOT NULL,
 PRIMARY KEY(file_id,kind,record_id),
 CONSTRAINT fk_link_file FOREIGN KEY(file_id) REFERENCES file_info(id),
 CONSTRAINT fk_link_task FOREIGN KEY(task_id) REFERENCES task_info(id)
);
CREATE TABLE task_transaction (
 id VARCHAR(36) PRIMARY KEY, network_key VARCHAR(160) NOT NULL,
 task_id VARCHAR(36) NOT NULL, action VARCHAR(30) NOT NULL,
 tx_hash VARCHAR(66) NOT NULL, snapshot_id VARCHAR(36), registered_by VARCHAR(42) NOT NULL,
 status VARCHAR(20) NOT NULL, block_number VARCHAR(78), confirmations INTEGER NOT NULL DEFAULT 0,
 failure_reason VARCHAR(255), created_at VARCHAR(40) NOT NULL,
 CONSTRAINT uq_transaction UNIQUE(network_key,tx_hash),
 CONSTRAINT fk_transaction_task FOREIGN KEY(task_id) REFERENCES task_info(id)
);
CREATE INDEX idx_transaction_task ON task_transaction(task_id,status);
