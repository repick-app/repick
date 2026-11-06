package com.nebulaesthetic.repick.auth;

import java.util.Arrays;
import java.util.Optional;

/** 로그인에 쓰는 소셜 공급자. {@link #id}는 API 경로·accounts.provider·sessions.login_method 값이다. */
public enum SocialProvider {
    GOOGLE("google"),
    KAKAO("kakao");

    public final String id;

    SocialProvider(String id) {
        this.id = id;
    }

    static Optional<SocialProvider> of(String id) {
        return Arrays.stream(values()).filter(p -> p.id.equals(id)).findFirst();
    }
}
