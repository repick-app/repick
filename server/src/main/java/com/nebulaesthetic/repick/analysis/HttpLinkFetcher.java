package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.storage.Images;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.Charset;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;

/**
 * 링크 내용 확보의 HTTP 구현(네트워크 마감은 주입한 Clock이 아닌 실제 시간으로 잰다). 사용자가 준 URL을 서버가 대신 여는 것이라 사설·루프백·링크 로컬 주소는 막고
 * (리다이렉트 대상도 매번 검사), 시간·크기 상한을 둔다.
 */
@Component
class HttpLinkFetcher implements LinkFetcher {

    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_BODY_CHARS = 20_000;
    private static final Pattern CHARSET = Pattern.compile("charset=([^;\\s]+)", Pattern.CASE_INSENSITIVE);

    private final LinkProperties props;
    private final HttpClient http;
    // 본문 읽기는 막히는 작업이라 공용 스레드 풀 대신 가상 스레드에서 한다.
    private final ExecutorService readers = Executors.newVirtualThreadPerTaskExecutor();

    HttpLinkFetcher(LinkProperties props) {
        this.props = props;
        this.http = HttpClient.newBuilder().connectTimeout(props.timeout())
                .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    /** 상한을 넘거나 막힌 경우를 실패 사유로 바꿔 던진다. */
    private static final class Stop extends Exception {
        final Reason reason;

        Stop(Reason reason) {
            super(reason.code, null, false, false);
            this.reason = reason;
        }
    }

    private record Page(byte[] body, String contentType, URI uri) {
    }

    @Override
    public Result fetch(String url) {
        var deadline = Instant.now().plus(props.timeout());
        try {
            var page = get(URI.create(url.trim()), props.maxPageBytes().toBytes(), deadline);
            var type = page.contentType().toLowerCase(Locale.ROOT);
            if (!type.startsWith("text/html") && !type.startsWith("application/xhtml+xml")) {
                throw new Stop(Reason.UNSUPPORTED_FORMAT);
            }
            Document doc;
            try {
                // 헤더에 문자셋이 없으면 jsoup이 <meta charset>으로 판별한다.
                doc = Jsoup.parse(new ByteArrayInputStream(page.body()), charset(type), page.uri().toString());
            } catch (IOException e) {
                throw new Stop(Reason.UNSUPPORTED_FORMAT);
            }
            var title = meta(doc, "og:title");
            if (title.isBlank()) title = doc.title();
            doc.select("script, style, noscript, nav, header, footer, aside, form").remove();
            var main = doc.selectFirst("article");
            if (main == null) main = doc.selectFirst("main");
            if (main == null) main = doc.body();
            var body = main == null ? "" : main.text();
            if (body.length() > MAX_BODY_CHARS) body = body.substring(0, MAX_BODY_CHARS);
            byte[] image = null;
            var cover = doc.select("meta[property=og:image]").attr("abs:content");
            if (!cover.isBlank()) {
                try {
                    var picture = get(URI.create(cover), props.maxImageBytes().toBytes(), deadline);
                    if (Images.detectType(picture.body()).isPresent()) image = picture.body();
                } catch (Stop | RuntimeException e) {
                    // 대표 이미지를 못 받아도 글은 쓴다.
                }
            }
            return new Fetched(title.trim(), body, image);
        } catch (Stop e) {
            return new Failed(e.reason);
        } catch (IllegalArgumentException e) {
            return new Failed(Reason.ACCESS_DENIED); // 잘못된 URL
        }
    }

    private Page get(URI uri, long maxBytes, Instant deadline) throws Stop {
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            check(uri);
            var left = Duration.between(Instant.now(), deadline);
            if (left.isNegative() || left.isZero()) throw new Stop(Reason.TIMEOUT);
            var request = HttpRequest.newBuilder(uri).timeout(left).GET()
                    .header("User-Agent", "repick-link-fetcher/1.0")
                    .header("Accept", "text/html,application/xhtml+xml,image/*;q=0.8").build();
            HttpResponse<InputStream> response;
            try {
                response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            } catch (HttpTimeoutException e) {
                throw new Stop(Reason.TIMEOUT);
            } catch (IOException e) {
                throw new Stop(Reason.ACCESS_DENIED);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new Stop(Reason.TIMEOUT);
            }
            var status = response.statusCode();
            if (status >= 300 && status < 400) {
                close(response.body());
                var location = response.headers().firstValue("Location").orElseThrow(() -> new Stop(Reason.ACCESS_DENIED));
                uri = uri.resolve(location);
                continue;
            }
            if (status != 200) {
                close(response.body());
                throw new Stop(Reason.ACCESS_DENIED);
            }
            var declared = response.headers().firstValueAsLong("Content-Length").orElse(-1);
            if (declared > maxBytes) {
                close(response.body());
                throw new Stop(Reason.TOO_LARGE);
            }
            var body = read(response.body(), maxBytes, deadline);
            return new Page(body, response.headers().firstValue("Content-Type").orElse(""), uri);
        }
        throw new Stop(Reason.ACCESS_DENIED); // 리다이렉트가 너무 많다
    }

