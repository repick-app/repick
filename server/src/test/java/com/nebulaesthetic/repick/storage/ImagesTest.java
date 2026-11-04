package com.nebulaesthetic.repick.storage;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

class ImagesTest {

    static byte[] png(int w, int h) throws IOException {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }

    static byte[] ascii(String s) {
        return s.getBytes(StandardCharsets.US_ASCII);
    }

    @Test
    void detectsPhotoFormatsByContent() throws IOException {
        assertThat(Images.detectType(png(2, 2))).contains("image/png");
        assertThat(Images.detectType(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0})).contains("image/jpeg");
        assertThat(Images.detectType(ascii("RIFF\0\0\0\0WEBPVP8 "))).contains("image/webp");
        assertThat(Images.detectType(ascii("\0\0\0\u0018ftypheic\0\0\0\0"))).contains("image/heic");
    }

    @Test
    void rejectsVideosAndArbitraryFiles() {
        assertThat(Images.detectType(ascii("\0\0\0\u0018ftypisom\0\0\0\0"))).isEmpty(); // mp4
        assertThat(Images.detectType(ascii("\0\0\0\u0014ftypqt  \0\0\0\0"))).isEmpty(); // mov
        assertThat(Images.detectType(ascii("%PDF-1.7"))).isEmpty();
        assertThat(Images.detectType(new byte[0])).isEmpty();
    }

    @Test
    void thumbnailFitsTheLongEdge() throws IOException {
        var thumb = ImageIO.read(new ByteArrayInputStream(Images.thumbnail(png(1200, 600)).orElseThrow()));

        assertThat(thumb.getWidth()).isEqualTo(480);
        assertThat(thumb.getHeight()).isEqualTo(240);
    }

    @Test
    void orientationMovesPixelsToWhereTheViewerExpectsThem() {
        // 2×1 이미지: 왼쪽 빨강, 오른쪽 파랑
        var image = new BufferedImage(2, 1, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, 0xFF0000);
        image.setRGB(1, 0, 0x0000FF);

        var rotatedCw = Images.orient(image, 6); // 90° 시계 방향: 빨강이 위, 파랑이 아래
        assertThat(rotatedCw.getWidth()).isEqualTo(1);
        assertThat(rotatedCw.getRGB(0, 0) & 0xFFFFFF).isEqualTo(0xFF0000);
        assertThat(rotatedCw.getRGB(0, 1) & 0xFFFFFF).isEqualTo(0x0000FF);

        var rotatedCcw = Images.orient(image, 8); // 90° 반시계: 파랑이 위
        assertThat(rotatedCcw.getRGB(0, 0) & 0xFFFFFF).isEqualTo(0x0000FF);

        var upsideDown = Images.orient(image, 3);
        assertThat(upsideDown.getRGB(0, 0) & 0xFFFFFF).isEqualTo(0x0000FF);
    }

    @Test
    void imagesClaimingHugeDimensionsGetNoThumbnailInsteadOfExhaustingMemory() throws IOException {
        var bytes = png(1, 1);
        // IHDR의 가로·세로(16~23바이트)를 50000×50000으로 바꾼다. 파일은 작지만 그대로 풀면 수 GB다.
        var huge = java.nio.ByteBuffer.wrap(bytes);
        huge.putInt(16, 50_000).putInt(20, 50_000);
        // 체크섬도 맞춰야 크기 검사까지 간다(IHDR 종류+데이터 = 12~28바이트, CRC = 29~32바이트).
        var crc = new java.util.zip.CRC32();
        crc.update(bytes, 12, 17);
        huge.putInt(29, (int) crc.getValue());
        var reader = ImageIO.getImageReadersByFormatName("png").next();
        reader.setInput(ImageIO.createImageInputStream(new ByteArrayInputStream(bytes)));
        assertThat(reader.getWidth(0)).as("헤더가 유효해 크기를 읽을 수 있다").isEqualTo(50_000);

        assertThat(Images.thumbnail(bytes)).isEmpty();
    }

    @Test
    void largePhotosAreSubsampledToTheThumbnailSize() throws IOException {
        var thumb = ImageIO.read(new ByteArrayInputStream(Images.thumbnail(png(4000, 3000)).orElseThrow()));

        assertThat(thumb.getWidth()).isEqualTo(480);
    }

    @Test
    void unreadableImagesHaveNoThumbnail() {
        assertThat(Images.thumbnail(ascii("\0\0\0\u0018ftypheic\0\0\0\0"))).isEmpty();
    }
}
