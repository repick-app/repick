package com.nebulaesthetic.repick.storage;

/** 원본 저장소 포트. 키·읽기·쓰기·삭제만 노출해 S3 호환 구현으로 바꿀 수 있게 한다. */
public interface OriginalStore {
    void write(String key, byte[] bytes);

    byte[] read(String key);

    /** 없는 키는 무시한다. */
    void delete(String key);

    /** 남은 저장 공간(바이트). 디스크 임계값 판단에 쓴다. */
    long usableBytes();
}
