plugins {
    java
    id("org.springframework.boot") version "4.1.2"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "com.nebulaesthetic"
version = "0.0.1-SNAPSHOT"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.boot:spring-boot-starter-mail")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    // 링크를 받은 사람이 여는 공유 웹(설치·가입 없이 읽는 작은 화면)
    implementation("org.springframework.boot:spring-boot-starter-thymeleaf")
    implementation("org.flywaydb:flyway-database-postgresql")
    // Claude 모델 게이트웨이(공식 Anthropic Java SDK)
    implementation("com.anthropic:anthropic-java:3.4.0")
    // 링크 페이지 HTML에서 제목·본문·대표 이미지 읽기
    implementation("org.jsoup:jsoup:1.24.1")
    // 소셜 로그인 ID 토큰(OIDC JWT) 서명·클레임 검증. 공급자 JWKS로 키를 받는다.
    implementation("com.nimbusds:nimbus-jose-jwt:10.10")
    // 썸네일: WebP 읽기와 EXIF 방향
    implementation("com.twelvemonkeys.imageio:imageio-webp:3.15.3")
    implementation("com.drewnoakes:metadata-extractor:2.22.0")
    runtimeOnly("org.postgresql:postgresql")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test> {
    useJUnitPlatform()
}

// 평가 계획(#8) 부하 시험: 자료 120·1,000 × 동시 작업 1·5·10 × 각 5분(준비된 응답 모드).
// 예: ./gradlew loadTest  /  ./gradlew loadTest -Pload.materials=120 -Pload.workers=5 -Pload.seconds=60
// 보고서: build/reports/load/load-report.md. 기본 test 작업은 같은 시험을 짧게(3초) 돌린다.
tasks.register<Test>("loadTest") {
    description = "준비된 응답으로 작업 테이블 부하 시험을 돌린다."
    group = "verification"
    testClassesDirs = sourceSets["test"].output.classesDirs
    classpath = sourceSets["test"].runtimeClasspath
    useJUnitPlatform()
    filter { includeTestsMatching("*.LoadTest") }
    systemProperty("load.materials", providers.gradleProperty("load.materials").getOrElse("120,1000"))
    systemProperty("load.workers", providers.gradleProperty("load.workers").getOrElse("1,5,10"))
    systemProperty("load.seconds", providers.gradleProperty("load.seconds").getOrElse("300"))
    systemProperty("load.report", layout.buildDirectory.file("reports/load/load-report.md").get().asFile.path)
    outputs.upToDateWhen { false }
}
