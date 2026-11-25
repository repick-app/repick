import { features } from './features';

/**
 * 말 통일(features.agentWords): 에이전트에게 건네는 일은 ‘맡기기’, 에이전트가 하겠다는 일은 ‘~할게요’로 말한다.
 * 켜져 있으면 앞의 말(agent), 꺼져 있으면 원래 말(plain)을 돌려준다. 화면은 문구 자리에 word(…)를 쓴다.
 */
export const word = (agent: string, plain: string) => (features.agentWords ? agent : plain);
