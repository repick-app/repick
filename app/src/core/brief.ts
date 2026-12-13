/** 홈 머리에서 에이전트가 말할 자료 수 */
export type BriefCounts = {
  /** 맡아 둔 자료 전체 */
  total: number;
  /** 오늘 저장한 자료 */
  today: number;
  /** 지금 정리하고 있는 자료 */
  processing: number;
  /** 아직 기기에만 있는 자료(연결·로그인·공간을 기다린다) */
  unsent: number;
  /** AI 사용 한도 때문에 정리를 기다리는 자료 */
  waiting: number;
  /** 정리하지 못한 자료 */
  problem: number;
};

/**
 * 홈 머리의 에이전트 한마디: 지금 무엇을 맡고 있고 무엇을 하고 있는지 자료 수로 말한다(모델을 쓰지 않는다).
 * 제목은 맡아 둔 자료 수, 아랫줄은 오늘 받은 것 → 하고 있는 일 → 못 한 일 순서다. 할 일이 없으면 ‘모두 정리해 두었어요’.
 */
export function briefText(c: BriefCounts): { title: string; line: string } {
  if (c.total === 0) {
    return {
      title: '기억해 둘 것을 맡겨 주세요',
      line: '적거나 찍어서 맡기면 무엇인지 알아보고 정리해 둘게요. 찾을 때는 기억나는 단어만 있으면 돼요.',
    };
  }
  const parts: string[] = [];
  if (c.today > 0) parts.push(`오늘 ${c.today}개를 받았어요`);
  if (c.processing > 0) parts.push(`${c.processing}개를 정리하고 있어요`);
  if (c.unsent > 0) parts.push(`${c.unsent}개는 기기에 두었다가 보낼게요`);
  if (c.waiting > 0) parts.push(`${c.waiting}개는 정리할 차례를 기다려요`);
  if (c.problem > 0) parts.push(`${c.problem}개는 정리하지 못했어요`);
  if (c.processing + c.unsent + c.waiting + c.problem === 0) parts.push('모두 정리해 두었어요');
  return { title: `자료 ${c.total}개를 맡아 두고 있어요`, line: `${parts.join('. ')}.` };
}
