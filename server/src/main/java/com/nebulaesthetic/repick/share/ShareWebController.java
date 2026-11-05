package com.nebulaesthetic.repick.share;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;

/** 링크를 받은 사람이 여는 공유 웹(로그인 없음). 페이지와 첨부 모두 요청마다 공유 상태를 확인한다. */
@Controller
class ShareWebController {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일");
    /** 받는 사람에게 보이는 근거 종류 */
    static final Map<String, String> BASIS = Map.of("original", "원본에서 읽음", "inferred", "AI 추정",
            "searched", "검색으로 찾음", "user", "공유한 사람이 고침");

    private final ShareService shares;

    ShareWebController(ShareService shares) {
        this.shares = shares;
    }

    @GetMapping("/s/{token}")
    String page(@PathVariable String token, Model model, HttpServletResponse response) {
        // 캐시·검색엔진에 남기지 않고, 원문 링크로 나갈 때 토큰이 든 주소를 넘기지 않는다.
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("X-Robots-Tag", "noindex");
        return switch (shares.open(token)) {
            case ShareService.Missing m -> {
                response.setStatus(404);
                model.addAttribute("message", "공유 페이지를 찾을 수 없어요");
                yield "share/closed";
            }
            case ShareService.Ended e -> {
                response.setStatus(410);
                model.addAttribute("message", "공유가 종료되었습니다");
                yield "share/closed";
            }
            // 남은 자료가 모두 공개 보류면 내용 없이 확인 중이라고만 알린다.
            case ShareService.Active a when a.content().entries().isEmpty() -> {
                model.addAttribute("message", "공유 내용을 확인 중입니다");
                yield "share/closed";
            }
            case ShareService.Active a -> {
                model.addAttribute("token", token);
                model.addAttribute("version", a.version());
                model.addAttribute("content", a.content());
                model.addAttribute("day", DAY.format(a.updatedAt().atZone(SEOUL)));
                model.addAttribute("basis", BASIS);
                yield "share/page";
            }
        };
    }

    @GetMapping("/s/{token}/files/{version}/{entryId}")
    ResponseEntity<byte[]> file(@PathVariable String token, @PathVariable int version, @PathVariable String entryId) {
        return shares.attachment(token, version, entryId)
                .map(d -> ResponseEntity.ok().contentType(MediaType.parseMediaType(d.contentType()))
                        .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
                        .header("Referrer-Policy", "no-referrer").body(d.bytes()))
                .orElseGet(() -> ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build());
    }
}
