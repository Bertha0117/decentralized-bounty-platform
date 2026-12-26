ALTER TABLE task_transaction ADD COLUMN block_hash VARCHAR(66);
ALTER TABLE task_transaction ADD COLUMN expected_input TEXT;
ALTER TABLE task_transaction ADD COLUMN last_checked_at VARCHAR(40);
CREATE TABLE chain_sync_state (
 network_key VARCHAR(160) PRIMARY KEY, next_block BIGINT NOT NULL,
 last_block BIGINT, last_hash VARCHAR(66), observed_head BIGINT,
 last_success_at VARCHAR(40), last_error VARCHAR(100), updated_at VARCHAR(40) NOT NULL
);
CREATE TABLE chain_sync_anchor (
 network_key VARCHAR(160) NOT NULL, block_number BIGINT NOT NULL,
 block_hash VARCHAR(66) NOT NULL, PRIMARY KEY(network_key,block_number)
);
CREATE TABLE chain_event (
 id VARCHAR(36) PRIMARY KEY, network_key VARCHAR(160) NOT NULL,
 block_number BIGINT NOT NULL, block_hash VARCHAR(66) NOT NULL,
 block_time BIGINT NOT NULL, tx_hash VARCHAR(66) NOT NULL,
 tx_index BIGINT NOT NULL, log_index BIGINT NOT NULL,
 contract_address VARCHAR(42) NOT NULL, contract_name VARCHAR(40) NOT NULL,
 event_name VARCHAR(60) NOT NULL, actor VARCHAR(42) NOT NULL,
 recipient VARCHAR(42), chain_task_id VARCHAR(78), proposal_id VARCHAR(78),
 payload TEXT NOT NULL, canonical_flag INTEGER NOT NULL,
 CONSTRAINT uq_chain_log UNIQUE(network_key,tx_hash,log_index,block_hash)
);
CREATE INDEX idx_chain_event_order ON chain_event(network_key,canonical_flag,block_number,tx_index,log_index);
CREATE INDEX idx_chain_event_actor ON chain_event(network_key,actor);
CREATE INDEX idx_chain_event_proposal ON chain_event(network_key,proposal_id);
CREATE TABLE chain_transaction (
 id VARCHAR(36) PRIMARY KEY, network_key VARCHAR(160) NOT NULL,
 tx_hash VARCHAR(66) NOT NULL, block_number BIGINT NOT NULL,
 block_hash VARCHAR(66) NOT NULL, block_time BIGINT NOT NULL,
 from_address VARCHAR(42) NOT NULL, to_address VARCHAR(42),
 canonical_flag INTEGER NOT NULL,
 CONSTRAINT uq_chain_transaction UNIQUE(network_key,tx_hash,block_hash)
);
CREATE INDEX idx_chain_transaction_wallet ON chain_transaction(network_key,from_address,canonical_flag,block_number);
CREATE TABLE chain_task (
 network_key VARCHAR(160) NOT NULL, chain_task_id VARCHAR(78) NOT NULL,
 publisher VARCHAR(42) NOT NULL, metadata_id VARCHAR(66) NOT NULL,
 worker VARCHAR(42), status VARCHAR(20) NOT NULL,
 last_block BIGINT NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(network_key,chain_task_id),
 CONSTRAINT uq_chain_task_metadata UNIQUE(network_key,publisher,metadata_id)
);
CREATE TABLE chain_pair (
 network_key VARCHAR(160) NOT NULL, address VARCHAR(42) NOT NULL,
 token0 VARCHAR(42), token1 VARCHAR(42), creation_block BIGINT NOT NULL,
 PRIMARY KEY(network_key,address)
);
