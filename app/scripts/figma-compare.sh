#!/usr/bin/env bash
# Figma 프레임과 앱 화면을 나란히 비교한다(#112 디자인 구현 규칙).
#
#   scripts/figma-compare.sh <프레임 ID> <Figma PNG> [출력 폴더]
#
# - Figma PNG: Figma MCP download_assets(fileKey QrCMwDaMt0TSoDjQaSBnRd, nodeId=<프레임 ID>,
#   defaultFormat png, defaultScale 3)의 export URL을 curl로 받은 3배율 PNG(폭 1170).
#   get_screenshot은 프레임 크기(1배율)보다 크게 주지 않는다. MCP는 셸에서 부를 수 없어 따로 받아 넘긴다.
# - 앱: 부팅된 iPhone 17e 시뮬레이터(390×844 @3x)에서 repick://design/<ID>를 열고 찍는다.
#   개발 빌드가 설치돼 있고 Metro가 떠 있어야 한다. 다른 기종으로 비교하지 않는다.
# - 결과: <출력>/<ID>-figma.png, -app.png, -side.png(Figma | 앱), -diff.png(다른 픽셀 빨강).
#   위 상태 표시줄(47pt)은 비교에서 뺀다. 시안이 844보다 길면 위 844만 비교한다(아래는 스크롤 뒤).
set -euo pipefail

frame=${1:?프레임 ID(예: 50:438)}
figma=${2:?Figma PNG 경로}
out=${3:-${TMPDIR:-/tmp}/figma-compare}
mkdir -p "$out"
id=${frame/:/-}

udid=$(xcrun simctl list devices available | grep 'iPhone 17e (' | head -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
[ -n "$udid" ] || { echo 'iPhone 17e 시뮬레이터가 없어요' >&2; exit 1; }
xcrun simctl boot "$udid" 2>/dev/null || true

xcrun simctl openurl "$udid" "repick://design/$id"
# 개발 클라이언트는 링크를 받은 뒤 한 번 다시 불러온다(Refreshing…). 그 뒤에 찍는다.
sleep "${WAIT:-10}"
xcrun simctl io "$udid" screenshot --type=png "$out/$id-app-raw.png" >/dev/null 2>&1

W=1170 H=2532 BAR=141 # 390×844 @3x, 상태 표시줄 47pt
# 시안은 폭 1170으로 맞추고 위 844pt만, 둘 다 상태 표시줄을 뺀다.
magick "$figma" -resize "${W}x" -crop "${W}x${H}+0+0" +repage -crop "${W}x$((H - BAR))+0+$BAR" +repage "$out/$id-figma.png"
magick "$out/$id-app-raw.png" -resize "${W}x${H}!" -crop "${W}x$((H - BAR))+0+$BAR" +repage "$out/$id-app.png"
rm -f "$out/$id-app-raw.png"

magick "$out/$id-figma.png" "$out/$id-app.png" +append "$out/$id-side.png"
# compare는 다르면 1로 끝난다. 다른 픽셀 수(AE, 색 차이 2% 넘게)를 알린다.
diff=$(magick compare -metric AE -fuzz 2% "$out/$id-figma.png" "$out/$id-app.png" "$out/$id-diff.png" 2>&1 || true)
total=$((W * (H - BAR)))
echo "frame $frame: 다른 픽셀 ${diff%% *} / $total"
echo "side: $out/$id-side.png"
echo "diff: $out/$id-diff.png"
