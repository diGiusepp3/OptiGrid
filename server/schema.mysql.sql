-- MySQL 8.0.13+: TEXT/LONGTEXT defaults are expressions in this version range.
-- Company ownership is cascaded; job-owned records cascade with the job; optional resource refs restrict deletion.
-- Composite tenant keys prevent a row from referencing another company's job or resource.
    CREATE TABLE IF NOT EXISTS companies (
      id VARCHAR(191) PRIMARY KEY,
      name LONGTEXT NOT NULL,
      sector LONGTEXT NOT NULL,
      max_indoor_units INT NOT NULL DEFAULT 2,
      is_demo INT NOT NULL DEFAULT 0,
      timezone LONGTEXT NOT NULL DEFAULT ('Europe/Brussels'),
      onboarding_completed INT NOT NULL DEFAULT 0,
      onboarding_step INT NOT NULL DEFAULT 0,
      contact_email VARCHAR(320) NOT NULL DEFAULT '',
      tenant_slug VARCHAR(191) NOT NULL DEFAULT '',
      access_token_hash VARCHAR(128) NOT NULL DEFAULT '',
      status VARCHAR(64) NOT NULL DEFAULT 'actief',
      created_at LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS warehouses (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      name LONGTEXT NOT NULL,
      address LONGTEXT NOT NULL DEFAULT (''),
      postal_code LONGTEXT NOT NULL DEFAULT (''),
      city LONGTEXT NOT NULL DEFAULT (''),
      opening_hours LONGTEXT NOT NULL DEFAULT ('07:00 - 17:30'),
      logistics_notes LONGTEXT NOT NULL DEFAULT (''),
      available_materials_json LONGTEXT NOT NULL DEFAULT ('[]'),
      validation_status LONGTEXT NOT NULL DEFAULT ('gevalideerd'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      updated_at LONGTEXT NOT NULL,
      UNIQUE KEY uq_warehouses_company_id (company_id, id),
      CONSTRAINT fk_warehouses_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS technicians (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      name LONGTEXT NOT NULL,
      calendar_color CHAR(7) NOT NULL DEFAULT '#22C55E',
      employment_type LONGTEXT NOT NULL DEFAULT ('werknemer'),
      main_warehouse_id VARCHAR(191),
      alternative_warehouse_ids_json LONGTEXT NOT NULL DEFAULT ('[]'),
      start_location LONGTEXT NOT NULL DEFAULT (''),
      working_hours_json LONGTEXT NOT NULL,
      availability_notes LONGTEXT NOT NULL DEFAULT (''),
      unavailable_dates_json LONGTEXT NOT NULL DEFAULT ('[]'),
      skills_json LONGTEXT NOT NULL DEFAULT ('[]'),
      supported_brands_json LONGTEXT NOT NULL DEFAULT ('[]'),
      supported_install_types_json LONGTEXT NOT NULL DEFAULT ('[]'),
      has_driving_license INT,
      can_work_independently INT,
      can_work_at_height INT,
      can_act_as_helper INT,
      can_lead_team INT,
      can_join_dynamic_teams INT,
      daily_capacity_hours DOUBLE,
      experience_years DOUBLE,
      operational_restrictions LONGTEXT NOT NULL DEFAULT (''),
      notes LONGTEXT NOT NULL DEFAULT (''),
      validation_status LONGTEXT NOT NULL DEFAULT ('onbekend'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      updated_at LONGTEXT NOT NULL,
      UNIQUE KEY uq_technicians_company_id (company_id, id),
      CONSTRAINT fk_technicians_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_technicians_main_warehouse_id FOREIGN KEY (company_id, main_warehouse_id) REFERENCES warehouses (company_id, id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS teams (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      name LONGTEXT NOT NULL,
      team_type LONGTEXT NOT NULL DEFAULT ('vast'),
      member_ids_json LONGTEXT NOT NULL DEFAULT ('[]'),
      lead_technician_id VARCHAR(191),
      base_warehouse_id VARCHAR(191),
      notes LONGTEXT NOT NULL DEFAULT (''),
      validation_status LONGTEXT NOT NULL DEFAULT ('gevalideerd'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      UNIQUE KEY uq_teams_company_id (company_id, id),
      CONSTRAINT fk_teams_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_teams_lead_technician_id FOREIGN KEY (company_id, lead_technician_id) REFERENCES technicians (company_id, id) ON DELETE RESTRICT,
      CONSTRAINT fk_teams_base_warehouse_id FOREIGN KEY (company_id, base_warehouse_id) REFERENCES warehouses (company_id, id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS devices (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      brand LONGTEXT NOT NULL,
      model LONGTEXT NOT NULL,
      product_category LONGTEXT NOT NULL DEFAULT ('Airco'),
      unit_type LONGTEXT NOT NULL DEFAULT ('binnenunit'),
      split_type LONGTEXT NOT NULL DEFAULT ('onbekend'),
      capacity_kw DOUBLE,
      dimensions LONGTEXT NOT NULL DEFAULT (''),
      weight_kg DOUBLE,
      compatible_devices_json LONGTEXT NOT NULL DEFAULT ('[]'),
      installation_requirements_json LONGTEXT NOT NULL DEFAULT ('[]'),
      required_skills_json LONGTEXT NOT NULL DEFAULT ('[]'),
      technical_docs_json LONGTEXT NOT NULL DEFAULT ('[]'),
      installation_complexity LONGTEXT NOT NULL DEFAULT ('onbekend'),
      historical_duration_minutes INT,
      validation_status LONGTEXT NOT NULL DEFAULT ('onbekend'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      updated_at LONGTEXT NOT NULL,
      CONSTRAINT fk_devices_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS vehicles (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      name LONGTEXT NOT NULL,
      license_plate LONGTEXT NOT NULL DEFAULT (''),
      vehicle_type LONGTEXT NOT NULL DEFAULT ('Bestelwagen'),
      home_warehouse_id VARCHAR(191),
      assigned_technician_id VARCHAR(191),
      has_ladder_rack INT NOT NULL DEFAULT 0,
      payload_kg DOUBLE,
      status LONGTEXT NOT NULL DEFAULT ('beschikbaar'),
      notes LONGTEXT NOT NULL DEFAULT (''),
      validation_status LONGTEXT NOT NULL DEFAULT ('gevalideerd'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      CONSTRAINT fk_vehicles_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_vehicles_home_warehouse_id FOREIGN KEY (company_id, home_warehouse_id) REFERENCES warehouses (company_id, id) ON DELETE RESTRICT,
      CONSTRAINT fk_vehicles_assigned_technician_id FOREIGN KEY (company_id, assigned_technician_id) REFERENCES technicians (company_id, id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS tools (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      name LONGTEXT NOT NULL,
      category LONGTEXT NOT NULL DEFAULT ('Algemeen'),
      serial_number LONGTEXT NOT NULL DEFAULT (''),
      warehouse_id VARCHAR(191),
      requires_certification INT NOT NULL DEFAULT 0,
      status LONGTEXT NOT NULL DEFAULT ('beschikbaar'),
      notes LONGTEXT NOT NULL DEFAULT (''),
      validation_status LONGTEXT NOT NULL DEFAULT ('gevalideerd'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      CONSTRAINT fk_tools_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_tools_warehouse_id FOREIGN KEY (company_id, warehouse_id) REFERENCES warehouses (company_id, id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS jobs (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      reference_code LONGTEXT NOT NULL,
      customer_name LONGTEXT NOT NULL,
      customer_email LONGTEXT NOT NULL DEFAULT (''),
      customer_phone LONGTEXT NOT NULL DEFAULT (''),
      whatsapp_consent TINYINT NOT NULL DEFAULT 0,
      whatsapp_consent_updated_at LONGTEXT,
      whatsapp_consent_updated_by LONGTEXT,
      installation_address LONGTEXT NOT NULL DEFAULT (''),
      postal_code LONGTEXT NOT NULL DEFAULT (''),
      city LONGTEXT NOT NULL DEFAULT (''),
      description LONGTEXT NOT NULL DEFAULT (''),
      products_json LONGTEXT NOT NULL DEFAULT ('[]'),
      indoor_unit_count INT,
      outdoor_unit_count INT,
      technical_requirements_json LONGTEXT NOT NULL DEFAULT ('[]'),
      required_skills_json LONGTEXT NOT NULL DEFAULT ('[]'),
      required_resources_json LONGTEXT NOT NULL DEFAULT ('[]'),
      estimated_duration_minutes INT,
      suggested_team_size INT,
      customer_preferences LONGTEXT NOT NULL DEFAULT (''),
      advisor_name LONGTEXT NOT NULL DEFAULT (''),
      planning_status LONGTEXT NOT NULL DEFAULT ('ongepland'),
      workflow_status VARCHAR(32) NOT NULL DEFAULT 'nieuw_binnengekomen',
      workflow_version INT NOT NULL DEFAULT 1,
      ai_analysis_json LONGTEXT,
      ai_analysis_validated INT NOT NULL DEFAULT 0,
      priority LONGTEXT NOT NULL DEFAULT ('normaal'),
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      archived INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      updated_at LONGTEXT NOT NULL,
      UNIQUE KEY uq_jobs_company_id (company_id, id),
      CONSTRAINT fk_jobs_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS job_photos (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      filename LONGTEXT NOT NULL,
      mime_type LONGTEXT NOT NULL,
      file_hash LONGTEXT NOT NULL,
      data_url LONGTEXT NOT NULL,
      analysis_json LONGTEXT,
      analysis_source LONGTEXT,
      validated INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      KEY idx_job_photos_job_id (job_id),
      CONSTRAINT fk_job_photos_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_job_photos_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS won_offer_intake_keys (
      company_id VARCHAR(191) NOT NULL,
      offer_hash VARCHAR(64) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      created_at LONGTEXT NOT NULL,
      PRIMARY KEY (company_id, offer_hash),
      CONSTRAINT fk_won_offer_intake_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_won_offer_intake_job FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS planner_company_locks (
      company_id VARCHAR(191) PRIMARY KEY,
      active_job_id VARCHAR(191),
      lock_token VARCHAR(64),
      locked_at LONGTEXT,
      paused TINYINT NOT NULL DEFAULT 0,
      CONSTRAINT fk_planner_company_lock_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS job_documents (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      filename LONGTEXT NOT NULL,
      doc_type LONGTEXT NOT NULL DEFAULT ('overig'),
      file_hash LONGTEXT NOT NULL,
      mime_type LONGTEXT NOT NULL DEFAULT ('text/plain'),
      file_data_url LONGTEXT NOT NULL DEFAULT (''),
      content_text LONGTEXT NOT NULL DEFAULT (''),
      extracted_json LONGTEXT,
      created_at LONGTEXT NOT NULL,
      KEY idx_job_documents_job_id (job_id),
      CONSTRAINT fk_job_documents_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_job_documents_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS job_communications (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      channel LONGTEXT NOT NULL DEFAULT ('intern'),
      sender LONGTEXT NOT NULL,
      message LONGTEXT NOT NULL,
      direction LONGTEXT NOT NULL DEFAULT ('notitie'),
      created_at LONGTEXT NOT NULL,
      KEY idx_job_communications_job_id (job_id),
      CONSTRAINT fk_job_communications_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_job_communications_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS appointments (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      title LONGTEXT NOT NULL,
      start_iso LONGTEXT NOT NULL,
      end_iso LONGTEXT NOT NULL,
      technician_ids_json LONGTEXT NOT NULL DEFAULT ('[]'),
      team_id VARCHAR(191),
      warehouse_id VARCHAR(191),
      status LONGTEXT NOT NULL DEFAULT ('voorstel'),
      idempotency_key VARCHAR(191),
      is_simulation INT NOT NULL DEFAULT 0,
      assumptions_json LONGTEXT NOT NULL DEFAULT ('[]'),
      notes LONGTEXT NOT NULL DEFAULT (''),
      created_by LONGTEXT NOT NULL DEFAULT ('OptiGrid Planner'),
      created_at LONGTEXT NOT NULL,
      updated_at LONGTEXT NOT NULL,
      KEY idx_appointments_job_id (job_id),
      CONSTRAINT fk_appointments_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_appointments_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
      CONSTRAINT fk_appointments_team_id FOREIGN KEY (company_id, team_id) REFERENCES teams (company_id, id) ON DELETE RESTRICT,
      CONSTRAINT fk_appointments_warehouse_id FOREIGN KEY (company_id, warehouse_id) REFERENCES warehouses (company_id, id) ON DELETE RESTRICT,
      UNIQUE KEY uq_appointments_idempotency (company_id, idempotency_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS workflow_advice (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      version INT NOT NULL,
      run_id VARCHAR(191) NOT NULL,
      status VARCHAR(24) NOT NULL,
      summary_text LONGTEXT NOT NULL,
      advice_json LONGTEXT NOT NULL,
      decided_by VARCHAR(191),
      decided_at VARCHAR(40),
      created_at VARCHAR(40) NOT NULL,
      UNIQUE KEY uq_workflow_advice_job_version (company_id, job_id, version),
      KEY idx_workflow_advice_job (company_id, job_id, created_at),
      CONSTRAINT fk_workflow_advice_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_workflow_advice_job FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS booking_links (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      advice_id VARCHAR(191) NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at VARCHAR(40) NOT NULL,
      revoked_at VARCHAR(40),
      used_at VARCHAR(40),
      created_by VARCHAR(191) NOT NULL,
      created_at VARCHAR(40) NOT NULL,
      KEY idx_booking_links_job (company_id, job_id),
      CONSTRAINT fk_booking_links_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_booking_links_job FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
      CONSTRAINT fk_booking_links_advice FOREIGN KEY (advice_id) REFERENCES workflow_advice (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS workflow_events (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      run_id VARCHAR(191),
      event_type VARCHAR(64) NOT NULL,
      status VARCHAR(32) NOT NULL,
      summary_text LONGTEXT NOT NULL,
      evidence_json LONGTEXT NOT NULL,
      created_at VARCHAR(40) NOT NULL,
      KEY idx_workflow_events_job (company_id, job_id, created_at),
      CONSTRAINT fk_workflow_events_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_workflow_events_job FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS ai_questions (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191),
      question LONGTEXT NOT NULL,
      reason LONGTEXT NOT NULL DEFAULT (''),
      suggested_answer LONGTEXT NOT NULL DEFAULT (''),
      answer LONGTEXT NOT NULL DEFAULT (''),
      scope LONGTEXT NOT NULL DEFAULT ('opdracht'),
      target_ref LONGTEXT NOT NULL DEFAULT (''),
      status LONGTEXT NOT NULL DEFAULT ('open'),
      photo_ids_json LONGTEXT NOT NULL DEFAULT ('[]'),
      created_at LONGTEXT NOT NULL,
      answered_at LONGTEXT,
      KEY idx_ai_questions_job_id (job_id),
      CONSTRAINT fk_ai_questions_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_ai_questions_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS knowledge_items (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      scope LONGTEXT NOT NULL,
      category LONGTEXT NOT NULL,
      title LONGTEXT NOT NULL,
      structured_rule_json LONGTEXT NOT NULL DEFAULT ('{}'),
      answer_text LONGTEXT NOT NULL,
      source LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      source_ref LONGTEXT NOT NULL DEFAULT (''),
      status LONGTEXT NOT NULL DEFAULT ('actief'),
      usage_count INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      updated_at LONGTEXT NOT NULL,
      CONSTRAINT fk_knowledge_items_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS business_rules (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      category LONGTEXT NOT NULL,
      rule_key LONGTEXT NOT NULL,
      label LONGTEXT NOT NULL,
      description LONGTEXT NOT NULL DEFAULT (''),
      rule_type LONGTEXT NOT NULL,
      value_json LONGTEXT NOT NULL,
      enabled INT NOT NULL DEFAULT 1,
      updated_at LONGTEXT NOT NULL,
      CONSTRAINT fk_business_rules_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS exceptions (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      title LONGTEXT NOT NULL,
      reasons_json LONGTEXT NOT NULL DEFAULT ('[]'),
      severity LONGTEXT NOT NULL DEFAULT ('hoog'),
      status LONGTEXT NOT NULL DEFAULT ('open'),
      resolution_notes LONGTEXT NOT NULL DEFAULT (''),
      created_at LONGTEXT NOT NULL,
      resolved_at LONGTEXT,
      KEY idx_exceptions_job_id (job_id),
      CONSTRAINT fk_exceptions_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_exceptions_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS planning_runs (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      trigger_source LONGTEXT NOT NULL DEFAULT ('handmatig'),
      status LONGTEXT NOT NULL,
      workflow_steps_json LONGTEXT NOT NULL DEFAULT ('[]'),
      candidates_json LONGTEXT NOT NULL DEFAULT ('[]'),
      team_combinations_json LONGTEXT NOT NULL DEFAULT ('[]'),
      events_json LONGTEXT NOT NULL DEFAULT ('[]'),
      proposals_json LONGTEXT NOT NULL DEFAULT ('[]'),
      summary_text LONGTEXT NOT NULL DEFAULT (''),
      started_at LONGTEXT NOT NULL,
      completed_at LONGTEXT,
      KEY idx_planning_runs_job_id (job_id),
      CONSTRAINT fk_planning_runs_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_planning_runs_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS ai_cache (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      cache_type LONGTEXT NOT NULL,
      content_hash LONGTEXT NOT NULL,
      model LONGTEXT NOT NULL,
      result_json LONGTEXT NOT NULL,
      hit_count INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      CONSTRAINT fk_ai_cache_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191),
      operation LONGTEXT NOT NULL,
      model LONGTEXT NOT NULL,
      source_type LONGTEXT NOT NULL,
      input_tokens INT NOT NULL DEFAULT 0,
      output_tokens INT NOT NULL DEFAULT 0,
      estimated_cost_eur DOUBLE NULL DEFAULT NULL,
      cached INT NOT NULL DEFAULT 0,
      duration_ms INT NOT NULL DEFAULT 0,
      created_at LONGTEXT NOT NULL,
      KEY idx_ai_usage_logs_job_id (job_id),
      CONSTRAINT fk_ai_usage_logs_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_ai_usage_logs_job_id FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS ai_provider_observations (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      planning_run_id VARCHAR(191),
      requested_provider VARCHAR(32) NOT NULL,
      used_provider VARCHAR(32) NOT NULL,
      model LONGTEXT NOT NULL,
      operation LONGTEXT NOT NULL,
      duration_ms INT NOT NULL DEFAULT 0,
      token_kind VARCHAR(16) NOT NULL DEFAULT 'unknown',
      input_tokens INT,
      output_tokens INT,
      cost_eur DOUBLE,
      cache_hit INT NOT NULL DEFAULT 0,
      fallback_reason LONGTEXT,
      status VARCHAR(16) NOT NULL,
      error_text LONGTEXT,
      created_at VARCHAR(64) NOT NULL,
      KEY idx_ai_provider_company_created (company_id, created_at),
      KEY idx_ai_provider_run (planning_run_id),
      CONSTRAINT fk_ai_provider_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS import_profiles (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      name LONGTEXT NOT NULL,
      entity_type LONGTEXT NOT NULL,
      mapping_json LONGTEXT NOT NULL,
      delimiter LONGTEXT NOT NULL DEFAULT (';'),
      created_at LONGTEXT NOT NULL,
      CONSTRAINT fk_import_profiles_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS import_history (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      entity_type LONGTEXT NOT NULL,
      filename LONGTEXT NOT NULL,
      total_rows INT NOT NULL DEFAULT 0,
      imported_rows INT NOT NULL DEFAULT 0,
      skipped_rows INT NOT NULL DEFAULT 0,
      duplicate_rows INT NOT NULL DEFAULT 0,
      status LONGTEXT NOT NULL,
      warnings_json LONGTEXT NOT NULL DEFAULT ('[]'),
      created_at LONGTEXT NOT NULL,
      CONSTRAINT fk_import_history_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS integrations (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      provider LONGTEXT NOT NULL,
      mode LONGTEXT NOT NULL DEFAULT ('simulatie'),
      config_json LONGTEXT NOT NULL DEFAULT ('{}'),
      last_sync_at LONGTEXT,
      simulation_logs_json LONGTEXT NOT NULL DEFAULT ('[]'),
      CONSTRAINT fk_integrations_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS whatsapp_conversations (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      job_id VARCHAR(191) NOT NULL,
      state_json LONGTEXT NOT NULL DEFAULT ('{}'),
      dossier_json LONGTEXT NOT NULL DEFAULT ('{}'),
      slots_expires_at LONGTEXT,
      updated_at LONGTEXT NOT NULL,
      UNIQUE KEY idx_whatsapp_conversations_tenant_job (company_id, job_id),
      CONSTRAINT fk_whatsapp_conversations_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_whatsapp_conversations_job FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS whatsapp_messages (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191),
      job_id VARCHAR(191),
      provider_message_id VARCHAR(191),
      direction VARCHAR(16) NOT NULL,
      payload_json LONGTEXT NOT NULL DEFAULT ('{}'),
      status VARCHAR(16) NOT NULL DEFAULT ('pending'),
      attempts INT NOT NULL DEFAULT 0,
      available_at VARCHAR(40) NOT NULL,
      created_at VARCHAR(40) NOT NULL,
      updated_at VARCHAR(40) NOT NULL,
      error_text LONGTEXT,
      UNIQUE KEY idx_whatsapp_messages_provider (company_id, provider_message_id),
      KEY idx_whatsapp_messages_queue (direction, status, available_at, created_at),
      KEY idx_whatsapp_messages_conversation (company_id, job_id, created_at),
      CONSTRAINT fk_whatsapp_messages_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      CONSTRAINT fk_whatsapp_messages_job FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS activity_logs (
      id VARCHAR(191) PRIMARY KEY,
      company_id VARCHAR(191) NOT NULL,
      actor LONGTEXT NOT NULL,
      action LONGTEXT NOT NULL,
      entity_type LONGTEXT NOT NULL,
      entity_id LONGTEXT NOT NULL,
      details LONGTEXT NOT NULL DEFAULT (''),
      source_type LONGTEXT NOT NULL DEFAULT ('handmatige_invoer'),
      created_at LONGTEXT NOT NULL,
      CONSTRAINT fk_activity_logs_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS auth_users (
      id VARCHAR(191) PRIMARY KEY,
      username VARCHAR(64) NOT NULL UNIQUE,
      display_name VARCHAR(120) NOT NULL,
      role VARCHAR(32) NOT NULL,
      company_id VARCHAR(191),
      password_hash VARCHAR(256) NOT NULL,
      must_change_password INT NOT NULL DEFAULT 1,
      is_active INT NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      CONSTRAINT chk_auth_users_role_company CHECK (
        (role = 'platform_admin' AND company_id IS NULL) OR (role = 'tenant_user' AND company_id IS NOT NULL)
      ),
      CONSTRAINT fk_auth_users_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS auth_sessions (
      session_hash CHAR(64) PRIMARY KEY,
      user_id VARCHAR(191) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      KEY idx_auth_sessions_user_id (user_id),
      KEY idx_auth_sessions_expiry (expires_at),
      CONSTRAINT fk_auth_sessions_user FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id VARCHAR(191) PRIMARY KEY,
      workspace_screens INT NOT NULL DEFAULT 1,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      CONSTRAINT fk_user_preferences_user FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
