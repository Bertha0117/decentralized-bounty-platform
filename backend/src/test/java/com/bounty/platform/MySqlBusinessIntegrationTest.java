package com.bounty.platform;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;

/** Runs the same behavioral suite on a dedicated real MySQL schema when explicitly configured. */
@EnabledIfEnvironmentVariable(named = "MEMBER4_MYSQL_TEST_URL", matches = ".+")
@SpringBootTest(
    properties = {
      "spring.datasource.url=${MEMBER4_MYSQL_TEST_URL}",
      "spring.datasource.username=${MEMBER4_MYSQL_TEST_USER:root}",
      "spring.datasource.password=${MEMBER4_MYSQL_TEST_PASSWORD:}",
      "app.jwt-secret=test-only-secret-which-has-more-than-thirty-two-bytes",
      "app.storage=./target/mysql-test-uploads",
      "app.rpc-enabled=false",
      "app.sync.enabled=false"
    })
class MySqlBusinessIntegrationTest extends BusinessIntegrationTest {}
