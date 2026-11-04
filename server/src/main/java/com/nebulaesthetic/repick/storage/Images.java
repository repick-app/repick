package com.nebulaesthetic.repick.storage;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.exif.ExifIFD0Directory;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/** 사진 형식 판별과 썸네일. 원본은 바꾸지 않는다. */
public final class Images {

    private static final int THUMBNAIL_EDGE = 480;
    /** 이보다 픽셀이 많은 사진은 썸네일을 만들지 않는다(약 2억 화소). */
    private static final long MAX_PIXELS = 200_000_000L;
    private static final Set<String> HEIF_BRANDS = Set.of("heic", "heix", "heim", "heis", "hevc", "mif1", "msf1", "heif");

    private Images() {
    }

    /** 내용의 매직 바이트로 사진 형식을 정한다. 사진이 아니면(동영상·임의 파일) 비어 있다. */
    public static Optional<String> detectType(byte[] b) {
        if (startsWith(b, 0, 0xFF, 0xD8, 0xFF)) return Optional.of("image/jpeg");
        if (startsWith(b, 0, 0x89, 'P', 'N', 'G')) return Optional.of("image/png");
        if (startsWith(b, 0, 'G', 'I', 'F', '8')) return Optional.of("image/gif");
        if (startsWith(b, 0, 'R', 'I', 'F', 'F') && startsWith(b, 8, 'W', 'E', 'B', 'P')) {
            return Optional.of("image/webp");
        }
        if (b.length >= 12 && startsWith(b, 4, 'f', 't', 'y', 'p')) {
            var brand = new String(Arrays.copyOfRange(b, 8, 12), StandardCharsets.US_ASCII);
            if (HEIF_BRANDS.contains(brand)) return Optional.of(brand.startsWith("he") ? "image/heic" : "image/heif");
        }
        return Optional.empty();
    }

    private static boolean startsWith(byte[] b, int offset, int... prefix) {
        if (b.length < offset + prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) {
            if ((b[offset + i] & 0xFF) != prefix[i]) return false;
        }
        return true;
    }

    /**
     * 긴 변 480px JPEG 썸네일. 읽을 수 없는 형식이면 비어 있다.
     * JDK에 HEIC 디코더가 없어 HEIC는 비어 있다. 그때는 앱이 함께 보낸 JPEG 미리보기로 만든다.
     */
    static Optional<byte[]> thumbnail(byte[] original) {
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) return Optional.empty();
            var reader = readers.next();
            BufferedImage image;
            try {
                reader.setInput(input, true, true);
                // 픽셀 수를 먼저 보고, 큰 사진은 줄여서 읽는다. 작은 파일이 거대한 크기를 주장해도 메모리를 다 쓰지 않는다.
                long width = reader.getWidth(0), height = reader.getHeight(0);
                if (width * height > MAX_PIXELS) return Optional.empty();
                var param = reader.getDefaultReadParam();
                int step = (int) Math.max(1, Math.max(width, height) / (THUMBNAIL_EDGE * 2));
                param.setSourceSubsampling(step, step, 0, 0);
                image = reader.read(0, param);
            } finally {
                reader.dispose();
            }
            var scale = Math.min(1.0, (double) THUMBNAIL_EDGE / Math.max(image.getWidth(), image.getHeight()));
            int w = Math.max(1, (int) Math.round(image.getWidth() * scale));
            int h = Math.max(1, (int) Math.round(image.getHeight() * scale));
            var scaled = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
            var g = scaled.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(image, 0, 0, w, h, Color.WHITE, null);
            g.dispose();
            var out = new ByteArrayOutputStream();
            ImageIO.write(orient(scaled, orientation(original)), "jpeg", out);
            return Optional.of(out.toByteArray());
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }

    private static int orientation(byte[] original) {
        try {
            var dir = ImageMetadataReader.readMetadata(new ByteArrayInputStream(original))
                    .getFirstDirectoryOfType(ExifIFD0Directory.class);
            return dir != null && dir.containsTag(ExifIFD0Directory.TAG_ORIENTATION)
                    ? dir.getInt(ExifIFD0Directory.TAG_ORIENTATION) : 1;
        } catch (Exception e) {
            return 1;
        }
    }

    /** EXIF 방향(1~8)대로 픽셀을 옮긴다. 휴대폰 사진은 픽셀을 돌리지 않고 이 값만 적는 경우가 많다. */
    static BufferedImage orient(BufferedImage image, int orientation) {
        if (orientation <= 1 || orientation > 8) return image;
        int w = image.getWidth(), h = image.getHeight();
        boolean swap = orientation >= 5;
        var out = new BufferedImage(swap ? h : w, swap ? w : h, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int rgb = image.getRGB(x, y);
                switch (orientation) {
                    case 2 -> out.setRGB(w - 1 - x, y, rgb);
                    case 3 -> out.setRGB(w - 1 - x, h - 1 - y, rgb);
                    case 4 -> out.setRGB(x, h - 1 - y, rgb);
                    case 5 -> out.setRGB(y, x, rgb);
                    case 6 -> out.setRGB(h - 1 - y, x, rgb);
                    case 7 -> out.setRGB(h - 1 - y, w - 1 - x, rgb);
                    default -> out.setRGB(y, w - 1 - x, rgb); // 8
                }
            }
        }
        return out;
    }
}
