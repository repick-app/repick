package com.nebulaesthetic.repick.analysis;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;

import java.time.Duration;

@ConfigurationProperties("repick.link")
public record LinkProperties(Duration timeout, DataSize maxPageBytes, DataSize maxImageBytes,
                             boolean allowPrivateAddresses) {
}
