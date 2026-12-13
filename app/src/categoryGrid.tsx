import { router } from 'expo-router';
import { categoryEmoji, categoryPreview } from './core/categories';
import type { Group } from './core/groups';
import type { Card } from './materials';
import { features } from './features';
import { TileGrid } from './tiles';

/**
 * 기능 ‘카테고리 보관함’(features.categoryLibrary): 보관함의 그룹(종류·지역·출처)을 카테고리 타일로 보인다.
 * 자료가 가장 많은 카테고리는 맨 위에 크게, 나머지는 두 칸씩 놓는다. 타일을 누르면 그 카테고리 화면으로 간다.
 * 카테고리는 사용자가 만들지 않는다. AI가 정리한 값으로 나뉘고 자료가 늘면 따라 바뀐다.
 */
export function CategoryGrid({ view, groups }: { view: string; groups: Group<Card>[] }) {
  return (
    <TileGrid
      heroNote={features.agentWords ? '가장 많이 맡기셨어요' : '가장 많이 저장했어요'}
      tiles={groups.map((group) => ({
        key: group.name,
        emoji: categoryEmoji(view, group.name),
        name: group.name,
        count: group.cards.length,
        preview: categoryPreview(group),
        onPress: () => router.push({ pathname: '/category', params: { view, name: group.name } }),
      }))}
    />
  );
}
