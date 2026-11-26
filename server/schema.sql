CREATE DATABASE IF NOT EXISTS helpbot_billing;
USE helpbot_billing;

CREATE TABLE IF NOT EXISTS clients (
    id INT AUTO_INCREMENT PRIMARY KEY,
    company_name VARCHAR(255) NOT NULL,
    token VARCHAR(255) UNIQUE NOT NULL,
    status ENUM('active', 'suspended') DEFAULT 'active',
    monthly_limit INT DEFAULT 500000,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS token_usage (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_id INT NOT NULL,
    prompt_tokens INT NOT NULL,
    completion_tokens INT NOT NULL,
    total_tokens INT NOT NULL,
    cost DECIMAL(10, 6) NOT NULL,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

INSERT INTO clients (company_name, token, monthly_limit)
VALUES ('Test Company', 'hb_demo_token_change_me', 1000000)
ON DUPLICATE KEY UPDATE company_name='Test Company';

CREATE TABLE IF NOT EXISTS client_forms (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_id INT NOT NULL,
    form_name VARCHAR(255) NOT NULL,
    form_url VARCHAR(500) NOT NULL,
    schema_json LONGTEXT NOT NULL,
    source_html MEDIUMTEXT NULL,
    description_text TEXT NOT NULL,
    embedding LONGTEXT NOT NULL,
    schema_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY unique_form_per_client (client_id, form_url),
    INDEX idx_client (client_id),
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_sessions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_id INT NOT NULL,
    form_type VARCHAR(100),
    form_url VARCHAR(500),
    status ENUM('active', 'closed') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    INDEX idx_client_session (client_id, updated_at)
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    session_id INT NOT NULL,
    role ENUM('user', 'assistant', 'system') NOT NULL,
    message_text LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE,
    INDEX idx_session_created (session_id, created_at)
);

CREATE TABLE IF NOT EXISTS decision_cases (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_id INT NOT NULL,
    session_id INT NOT NULL,
    form_type VARCHAR(100),
    form_url VARCHAR(500),
    context_json LONGTEXT NOT NULL,
    context_hash VARCHAR(64) NOT NULL,
    selected_action VARCHAR(255) NOT NULL,
    action_label VARCHAR(255),
    summary_text TEXT NOT NULL,
    embedding LONGTEXT,
    outcome VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE,
    INDEX idx_client_form (client_id, form_type),
    INDEX idx_context_hash (context_hash),
    INDEX idx_created_at (created_at)
);

SET @src_html_col = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'client_forms'
      AND COLUMN_NAME = 'source_html');
SET @src_html_sql = IF(@src_html_col = 0,
    'ALTER TABLE client_forms ADD COLUMN source_html MEDIUMTEXT NULL AFTER schema_json',
    'SELECT 1 AS ok');
PREPARE stmt_alt FROM @src_html_sql;
EXECUTE stmt_alt;
DEALLOCATE PREPARE stmt_alt;

CREATE TABLE IF NOT EXISTS nc_cases (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    client_id        INT NOT NULL,
    form_id          INT NULL,
    form_url         VARCHAR(500) NULL,
    form_name        VARCHAR(255) NULL,
    case_data        MEDIUMTEXT NOT NULL,
    description_text MEDIUMTEXT NULL,
    embedding        MEDIUMTEXT NULL,
    source           VARCHAR(30) NULL DEFAULT 'extension',
    created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_cases_client (client_id, created_at),
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learning_sessions (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    client_id  INT NOT NULL,
    form_type  VARCHAR(255) NULL,
    form_url   VARCHAR(500) NULL,
    status     VARCHAR(20) NOT NULL DEFAULT 'open',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    closed_at  TIMESTAMP NULL,

    INDEX idx_learn_sessions_client (client_id, created_at),
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learning_messages (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    session_id   INT NOT NULL,
    role         VARCHAR(20) NOT NULL,
    message_text MEDIUMTEXT NULL,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_learn_messages_session (session_id, created_at),
    FOREIGN KEY (session_id) REFERENCES learning_sessions(id) ON DELETE CASCADE
);