    /** 헤더 뒤 본문 읽기에도 같은 마감 시각을 적용한다. */
    private byte[] read(InputStream in, long maxBytes, Instant deadline) throws Stop {
        var task = CompletableFuture.supplyAsync(() -> {
            try (in) {
                return in.readNBytes((int) Math.min(Integer.MAX_VALUE - 8, maxBytes + 1));
            } catch (IOException e) {
                throw new RuntimeException(e);
            }
        }, readers);
        try {
            var bytes = task.get(Math.max(1, Duration.between(Instant.now(), deadline).toMillis()), TimeUnit.MILLISECONDS);
            if (bytes.length > maxBytes) throw new Stop(Reason.TOO_LARGE);
            return bytes;
        } catch (TimeoutException e) {
            task.cancel(true);
            close(in);
            throw new Stop(Reason.TIMEOUT);
        } catch (ExecutionException e) {
            throw new Stop(Reason.ACCESS_DENIED);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Stop(Reason.TIMEOUT);
        }
    }

    /** http·https만, 그리고 공인 주소만 연다. */
    void check(URI uri) throws Stop {
        var scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https") || uri.getHost() == null) {
            throw new Stop(Reason.ACCESS_DENIED);
        }
        if (props.allowPrivateAddresses()) return;
        try {
            for (var address : InetAddress.getAllByName(uri.getHost())) {
                if (isPrivate(address)) throw new Stop(Reason.ACCESS_DENIED);
            }
        } catch (UnknownHostException e) {
            throw new Stop(Reason.ACCESS_DENIED);
        }
        // shortcut: 검사 뒤 HttpClient가 다시 DNS를 조회하므로 DNS 재바인딩은 막지 못한다. 필요하면 확인한 주소로 직접 연결한다.
    }

    static boolean isPrivate(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) return true;
        var b = address.getAddress();
        if (address instanceof Inet6Address) {
            if ((b[0] & 0xFE) == 0xFC) return true; // fc00::/7 고유 로컬
            // IPv4를 품은 IPv6(::a.b.c.d, NAT64 64:ff9b::/96)는 안쪽 IPv4로 다시 판단한다.
            var compatible = allZero(b, 0, 12);
            var nat64 = b[0] == 0 && b[1] == 0x64 && (b[2] & 0xFF) == 0xFF && (b[3] & 0xFF) == 0x9B && allZero(b, 4, 12);
            if (compatible || nat64) {
                try {
                    return isPrivate(InetAddress.getByAddress(java.util.Arrays.copyOfRange(b, 12, 16)));
                } catch (UnknownHostException e) {
                    return true;
                }
            }
            return false;
        }
        var first = b[0] & 0xFF;
        return first == 100 && (b[1] & 0xC0) == 64      // 100.64.0.0/10 공유 주소
                || first == 0                          // 0.0.0.0/8
                || first == 198 && (b[1] & 0xFE) == 18 // 198.18.0.0/15 성능 시험용
                || first >= 240;                       // 240.0.0.0/4 예약·255.255.255.255
    }

    private static boolean allZero(byte[] b, int from, int to) {
        for (int i = from; i < to; i++) if (b[i] != 0) return false;
        return true;
    }

    /** 헤더의 문자셋. 없거나 모르면 null(jsoup이 판별)이다. */
    private static String charset(String contentType) {
        var m = CHARSET.matcher(contentType);
        if (!m.find()) return null;
        var name = m.group(1).replace("\"", "");
        try {
            return Charset.isSupported(name) ? name : null;
        } catch (IllegalArgumentException e) {
            return null; // 잘못된 이름(IllegalCharsetNameException)
        }
    }

    private static String meta(Document doc, String property) {
        return doc.select("meta[property=" + property + "]").attr("content");
    }

    private static void close(InputStream in) {
        try {
            in.close();
        } catch (IOException ignored) {
            // 닫기 실패는 결과에 영향 없음
        }
    }
}
