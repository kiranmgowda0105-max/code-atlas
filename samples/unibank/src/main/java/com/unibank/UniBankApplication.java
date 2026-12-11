package com.unibank;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * UniBank Core - retail banking services.
 * Online channel runs on Spring Boot; nightly batch still runs on the
 * mainframe (see /cobol). Both share the DB2 schema in /sql/schema.sql.
 */
@SpringBootApplication
@EnableScheduling
public class UniBankApplication {

    public static void main(String[] args) {
        SpringApplication.run(UniBankApplication.class, args);
    }
}
