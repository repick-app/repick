import { Image } from 'react-native';
import { features } from './features';
import { Icon, type IconName } from './icons';
import { size } from './ui';

/**
 * 기능 ‘에이전트 표시’(features.agentMark): 에이전트가 말하는 자리(한마디·제안·알림)의 표시를 로고의 종이 한 장으로 바꾼다.
 * 로고는 내려놓은 종이의 모서리를 들어 다시 집는 모습이고, 그 종이가 이 앱의 에이전트다(맡겨 두면 다시 집어 준다).
 * 꺼져 있으면 원래 아이콘(icon)을 그대로 그린다. 로고 그림은 바깥 여백이 있어 아이콘보다 한 단계 크게 놓는다.
 */
export function AgentMark({ icon, color, small }: { icon: IconName; color: string; small?: boolean }) {
  if (!features.agentMark) return <Icon name={icon} color={color} size={small ? undefined : size.iconSmall} />;
  const box = small ? size.icon22 : size.icon26;
  return (
    <Image
      source={require('../assets/figma/logo-symbol.png')}
      style={{ width: box, height: box }}
      accessibilityIgnoresInvertColors
      // 꾸밈 그림이라 읽어 주지 않는다(옆의 글이 뜻을 전한다).
      accessible={false}
    />
  );
}
