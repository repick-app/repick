package com.nebulaesthetic.repick.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

@Component
class LocalDiskOriginalStore implements OriginalStore {

    private final Path root;

    LocalDiskOriginalStore(@Value("${repick.storage.originals-dir}") Path root) {
        this.root = root.toAbsolutePath().normalize();
    }

    private Path path(String key) {
        var path = root.resolve(key).normalize();
        if (!path.startsWith(root)) {
            throw new IllegalArgumentException("key escapes originals dir: " + key);
        }
        return path;
    }

    @Override
    public void write(String key, byte[] bytes) {
        try {
            var path = path(key);
            Files.createDirectories(path.getParent());
            // 끝까지 쓴 파일만 키 위치에 보이게 한다.
            var tmp = Files.createTempFile(path.getParent(), ".upload-", ".tmp");
            Files.write(tmp, bytes);
            Files.move(tmp, path, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public byte[] read(String key) {
        try {
            return Files.readAllBytes(path(key));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public void delete(String key) {
        try {
            Files.deleteIfExists(path(key));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public long usableBytes() {
        try {
            Files.createDirectories(root);
            return Files.getFileStore(root).getUsableSpace();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
