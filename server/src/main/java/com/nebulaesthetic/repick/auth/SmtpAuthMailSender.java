package com.nebulaesthetic.repick.auth;

import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

@Component
class SmtpAuthMailSender implements AuthMailSender {

    private final JavaMailSender mailSender;

    SmtpAuthMailSender(JavaMailSender mailSender) {
        this.mailSender = mailSender;
    }

    @Override
    public void send(String email, String code) {
        var message = new SimpleMailMessage();
        message.setFrom("no-reply@repick.local");
        message.setTo(email);
        message.setSubject("repick 인증 코드 " + code);
        message.setText("repick 인증 코드: " + code + "\n\n앱에 이 코드를 입력하세요.");
        mailSender.send(message);
    }
}
