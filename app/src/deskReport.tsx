import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DeskActions, DeskChoice, DeskSay, deskStyle } from './agentDesk';
import { type FileReport, closeFileReport, undoFileReport, useFileReports } from './autoFile';
import { namesLine } from './core/recommend';
import { space } from './ui';

/**
 * 에이전트가 알아서 담은 일을 에이전트 자리 안에서 말한다(에이전트 자리의 배치, features.oneDesk).
 * 따로 뜨던 알림(autoFile.tsx의 AutoFileReport)과 같은 일을 하되, 추천을 승인한 뒤와 같은 모양이다:
 * 한 일 한 줄 · 넣은 메모의 이름 · ‘되돌리기’ ‘확인’. 글을 누르면 그 묶음을 본다.
 * onOpen: 그 묶음을 보이는 방법(보관함은 묶음별에서 그 묶음을 고른다). 없으면 묶음 상세를 연다.
 * here: 이미 그 묶음을 보고 있다(글을 눌러 갈 곳이 없다).
 */
export function FileSay({ report, onOpen, here }: { report: FileReport; onOpen?: (bundleId: string) => void; here?: boolean }) {
  const [busy, setBusy] = useState(false);
  const open = () => (onOpen ? onOpen(report.bundleId) : router.push({ pathname: '/bundle/[id]', params: { id: report.bundleId } }));
  // 실패하면 알림 창이 뜨고 이 말은 그대로 남는다(undoFileReport가 한다).
  const undo = async () => {
    if (busy) return;
    setBusy(true);
    await undoFileReport(report);
    setBusy(false);
  };
  return (
    <View style={{ gap: space.s10 }} accessibilityLiveRegion="polite">
      <DeskSay
        head={{ title: `‘${report.bundleName}’에 ${report.ids.length}개를 넣어 두었어요`, detail: namesLine(report.names), working: false }}
        onPress={here ? undefined : open}
        hint="그 묶음을 봐요"
        lines={2}
      />
      <DeskActions>
        <DeskChoice label="되돌리기" onPress={() => void undo()} disabled={busy} hint="넣은 메모를 묶음에서 빼고 다시 알아서 넣지 않아요" />
        <DeskChoice label="확인" onPress={() => closeFileReport(report)} disabled={busy} />
      </DeskActions>
    </View>
  );
}

/** 묶음 상세에 놓는 같은 말: 그 묶음에 알아서 담은 일이 있을 때만 에이전트 자리의 바탕으로 보인다. */
export function FileNote({ bundleId }: { bundleId: string }) {
  const report = useFileReports().find((r) => r.bundleId === bundleId);
  if (!report) return null;
  return (
    <View style={deskStyle}>
      <FileSay report={report} here />
    </View>
  );
}
