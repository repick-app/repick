package com.nebulaesthetic.repick.auth;

/**
 * 소셜 신원 검증 포트. 앱이 공급자 SDK로 받은 ID 토큰을 검증해 공급자 안의 주체 ID를 돌려준다.
 * 계정은 (공급자, 주체 ID)로만 찾는다. 이메일은 표시용이며 계정을 합치는 데 쓰지 않는다.
 */
public interface SocialIdentityVerifier {

    /** @throws InvalidIdentity 서명·발급자·대상(aud)·만료 중 하나라도 맞지 않을 때 */
    VerifiedIdentity verify(SocialProvider provider, String idToken);

    /** @param email 공급자가 알려 준 이메일(없을 수 있다) */
    record VerifiedIdentity(String subject, String email) {
    }

    class InvalidIdentity extends RuntimeException {
        public InvalidIdentity(String message) {
            super(message);
        }

        public InvalidIdentity(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
