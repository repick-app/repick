import type { ReactNode } from 'react';
import type { Fixture } from '../fixture';
import { deletion } from './deletion';
import { g10 } from './g10';
import { g3 } from './g3';
import { g4 } from './g4';
import { g8 } from './g8';
import { home } from './home';
import { library } from './library';
import { material } from './material';
import { review } from './review';
import { share } from './share';
import { targets } from './targets';

/** 디자인 확인 화면에 올린 Figma 프레임. 키는 프레임 ID(‘50:438’)다. */
export type Frame = { fixture: Fixture; render: () => ReactNode };

// 묶음(G1~G11)마다 파일 하나를 두고 여기에 펼쳐 넣는다.
export const FRAMES: Record<string, Frame> = {
  ...home,
  ...library,
  ...material,
  ...deletion,
  ...targets,
  ...review,
  ...share,
  ...g3,
  ...g4,
  ...g8,
  ...g10,
};
