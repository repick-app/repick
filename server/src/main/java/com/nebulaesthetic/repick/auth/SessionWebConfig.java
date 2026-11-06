package com.nebulaesthetic.repick.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;

/** `/api/**`는 로그인 경로를 빼고 모두 유효한 세션을 요구한다. 핸들러는 `CurrentAccount` 인자로 계정을 받는다. */
@Configuration
class SessionWebConfig implements WebMvcConfigurer {

    private static final String ATTRIBUTE = CurrentAccount.class.getName();

    private final SessionService sessions;

    SessionWebConfig(SessionService sessions) {
        this.sessions = sessions;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                request.setAttribute(ATTRIBUTE, sessions.authenticate(bearer(request)));
                return true;
            }
        }).addPathPatterns("/api/**").excludePathPatterns("/api/auth/**");
    }

    static String bearer(HttpServletRequest request) {
        var header = request.getHeader(HttpHeaders.AUTHORIZATION);
        return header != null && header.startsWith("Bearer ") ? header.substring(7) : null;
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
                var account = request.getAttribute(ATTRIBUTE, RequestAttributes.SCOPE_REQUEST);
                if (account == null) {
                    throw new IllegalStateException("CurrentAccount is only available under /api/** outside /api/auth/**");
                }
                return account;
            }
        });
    }
}
