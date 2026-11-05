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

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** 링크를 받은 사람이 여는 공유 웹(로그인 없음). 페이지와 첨부 모두 요청마다 공유 상태를 확인한다. */
@Controller
class ShareWebController {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일");
    /** 받는 사람에게 보이는 근거 종류 */
    static final Map<String, String> BASIS = Map.of("original", "원본에서 읽음", "inferred", "AI 추정",
            "searched", "검색으로 찾음", "user", "공유한 사람이 고침");
    /** 지도 정보의 근거 구분과 여는 버튼. 앱 미리보기(app/src/app/target-share/[id].tsx의 MapView)와 같은 문구다. */
    static final Map<String, String> MAP_BASIS = Map.of("map_link", "공유한 사람이 확인한 지도 링크",
            "coordinate", "좌표 위치 · 가게 상세 정보가 아니에요",
            "search_clue", "정확한 지점 모름 · 검색 결과가 이 장소라는 뜻은 아니에요");
    static final Map<String, String> MAP_ACTION = Map.of("map_link", "네이버 지도에서 보기",
            "coordinate", "지도에 위치 표시", "search_clue", "지도에서 검색");
    static final String WEB_MAP = "https://map.naver.com/";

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
                if (a.content().map() != null) model.addAttribute("map", MapLinks.of(a.content().map(), baseUrl()));
                yield "share/page";
            }
        };
    }

    /**
     * 받는 사람의 지도 열기(app/src/core/naverMap.ts와 같은 규칙): 지도 링크는 그 링크, 좌표는 `nmap://place`, 나머지는
     * `nmap://search`(#17의 공식 Scheme). appname은 모바일 웹이면 웹 주소인데, 공유 토큰이 든 페이지 주소 대신 서버 주소를 넣는다.
     * 웹 지도는 지도 링크가 있으면 그 링크, 없으면 네이버 지도 첫 화면(복사한 이름·주소를 붙여 넣는다).
     * line: 본문 한 줄이자 복사할 글(이름 · 주소 > 좌표 > 지역).
     */
    record MapLinks(String basis, String action, String app, String web, String line) {

        static MapLinks of(ShareService.SharedMap m, String appname) {
            var name = URLEncoder.encode(appname, StandardCharsets.UTF_8);
            var where = m.address() != null ? m.address()
                    : m.lat() != null ? m.lat() + ", " + m.lng() : m.regionText();
            var line = join(" · ", m.placeName(), where);
            String app;
            if (m.kind().equals("map_link") && m.url() != null) {
                app = m.url();
            } else if (m.kind().equals("coordinate") && m.lat() != null && m.lng() != null) {
                app = "nmap://place?lat=" + m.lat() + "&lng=" + m.lng()
                        + (m.placeName() == null ? "" : "&name=" + encode(m.placeName())) + "&appname=" + name;
            } else {
                var query = m.address() != null ? m.address() : join(" ", m.placeName(), m.regionText());
                app = "nmap://search?query=" + encode(query) + "&appname=" + name;
            }
            return new MapLinks(MAP_BASIS.get(m.kind()), MAP_ACTION.get(m.kind()), app,
                    m.kind().equals("map_link") && m.url() != null ? m.url() : WEB_MAP, line);
        }

        private static String join(String sep, String... parts) {
            return Stream.of(parts).filter(Objects::nonNull).filter(p -> !p.isBlank()).collect(Collectors.joining(sep));
        }

        /** encodeURIComponent와 같게(공백은 %20) */
        private static String encode(String s) {
            return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
        }
    }

    private static String baseUrl() {
        return org.springframework.web.servlet.support.ServletUriComponentsBuilder.fromCurrentContextPath().toUriString();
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
