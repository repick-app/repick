// 생성 파일: Figma icon/* 레이어(download_assets SVG)를 react-native-svg로 옮겼다. 손으로 고치지 말고 다시 생성한다.
// 아이콘은 단색이라 stroke·fill 색을 color 하나로 받는다. 크기를 주지 않으면 Figma 레이어 크기(viewBox)로 그린다.
import Svg, { Path } from 'react-native-svg';

const ICONS = {
  'account': { size: 24, draw: (color: string) => (<>
    <Path d="M12 12C14.2091 12 16 10.2091 16 8C16 5.79086 14.2091 4 12 4C9.79086 4 8 5.79086 8 8C8 10.2091 9.79086 12 12 12Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M4 20C5.5 16 8.5 14 12 14C15.5 14 18.5 16 20 20" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'alert-18': { size: 18, draw: (color: string) => (<>
    <Path d="M9 15.75C12.7279 15.75 15.75 12.7279 15.75 9C15.75 5.27208 12.7279 2.25 9 2.25C5.27208 2.25 2.25 5.27208 2.25 9C2.25 12.7279 5.27208 15.75 9 15.75Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M9 5.25V9.75M9 12.375V12.75" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'alert-tri': { size: 18, draw: (color: string) => (<>
    <Path d="M9 3L15.75 15H2.25L9 3Z" stroke={color} strokeWidth="2" strokeLinejoin="round" fill="none" />
    <Path d="M9 7.5V10.5M9 12.75V13.125" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'alert': { size: 20, draw: (color: string) => (<>
    <Path d="M10 17.5C14.1421 17.5 17.5 14.1421 17.5 10C17.5 5.85786 14.1421 2.5 10 2.5C5.85786 2.5 2.5 5.85786 2.5 10C2.5 14.1421 5.85786 17.5 10 17.5Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M10 5.83333V10.8333M10 13.75V14.1667" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'back-bold': { size: 24, draw: (color: string) => (<>
    <Path d="M15 18L9 12L15 6" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'back': { size: 24, draw: (color: string) => (<>
    <Path d="M15 6L9 12L15 18" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'box-22': { size: 22, draw: (color: string) => (<>
    <Path d="M14.6667 4.125H7.33333C5.56142 4.125 4.125 5.56142 4.125 7.33333V14.6667C4.125 16.4386 5.56142 17.875 7.33333 17.875H14.6667C16.4386 17.875 17.875 16.4386 17.875 14.6667V7.33333C17.875 5.56142 16.4386 4.125 14.6667 4.125Z" stroke={color} strokeWidth="1.5" fill="none" />
  </>) },
  'box-tab': { size: 24, draw: (color: string) => (<>
    <Path d="M4 7H20V19H4V7Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M4 7L6 4H18L20 7" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M10 11H14" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'box': { size: 24, draw: (color: string) => (<>
    <Path d="M16 4.5H8C6.067 4.5 4.5 6.067 4.5 8V16C4.5 17.933 6.067 19.5 8 19.5H16C17.933 19.5 19.5 17.933 19.5 16V8C19.5 6.067 17.933 4.5 16 4.5Z" stroke={color} strokeWidth="1.5" fill="none" />
  </>) },
  'camera': { size: 22, draw: (color: string) => (<>
    <Path d="M3.66667 7.33333H6.41667L8.25 4.58333H13.75L15.5833 7.33333H18.3333V17.4167H3.66667V7.33333Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M11 15.125C12.7719 15.125 14.2083 13.6886 14.2083 11.9167C14.2083 10.1448 12.7719 8.70833 11 8.70833C9.22809 8.70833 7.79167 10.1448 7.79167 11.9167C7.79167 13.6886 9.22809 15.125 11 15.125Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'check-16': { size: 16, draw: (color: string) => (<>
    <Path d="M3.33333 8L6.66667 11.3333L12.6667 4.66667" stroke={color} strokeWidth="1.73333" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'check-alt': { size: 20, draw: (color: string) => (<>
    <Path d="M4.16667 10L8.33333 14.1667L15.8333 5.83333" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'check-circle-18': { size: 18, draw: (color: string) => (<>
    <Path d="M9 16.5C13.1421 16.5 16.5 13.1421 16.5 9C16.5 4.85786 13.1421 1.5 9 1.5C4.85786 1.5 1.5 4.85786 1.5 9C1.5 13.1421 4.85786 16.5 9 16.5Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M6.375 9L8.25 10.875L11.625 7.125" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'check-circle-44': { size: 44, draw: (color: string) => (<>
    <Path d="M22 40.3333C32.1252 40.3333 40.3333 32.1252 40.3333 22C40.3333 11.8748 32.1252 3.66667 22 3.66667C11.8748 3.66667 3.66667 11.8748 3.66667 22C3.66667 32.1252 11.8748 40.3333 22 40.3333Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M15.5833 22L20.1667 26.5833L28.4167 17.4167" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'check': { size: 18, draw: (color: string) => (<>
    <Path d="M3.75 9.375L7.125 12.75L14.25 5.625" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'chev-alt': { size: 20, draw: (color: string) => (<>
    <Path d="M7.5 5L12.5 10L7.5 15" stroke={color} strokeWidth="1.66667" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'chev-bold': { size: 20, draw: (color: string) => (<>
    <Path d="M7.5 15L12.5 10L7.5 5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'chev': { size: 20, draw: (color: string) => (<>
    <Path d="M7.5 5L12.5 10L7.5 15" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'chk-22': { size: 22, draw: (color: string) => (<>
    <Path d="M14.6667 3.66667H7.33333C5.30829 3.66667 3.66667 5.30829 3.66667 7.33333V14.6667C3.66667 16.6917 5.30829 18.3333 7.33333 18.3333H14.6667C16.6917 18.3333 18.3333 16.6917 18.3333 14.6667V7.33333C18.3333 5.30829 16.6917 3.66667 14.6667 3.66667Z" fill={color} />
    <Path d="M7.33333 11.4583L10.0833 14.2083L14.6667 8.70833" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'chk': { size: 24, draw: (color: string) => (<>
    <Path d="M16 4H8C5.79086 4 4 5.79086 4 8V16C4 18.2091 5.79086 20 8 20H16C18.2091 20 20 18.2091 20 16V8C20 5.79086 18.2091 4 16 4Z" fill={color} />
    <Path d="M8 12.5L11 15.5L16 9.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'clock': { size: 20, draw: (color: string) => (<>
    <Path d="M10 17.5C14.1421 17.5 17.5 14.1421 17.5 10C17.5 5.85786 14.1421 2.5 10 2.5C5.85786 2.5 2.5 5.85786 2.5 10C2.5 14.1421 5.85786 17.5 10 17.5Z" stroke={color} strokeWidth="1.66667" fill="none" />
    <Path d="M10 5.83333V10L12.5 11.6667" stroke={color} strokeWidth="1.66667" strokeLinecap="round" fill="none" />
  </>) },
  'copy-22': { size: 22, draw: (color: string) => (<>
    <Path d="M16.5 7.33333H9.16667C8.15414 7.33333 7.33333 8.15414 7.33333 9.16667V16.5C7.33333 17.5125 8.15414 18.3333 9.16667 18.3333H16.5C17.5125 18.3333 18.3333 17.5125 18.3333 16.5V9.16667C18.3333 8.15414 17.5125 7.33333 16.5 7.33333Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M14.6667 7.33333V4.58333C14.6667 4.34022 14.5701 4.10706 14.3982 3.93515C14.2263 3.76324 13.9931 3.66667 13.75 3.66667H4.58333C4.34022 3.66667 4.10706 3.76324 3.93515 3.93515C3.76324 4.10706 3.66667 4.34022 3.66667 4.58333V13.75C3.66667 13.9931 3.76324 14.2263 3.93515 14.3982C4.10706 14.5701 4.34022 14.6667 4.58333 14.6667H7.33333" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'copy': { size: 14, draw: (color: string) => (<>
    <Path d="M10.5 4.66667H5.83333C5.189 4.66667 4.66667 5.189 4.66667 5.83333V10.5C4.66667 11.1443 5.189 11.6667 5.83333 11.6667H10.5C11.1443 11.6667 11.6667 11.1443 11.6667 10.5V5.83333C11.6667 5.189 11.1443 4.66667 10.5 4.66667Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M9.33333 4.66667V2.91667C9.33333 2.76196 9.27187 2.61358 9.16248 2.50419C9.05308 2.39479 8.90471 2.33333 8.75 2.33333H2.91667C2.76196 2.33333 2.61358 2.39479 2.50419 2.50419C2.39479 2.61358 2.33333 2.76196 2.33333 2.91667V8.75C2.33333 8.90471 2.39479 9.05308 2.50419 9.16248C2.61358 9.27187 2.76196 9.33333 2.91667 9.33333H4.66667" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'done': { size: 40, draw: (color: string) => (<>
    <Path d="M20 38.3333C30.1252 38.3333 38.3333 30.1252 38.3333 20C38.3333 9.87478 30.1252 1.66667 20 1.66667C9.87478 1.66667 1.66667 9.87478 1.66667 20C1.66667 30.1252 9.87478 38.3333 20 38.3333Z" fill={color} />
    <Path d="M11.6667 20.8333L17 26.1667L28.3333 15" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'down-18': { size: 18, draw: (color: string) => (<>
    <Path d="M4.5 6.75L9 11.25L13.5 6.75" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'down-alt': { size: 20, draw: (color: string) => (<>
    <Path d="M5 7.5L10 12.5L15 7.5" stroke={color} strokeWidth="1.66667" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'down': { size: 14, draw: (color: string) => (<>
    <Path d="M3.5 5.25L7 8.75L10.5 5.25" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'download': { size: 18, draw: (color: string) => (<>
    <Path d="M15.75 11.25V14.25C15.75 14.6478 15.592 15.0294 15.3107 15.3107C15.0294 15.592 14.6478 15.75 14.25 15.75H3.75C3.35218 15.75 2.97064 15.592 2.68934 15.3107C2.40804 15.0294 2.25 14.6478 2.25 14.25V11.25" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M5.25 7.5L9 11.25L12.75 7.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M9 11.25V2.25" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'ext': { size: 14, draw: (color: string) => (<>
    <Path d="M11.0833 5.83333V2.91667H8.16667M11.0833 2.91667L6.41667 7.58333M10.5 8.16667V10.5C10.5 10.6547 10.4385 10.8031 10.3291 10.9125C10.2198 11.0219 10.0714 11.0833 9.91667 11.0833H3.5C3.34529 11.0833 3.19692 11.0219 3.08752 10.9125C2.97813 10.8031 2.91667 10.6547 2.91667 10.5V4.08333C2.91667 3.92862 2.97813 3.78025 3.08752 3.67085C3.19692 3.56146 3.34529 3.5 3.5 3.5H5.83333" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'eyeoff': { size: 18, draw: (color: string) => (<>
    <Path d="M2.25 2.25L15.75 15.75M7.95 4.575C8.29776 4.52494 8.64866 4.49987 9 4.5C12.75 4.5 15.75 9 15.75 9C15.1306 9.97902 14.3728 10.8632 13.5 11.625M4.875 5.625C3.225 6.75 2.25 9 2.25 9C2.25 9 5.25 13.5 9 13.5C10.193 13.4897 11.3603 13.1524 12.375 12.525" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'globe-22': { size: 22, draw: (color: string) => (<>
    <Path d="M11 19.25C15.5563 19.25 19.25 15.5563 19.25 11C19.25 6.44365 15.5563 2.75 11 2.75C6.44365 2.75 2.75 6.44365 2.75 11C2.75 15.5563 6.44365 19.25 11 19.25Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M2.75 11H19.25M11 2.75C13.75 5.95833 13.75 16.0417 11 19.25C8.25 16.0417 8.25 5.95833 11 2.75Z" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'globe': { size: 14, draw: (color: string) => (<>
    <Path d="M7 12.25C9.8995 12.25 12.25 9.8995 12.25 7C12.25 4.1005 9.8995 1.75 7 1.75C4.1005 1.75 1.75 4.1005 1.75 7C1.75 9.8995 4.1005 12.25 7 12.25Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M1.75 7H12.25M7 1.75C8.75 3.79167 8.75 10.2083 7 12.25C5.25 10.2083 5.25 3.79167 7 1.75Z" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'home': { size: 24, draw: (color: string) => (<>
    <Path d="M4 10.5L12 4L20 10.5V19C20 19.2652 19.8946 19.5196 19.7071 19.7071C19.5196 19.8946 19.2652 20 19 20H14.5V14.5H9.5V20H5C4.73478 20 4.48043 19.8946 4.29289 19.7071C4.10536 19.5196 4 19.2652 4 19V10.5Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" fill="none" />
  </>) },
  'image-20': { size: 20, draw: (color: string) => (<>
    <Path d="M15.8333 3.33333H4.16667C3.24619 3.33333 2.5 4.07953 2.5 5V15C2.5 15.9205 3.24619 16.6667 4.16667 16.6667H15.8333C16.7538 16.6667 17.5 15.9205 17.5 15V5C17.5 4.07953 16.7538 3.33333 15.8333 3.33333Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M7.5 10C8.42047 10 9.16667 9.25381 9.16667 8.33333C9.16667 7.41286 8.42047 6.66667 7.5 6.66667C6.57953 6.66667 5.83333 7.41286 5.83333 8.33333C5.83333 9.25381 6.57953 10 7.5 10Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M17.5 13.3333L13.3333 9.16667L4.16667 16.6667" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'image-26': { size: 26, draw: (color: string) => (<>
    <Path d="M20.5833 4.33333H5.41667C4.22005 4.33333 3.25 5.30338 3.25 6.5V19.5C3.25 20.6966 4.22005 21.6667 5.41667 21.6667H20.5833C21.78 21.6667 22.75 20.6966 22.75 19.5V6.5C22.75 5.30338 21.78 4.33333 20.5833 4.33333Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M9.75 13C10.9466 13 11.9167 12.03 11.9167 10.8333C11.9167 9.63672 10.9466 8.66667 9.75 8.66667C8.55338 8.66667 7.58333 9.63672 7.58333 10.8333C7.58333 12.03 8.55338 13 9.75 13Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M22.75 17.3333L17.3333 11.9167L5.41667 21.6667" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'image': { size: 22, draw: (color: string) => (<>
    <Path d="M17.4167 3.66667H4.58333C3.57081 3.66667 2.75 4.48748 2.75 5.5V16.5C2.75 17.5125 3.57081 18.3333 4.58333 18.3333H17.4167C18.4292 18.3333 19.25 17.5125 19.25 16.5V5.5C19.25 4.48748 18.4292 3.66667 17.4167 3.66667Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M8.25 11C9.26252 11 10.0833 10.1792 10.0833 9.16667C10.0833 8.15414 9.26252 7.33333 8.25 7.33333C7.23748 7.33333 6.41667 8.15414 6.41667 9.16667C6.41667 10.1792 7.23748 11 8.25 11Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M19.25 14.6667L14.6667 10.0833L4.58333 18.3333" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'info-bold': { size: 18, draw: (color: string) => (<>
    <Path d="M9 15.75C12.7279 15.75 15.75 12.7279 15.75 9C15.75 5.27208 12.7279 2.25 9 2.25C5.27208 2.25 2.25 5.27208 2.25 9C2.25 12.7279 5.27208 15.75 9 15.75Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M9 8.25V12M9 5.625V6" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'info': { size: 18, draw: (color: string) => (<>
    <Path d="M9 15.75C12.7279 15.75 15.75 12.7279 15.75 9C15.75 5.27208 12.7279 2.25 9 2.25C5.27208 2.25 2.25 5.27208 2.25 9C2.25 12.7279 5.27208 15.75 9 15.75Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M9 8.25V12.75M9 5.625V6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'link-18': { size: 18, draw: (color: string) => (<>
    <Path d="M7.5 10.5C8.06079 11.0497 8.81474 11.3576 9.6 11.3576C10.3853 11.3576 11.1392 11.0497 11.7 10.5L13.95 8.25C14.3833 7.67228 14.5936 6.95766 14.5425 6.23733C14.4913 5.517 14.182 4.83931 13.6713 4.32868C13.1607 3.81805 12.483 3.50874 11.7627 3.45755C11.0423 3.40636 10.3277 3.61671 9.75 4.05L9 4.8M10.5 7.5C9.93921 6.95032 9.18526 6.64243 8.4 6.64243C7.61474 6.64243 6.86079 6.95032 6.3 7.5L4.05 9.75C3.61671 10.3277 3.40636 11.0423 3.45755 11.7627C3.50874 12.483 3.81805 13.1607 4.32868 13.6713C4.83931 14.182 5.517 14.4913 6.23733 14.5425C6.95766 14.5936 7.67228 14.3833 8.25 13.95L9 13.2" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'link-20': { size: 20, draw: (color: string) => (<>
    <Path d="M8.33333 11.6667C8.64614 12.0214 9.03084 12.3054 9.46187 12.5C9.89291 12.6946 10.3604 12.7952 10.8333 12.7952C11.3063 12.7952 11.7738 12.6946 12.2048 12.5C12.6358 12.3054 13.0205 12.0214 13.3333 11.6667L15.8333 9.16667C16.4964 8.50362 16.8689 7.60435 16.8689 6.66667C16.8689 5.72898 16.4964 4.82971 15.8333 4.16667C15.1703 3.50363 14.271 3.13113 13.3333 3.13113C12.3957 3.13113 11.4964 3.50363 10.8333 4.16667L10 5" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M11.6667 8.33333C11.3539 7.97864 10.9692 7.69458 10.5381 7.5C10.1071 7.30542 9.63958 7.20479 9.16667 7.20479C8.69375 7.20479 8.22624 7.30542 7.79521 7.5C7.36417 7.69458 6.97947 7.97864 6.66667 8.33333L4.16667 10.8333C3.50363 11.4964 3.13113 12.3957 3.13113 13.3333C3.13113 14.271 3.50363 15.1703 4.16667 15.8333C4.82971 16.4964 5.72898 16.8689 6.66667 16.8689C7.60435 16.8689 8.50362 16.4964 9.16667 15.8333L10 15" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'link': { size: 22, draw: (color: string) => (<>
    <Path d="M9.16667 12.8333C9.51075 13.2235 9.93392 13.536 10.4081 13.75C10.8822 13.964 11.3965 14.0747 11.9167 14.0747C12.4369 14.0747 12.9511 13.964 13.4253 13.75C13.8994 13.536 14.3226 13.2235 14.6667 12.8333L17.4167 10.0833C18.146 9.35399 18.5558 8.36478 18.5558 7.33333C18.5558 6.30188 18.146 5.31268 17.4167 4.58333C16.6873 3.85399 15.6981 3.44425 14.6667 3.44425C13.6352 3.44425 12.646 3.85399 11.9167 4.58333L11 5.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M12.8333 9.16667C12.4892 8.77651 12.0661 8.46403 11.5919 8.25C11.1178 8.03597 10.6035 7.92527 10.0833 7.92527C9.56312 7.92527 9.04887 8.03597 8.57473 8.25C8.10059 8.46403 7.67742 8.77651 7.33333 9.16667L4.58333 11.9167C3.85399 12.646 3.44425 13.6352 3.44425 14.6667C3.44425 15.6981 3.85399 16.6873 4.58333 17.4167C5.31268 18.146 6.30188 18.5558 7.33333 18.5558C8.36478 18.5558 9.35399 18.146 10.0833 17.4167L11 16.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'lock': { size: 14, draw: (color: string) => (<>
    <Path d="M9.91667 6.41667H4.08333C3.439 6.41667 2.91667 6.939 2.91667 7.58333V10.5C2.91667 11.1443 3.439 11.6667 4.08333 11.6667H9.91667C10.561 11.6667 11.0833 11.1443 11.0833 10.5V7.58333C11.0833 6.939 10.561 6.41667 9.91667 6.41667Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M4.66667 6.41667V4.66667C4.66667 4.04783 4.9125 3.45434 5.35008 3.01675C5.78767 2.57917 6.38116 2.33333 7 2.33333C7.61884 2.33333 8.21233 2.57917 8.64992 3.01675C9.0875 3.45434 9.33333 4.04783 9.33333 4.66667V6.41667" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'logo-google': { size: 18, draw: (color: string) => (<>
    <Path d="M8.99999 3.5625C10.3275 3.5625 11.5162 4.02 12.4537 4.9125L15.0225 2.34375C13.4625 0.8925 11.4262 0 8.99999 0C5.48249 0 2.44124 2.0175 0.959991 4.9575L3.95249 7.27875C4.66124 5.145 6.65249 3.5625 8.99999 3.5625Z" fill="#EA4335" />
    <Path d="M17.6175 9.20625C17.6175 8.6175 17.5612 8.0475 17.475 7.5H9V10.8825H13.8525C13.635 11.9925 13.005 12.9375 12.06 13.575L14.9588 15.825C16.65 14.2575 17.6175 11.94 17.6175 9.20625Z" fill="#4285F4" />
    <Path d="M3.94875 10.7213C3.76875 10.1775 3.66375 9.60002 3.66375 9.00002C3.66375 8.40002 3.765 7.82252 3.94875 7.27877L0.95625 4.95752C0.345 6.17252 0 7.54502 0 9.00002C0 10.455 0.345 11.8275 0.96 13.0425L3.94875 10.7213Z" fill="#FBBC05" />
    <Path d="M8.99999 18C11.43 18 13.4737 17.2013 14.9587 15.8213L12.06 13.5713C11.2537 14.115 10.215 14.4338 8.99999 14.4338C6.65249 14.4338 4.66124 12.8513 3.94874 10.7175L0.956238 13.0388C2.44124 15.9825 5.48249 18 8.99999 18Z" fill="#34A853" />
  </>) },
  'logo-kakao': { size: 18, draw: (color: string) => (<>
    <Path fillRule="evenodd" clipRule="evenodd" d="M9 0.599976C4.02944 0.599976 0 3.71296 0 7.55226C0 9.94 1.55842 12.0452 3.93154 13.2971L2.93305 16.9445C2.84483 17.2667 3.21343 17.5236 3.49648 17.3369L7.87336 14.4483C8.24272 14.4842 8.61808 14.5046 9 14.5046C13.9706 14.5046 18 11.3916 18 7.55226C18 3.71296 13.9706 0.599976 9 0.599976Z" fill="black" />
  </>) },
  'logout': { size: 20, draw: (color: string) => (<>
    <Path d="M12.5 3.33333H15.8333V16.6667H12.5M8.33333 13.3333L5 10L8.33333 6.66667M5 10H13.3333" stroke={color} strokeWidth="1.66667" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'map-pin': { size: 16, draw: (color: string) => (<>
    <Path d="M8 14C8 14 4 10.3333 4 7.33333C4 6.27247 4.42143 5.25505 5.17157 4.50491C5.92172 3.75476 6.93913 3.33333 8 3.33333C9.06087 3.33333 10.0783 3.75476 10.8284 4.50491C11.5786 5.25505 12 6.27247 12 7.33333C12 10.3333 8 14 8 14Z" stroke={color} strokeWidth="1.33333" fill="none" />
    <Path d="M8 8.66667C8.73638 8.66667 9.33333 8.06971 9.33333 7.33333C9.33333 6.59695 8.73638 6 8 6C7.26362 6 6.66667 6.59695 6.66667 7.33333C6.66667 8.06971 7.26362 8.66667 8 8.66667Z" stroke={color} strokeWidth="1.33333" fill="none" />
  </>) },
  'more-20': { size: 20, draw: (color: string) => (<>
    <Path d="M4.16667 11.3333C4.90305 11.3333 5.5 10.7364 5.5 10C5.5 9.26362 4.90305 8.66667 4.16667 8.66667C3.43029 8.66667 2.83333 9.26362 2.83333 10C2.83333 10.7364 3.43029 11.3333 4.16667 11.3333Z" fill={color} />
    <Path d="M10 11.3333C10.7364 11.3333 11.3333 10.7364 11.3333 10C11.3333 9.26362 10.7364 8.66667 10 8.66667C9.26362 8.66667 8.66667 9.26362 8.66667 10C8.66667 10.7364 9.26362 11.3333 10 11.3333Z" fill={color} />
    <Path d="M15.8333 11.3333C16.5697 11.3333 17.1667 10.7364 17.1667 10C17.1667 9.26362 16.5697 8.66667 15.8333 8.66667C15.097 8.66667 14.5 9.26362 14.5 10C14.5 10.7364 15.097 11.3333 15.8333 11.3333Z" fill={color} />
  </>) },
  'more-bold': { size: 24, draw: (color: string) => (<>
    <Path d="M5 13.8C5.99411 13.8 6.8 12.9941 6.8 12C6.8 11.0059 5.99411 10.2 5 10.2C4.00589 10.2 3.2 11.0059 3.2 12C3.2 12.9941 4.00589 13.8 5 13.8Z" fill={color} />
    <Path d="M12 13.8C12.9941 13.8 13.8 12.9941 13.8 12C13.8 11.0059 12.9941 10.2 12 10.2C11.0059 10.2 10.2 11.0059 10.2 12C10.2 12.9941 11.0059 13.8 12 13.8Z" fill={color} />
    <Path d="M19 13.8C19.9941 13.8 20.8 12.9941 20.8 12C20.8 11.0059 19.9941 10.2 19 10.2C18.0059 10.2 17.2 11.0059 17.2 12C17.2 12.9941 18.0059 13.8 19 13.8Z" fill={color} />
  </>) },
  'more': { size: 24, draw: (color: string) => (<>
    <Path d="M5 13C5.55228 13 6 12.5523 6 12C6 11.4477 5.55228 11 5 11C4.44772 11 4 11.4477 4 12C4 12.5523 4.44772 13 5 13Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M19 13C19.5523 13 20 12.5523 20 12C20 11.4477 19.5523 11 19 11C18.4477 11 18 11.4477 18 12C18 12.5523 18.4477 13 19 13Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'off': { size: 22, draw: (color: string) => (<>
    <Path d="M14.2083 4.675C13.3849 4.08358 12.414 3.73129 11.4028 3.65702C10.3917 3.58275 9.37976 3.7894 8.47872 4.25415C7.57768 4.7189 6.82263 5.42366 6.29697 6.29058C5.77131 7.15749 5.4955 8.15284 5.5 9.16667C5.5 14.2083 11 19.25 11 19.25C11 19.25 16.5 14.2083 16.5 9.16667M3.66667 3.66667L18.3333 18.3333" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'okc': { size: 36, draw: (color: string) => (<>
    <Path d="M18 31.5C25.4558 31.5 31.5 25.4558 31.5 18C31.5 10.5442 25.4558 4.5 18 4.5C10.5442 4.5 4.5 10.5442 4.5 18C4.5 25.4558 10.5442 31.5 18 31.5Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M12 18.75L16.5 23.25L24 14.25" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'pencil': { size: 14, draw: (color: string) => (<>
    <Path d="M2.33333 11.6667H4.66667L11.0833 5.25L8.75 2.91667L2.33333 9.33333V11.6667Z" stroke={color} strokeWidth="2" strokeLinejoin="round" fill="none" />
  </>) },
  'pin-16': { size: 16, draw: (color: string) => (<>
    <Path d="M8 14C8 14 3.33333 9.86667 3.33333 6.33333C3.33333 5.09566 3.825 3.90867 4.70017 3.0335C5.57534 2.15833 6.76232 1.66667 8 1.66667C9.23768 1.66667 10.4247 2.15833 11.2998 3.0335C12.175 3.90867 12.6667 5.09566 12.6667 6.33333C12.6667 9.86667 8 14 8 14Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M8 8C8.92047 8 9.66667 7.25381 9.66667 6.33333C9.66667 5.41286 8.92047 4.66667 8 4.66667C7.07953 4.66667 6.33333 5.41286 6.33333 6.33333C6.33333 7.25381 7.07953 8 8 8Z" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'pin': { size: 18, draw: (color: string) => (<>
    <Path d="M9 15.75C9 15.75 3.75 11.1 3.75 7.125C3.75 5.73261 4.30312 4.39726 5.28769 3.41269C6.27226 2.42812 7.60761 1.875 9 1.875C10.3924 1.875 11.7277 2.42812 12.7123 3.41269C13.6969 4.39726 14.25 5.73261 14.25 7.125C14.25 11.1 9 15.75 9 15.75Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M9 9C10.0355 9 10.875 8.16053 10.875 7.125C10.875 6.08947 10.0355 5.25 9 5.25C7.96447 5.25 7.125 6.08947 7.125 7.125C7.125 8.16053 7.96447 9 9 9Z" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'plus': { size: 18, draw: (color: string) => (<>
    <Path d="M3.75 9H14.25" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M9 3.75V14.25" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'redo': { size: 22, draw: (color: string) => (<>
    <Path d="M18.3333 11C18.3362 12.6995 17.7486 14.3473 16.6711 15.6616C15.5936 16.9759 14.093 17.8752 12.4259 18.2056C10.7588 18.5361 9.0287 18.2773 7.53131 17.4734C6.03391 16.6695 4.86222 15.3705 4.21653 13.7983C3.57084 12.2262 3.49125 10.4787 3.99136 8.85437C4.49146 7.23007 5.54022 5.82991 6.95834 4.89323C8.37646 3.95655 10.0759 3.54151 11.7661 3.71907C13.4564 3.89662 15.0325 4.65575 16.225 5.86667M18.3333 3.66667V8.25H13.75" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'retry': { size: 22, draw: (color: string) => (<>
    <Path d="M18.3333 11C18.3362 12.6995 17.7486 14.3473 16.6711 15.6616C15.5936 16.9759 14.093 17.8752 12.4259 18.2056C10.7588 18.5361 9.0287 18.2773 7.53131 17.4734C6.03391 16.6695 4.86222 15.3705 4.21653 13.7983C3.57084 12.2262 3.49125 10.4787 3.99136 8.85437C4.49146 7.23007 5.54022 5.82991 6.95834 4.89323C8.37646 3.95655 10.0759 3.54151 11.7661 3.71907C13.4564 3.89662 15.0325 4.65575 16.225 5.86667M18.3333 3.66667V8.25H13.75" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'scope': { size: 18, draw: (color: string) => (<>
    <Path d="M12.75 3H5.25C4.00736 3 3 4.00736 3 5.25V12.75C3 13.9926 4.00736 15 5.25 15H12.75C13.9926 15 15 13.9926 15 12.75V5.25C15 4.00736 13.9926 3 12.75 3Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M6.75 9L8.25 10.5L11.25 7.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'search-18': { size: 18, draw: (color: string) => (<>
    <Path d="M8.25 13.125C10.9424 13.125 13.125 10.9424 13.125 8.25C13.125 5.55761 10.9424 3.375 8.25 3.375C5.55761 3.375 3.375 5.55761 3.375 8.25C3.375 10.9424 5.55761 13.125 8.25 13.125Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M12 12L15 15" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'search-alt': { size: 20, draw: (color: string) => (<>
    <Path d="M9.16667 14.5833C12.1582 14.5833 14.5833 12.1582 14.5833 9.16667C14.5833 6.17512 12.1582 3.75 9.16667 3.75C6.17512 3.75 3.75 6.17512 3.75 9.16667C3.75 12.1582 6.17512 14.5833 9.16667 14.5833Z" stroke={color} strokeWidth="1.66667" fill="none" />
    <Path d="M13.3333 13.3333L16.6667 16.6667" stroke={color} strokeWidth="1.66667" strokeLinecap="round" fill="none" />
  </>) },
  'search': { size: 20, draw: (color: string) => (<>
    <Path d="M9.16667 15C12.3883 15 15 12.3883 15 9.16667C15 5.94501 12.3883 3.33333 9.16667 3.33333C5.94501 3.33333 3.33333 5.94501 3.33333 9.16667C3.33333 12.3883 5.94501 15 9.16667 15Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M16.6667 16.6667L13.75 13.75" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'sliders-2': { size: 20, draw: (color: string) => (<>
    <Path d="M3.33333 5.83333H11.6667M15 5.83333H16.6667M3.33333 14.1667H6.66667M10 14.1667H16.6667" stroke={color} strokeWidth="1.66667" strokeLinecap="round" fill="none" />
    <Path d="M13.3333 7.5C14.2538 7.5 15 6.75381 15 5.83333C15 4.91286 14.2538 4.16667 13.3333 4.16667C12.4129 4.16667 11.6667 4.91286 11.6667 5.83333C11.6667 6.75381 12.4129 7.5 13.3333 7.5Z" stroke={color} strokeWidth="1.66667" fill="none" />
    <Path d="M8.33333 15.8333C9.25381 15.8333 10 15.0871 10 14.1667C10 13.2462 9.25381 12.5 8.33333 12.5C7.41286 12.5 6.66667 13.2462 6.66667 14.1667C6.66667 15.0871 7.41286 15.8333 8.33333 15.8333Z" stroke={color} strokeWidth="1.66667" fill="none" />
  </>) },
  'sliders-22': { size: 22, draw: (color: string) => (<>
    <Path d="M3.66667 5.5H12.8333M16.5 5.5H18.3333M3.66667 11H7.33333M11 11H18.3333M3.66667 16.5H14.6667" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M14.6667 7.33333C15.6792 7.33333 16.5 6.51252 16.5 5.5C16.5 4.48748 15.6792 3.66667 14.6667 3.66667C13.6541 3.66667 12.8333 4.48748 12.8333 5.5C12.8333 6.51252 13.6541 7.33333 14.6667 7.33333Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M9.16667 12.8333C10.1792 12.8333 11 12.0125 11 11C11 9.98748 10.1792 9.16667 9.16667 9.16667C8.15414 9.16667 7.33333 9.98748 7.33333 11C7.33333 12.0125 8.15414 12.8333 9.16667 12.8333Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M16.5 18.3333C17.5125 18.3333 18.3333 17.5125 18.3333 16.5C18.3333 15.4875 17.5125 14.6667 16.5 14.6667C15.4875 14.6667 14.6667 15.4875 14.6667 16.5C14.6667 17.5125 15.4875 18.3333 16.5 18.3333Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'sliders': { size: 20, draw: (color: string) => (<>
    <Path d="M3.33333 5H11.6667M15 5H16.6667M3.33333 10H6.66667M10 10H16.6667M3.33333 15H13.3333" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M13.3333 6.66667C14.2538 6.66667 15 5.92047 15 5C15 4.07953 14.2538 3.33333 13.3333 3.33333C12.4129 3.33333 11.6667 4.07953 11.6667 5C11.6667 5.92047 12.4129 6.66667 13.3333 6.66667Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M8.33333 11.6667C9.25381 11.6667 10 10.9205 10 10C10 9.07953 9.25381 8.33333 8.33333 8.33333C7.41286 8.33333 6.66667 9.07953 6.66667 10C6.66667 10.9205 7.41286 11.6667 8.33333 11.6667Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M15 16.6667C15.9205 16.6667 16.6667 15.9205 16.6667 15C16.6667 14.0795 15.9205 13.3333 15 13.3333C14.0795 13.3333 13.3333 14.0795 13.3333 15C13.3333 15.9205 14.0795 16.6667 15 16.6667Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'spark-16': { size: 16, draw: (color: string) => (<>
    <Path d="M8 2.66667V5.33333M8 10.6667V13.3333M2.66667 8H5.33333M10.6667 8H13.3333M4.66667 4.66667L6 6M10 10L11.3333 11.3333M11.3333 4.66667L10 6M6 10L4.66667 11.3333" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'spark': { size: 20, draw: (color: string) => (<>
    <Path d="M10 3.33333V6.66667M10 13.3333V16.6667M3.33333 10H6.66667M13.3333 10H16.6667M5.83333 5.83333L7.5 7.5M12.5 12.5L14.1667 14.1667M14.1667 5.83333L12.5 7.5M7.5 12.5L5.83333 14.1667" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'stack': { size: 24, draw: (color: string) => (<>
    <Path d="M18 9H6C4.89543 9 4 9.89543 4 11V18C4 19.1046 4.89543 20 6 20H18C19.1046 20 20 19.1046 20 18V11C20 9.89543 19.1046 9 18 9Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M6 6H18M8 3H16" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'target-tab': { size: 24, draw: (color: string) => (<>
    <Path d="M12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4C7.58172 4 4 7.58172 4 12C4 16.4183 7.58172 20 12 20Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M12 15C13.6569 15 15 13.6569 15 12C15 10.3431 13.6569 9 12 9C10.3431 9 9 10.3431 9 12C9 13.6569 10.3431 15 12 15Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'target': { size: 36, draw: (color: string) => (<>
    <Path d="M18 30C24.6274 30 30 24.6274 30 18C30 11.3726 24.6274 6 18 6C11.3726 6 6 11.3726 6 18C6 24.6274 11.3726 30 18 30Z" stroke={color} strokeWidth="2" fill="none" />
    <Path d="M18 22.5C20.4853 22.5 22.5 20.4853 22.5 18C22.5 15.5147 20.4853 13.5 18 13.5C15.5147 13.5 13.5 15.5147 13.5 18C13.5 20.4853 15.5147 22.5 18 22.5Z" stroke={color} strokeWidth="2" fill="none" />
  </>) },
  'text': { size: 22, draw: (color: string) => (<>
    <Path d="M4.58333 5.5H17.4167M4.58333 10.0833H17.4167M4.58333 14.6667H12.8333" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'trash': { size: 20, draw: (color: string) => (<>
    <Path d="M3.33333 5.83333H16.6667M7.5 5.83333V3.33333H12.5V5.83333M5 5.83333L5.83333 16.6667H14.1667L15 5.83333" stroke={color} strokeWidth="1.66667" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'video': { size: 22, draw: (color: string) => (<>
    <Path d="M12.8333 5.5H3.66667C2.65414 5.5 1.83333 6.32081 1.83333 7.33333V14.6667C1.83333 15.6792 2.65414 16.5 3.66667 16.5H12.8333C13.8459 16.5 14.6667 15.6792 14.6667 14.6667V7.33333C14.6667 6.32081 13.8459 5.5 12.8333 5.5Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M20.1667 7.33333L14.6667 11L20.1667 14.6667V7.33333Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'wifi': { size: 20, draw: (color: string) => (<>
    <Path d="M1.66667 7.5C3.95843 5.45019 6.92528 4.31695 10 4.31695C13.0747 4.31695 16.0416 5.45019 18.3333 7.5M4.16667 10.4167C5.72441 8.88978 7.81873 8.03452 10 8.03452C12.1813 8.03452 14.2756 8.88978 15.8333 10.4167M7.08333 13.3333C7.8622 12.5699 8.90936 12.1423 10 12.1423C11.0906 12.1423 12.1378 12.5699 12.9167 13.3333" stroke={color} strokeWidth="1.66667" strokeLinecap="round" fill="none" />
    <Path d="M10 17.25C10.5523 17.25 11 16.8023 11 16.25C11 15.6977 10.5523 15.25 10 15.25C9.44772 15.25 9 15.6977 9 16.25C9 16.8023 9.44772 17.25 10 17.25Z" fill={color} />
  </>) },
  'x-18': { size: 18, draw: (color: string) => (<>
    <Path d="M5.25 5.25L12.75 12.75M12.75 5.25L5.25 12.75" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
  'x-22': { size: 22, draw: (color: string) => (<>
    <Path d="M16.5 5.5L5.5 16.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M5.5 5.5L16.5 16.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'x-24': { size: 24, draw: (color: string) => (<>
    <Path d="M18 6L6 18" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M6 6L18 18" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>) },
  'x': { size: 14, draw: (color: string) => (<>
    <Path d="M4.08333 4.08333L9.91667 9.91667M9.91667 4.08333L4.08333 9.91667" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>) },
};

export type IconName = keyof typeof ICONS;

/** color는 단색 아이콘의 색이다. logo-* 로고는 제 색을 그대로 쓴다. */
export function Icon({ name, color = 'currentColor', size }: { name: IconName; color?: string; size?: number }) {
  const icon = ICONS[name];
  const s = size ?? icon.size;
  return (
    <Svg width={s} height={s} viewBox={`0 0 ${icon.size} ${icon.size}`} accessible={false}>
      {icon.draw(color)}
    </Svg>
  );
}
