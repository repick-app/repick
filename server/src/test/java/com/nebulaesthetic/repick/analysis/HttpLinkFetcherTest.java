package com.nebulaesthetic.repick.analysis;

import org.junit.jupiter.api.Test;
import org.springframework.util.unit.DataSize;

import java.net.InetAddress;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/** 사용자가 준 URL을 서버가 대신 여므로, 운영 설정에서는 내부 주소로 가지 못해야 한다(SSRF). */
class HttpLinkFetcherTest {

    final HttpLinkFetcher production = new HttpLinkFetcher(
            new LinkProperties(Duration.ofSeconds(2), DataSize.ofMegabytes(1), DataSize.ofMegabytes(1), false));

    @Test
    void internalAddressesAreRefusedBeforeAnyRequest() {
        for (var url : new String[]{"http://127.0.0.1:1/", "http://localhost/", "http://169.254.169.254/latest/meta-data",
                "http://10.0.0.5/", "http://[::1]/"}) {
            assertThat(production.fetch(url)).as(url)
                    .isEqualTo(new LinkFetcher.Failed(LinkFetcher.Reason.ACCESS_DENIED));
        }
    }

    @Test
    void onlyHttpAndHttpsAreOpened() {
        for (var url : new String[]{"file:///etc/passwd", "ftp://example.com/x", "not a url"}) {
            assertThat(production.fetch(url)).as(url)
                    .isEqualTo(new LinkFetcher.Failed(LinkFetcher.Reason.ACCESS_DENIED));
        }
    }

    @Test
    void privateRangesAreRecognized() throws Exception {
        for (var ip : new String[]{"10.1.2.3", "172.16.0.1", "192.168.0.1", "127.0.0.1", "169.254.1.1", "100.64.0.1",
                "0.0.0.0", "::1", "fe80::1", "fc00::1", "fd12::1", "::127.0.0.1", "64:ff9b::7f00:1", "198.18.0.1",
                "240.0.0.1", "255.255.255.255", "::ffff:10.0.0.1"}) {
            assertThat(HttpLinkFetcher.isPrivate(InetAddress.getByName(ip))).as(ip).isTrue();
        }
        for (var ip : new String[]{"8.8.8.8", "1.1.1.1", "2001:4860:4860::8888"}) {
            assertThat(HttpLinkFetcher.isPrivate(InetAddress.getByName(ip))).as(ip).isFalse();
        }
    }
}
