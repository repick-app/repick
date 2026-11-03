package com.nebulaesthetic.repick.auth;

import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.context.annotation.Configuration;

import java.util.List;

/** `CurrentAccount` 인자를 받는 모든 핸들러는 유효한 세션을 요구한다. */
@Configuration
class SessionWebConfig implements WebMvcConfigurer {

    private final SessionService sessions;

    SessionWebConfig(SessionService sessions) {
        this.sessions = sessions;
    }

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        resolvers.add(new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.getParameterType() == CurrentAccount.class;
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mav,
                                          NativeWebRequest request, WebDataBinderFactory binderFactory) {
                var header = request.getHeader(HttpHeaders.AUTHORIZATION);
                var token = header != null && header.startsWith("Bearer ") ? header.substring(7) : null;
                return sessions.authenticate(token);
            }
        });
    }
}
