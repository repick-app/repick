package com.nebulaesthetic.repick.analysis;

import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * 서버(JDK)가 읽지 못하는 HEIC·HEIF를 분석 입력용 JPEG로 바꾼다. 해상도는 줄이지 않고, 원본 파일은 건드리지 않는다.
 * 설정한 명령(heif-convert·ImageMagick·macOS sips) 중 설치된 것을 앞에서부터 쓴다.
 */
@Component
class HeicConverter {

    private final List<String> commands;

    HeicConverter(AnalysisProperties props) {
        this.commands = props.heicCommands();
    }

    static class Unavailable extends Exception {
        Unavailable(String message) {
            super(message);
        }
    }

    byte[] toJpeg(byte[] heic) throws Unavailable {
        Path dir = null;
        try {
            dir = Files.createTempDirectory("repick-heic-");
            var in = Files.write(dir.resolve("in.heic"), heic);
            var out = dir.resolve("out.jpg");
            for (var command : commands) {
                var args = switch (command) {
                    case "heif-convert" -> List.of("heif-convert", "-q", "95", in.toString(), out.toString());
                    case "magick" -> List.of("magick", in.toString(), "-quality", "95", out.toString());
                    case "sips" -> List.of("sips", "-s", "format", "jpeg", "-s", "formatOptions", "95",
                            in.toString(), "--out", out.toString());
                    default -> null;
                };
                if (args != null && run(args) && Files.exists(out) && Files.size(out) > 0) return Files.readAllBytes(out);
            }
            throw new Unavailable("no HEIC converter available among " + commands);
        } catch (IOException e) {
            throw new Unavailable("HEIC conversion failed: " + e.getMessage());
        } finally {
            if (dir != null) delete(dir);
        }
    }

    private static boolean run(List<String> args) {
        try {
            var process = new ProcessBuilder(args).redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
            if (!process.waitFor(60, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                return false;
            }
            return process.exitValue() == 0;
        } catch (IOException e) {
            return false; // 명령이 설치되지 않음
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static void delete(Path dir) {
        try (var files = Files.list(dir)) {
            for (var file : files.toList()) Files.deleteIfExists(file);
            Files.deleteIfExists(dir);
        } catch (IOException ignored) {
            // 임시 폴더 정리 실패는 분석 결과에 영향을 주지 않는다.
        }
    }
}
