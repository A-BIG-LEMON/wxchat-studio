import { useId, type CSSProperties, type ReactNode } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
  strokeWidth?: number;
  style?: CSSProperties;
}

function Svg({
  children,
  size = 18,
  className,
  strokeWidth = 1.8,
  style,
  viewBox = '0 0 24 24',
  fill = 'none',
}: IconProps & { children: ReactNode; viewBox?: string; fill?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill={fill}
      className={className}
      style={style}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function BackChevron(p: IconProps) {
  return (
    <Svg {...p} strokeWidth={p.strokeWidth ?? 2.1}>
      <path d="M15 4.5 7.5 12 15 19.5" />
    </Svg>
  );
}

export function MoreDots(p: IconProps) {
  return (
    <svg width={p.size ?? 22} height={p.size ?? 22} viewBox="0 0 24 24" fill="currentColor" className={p.className} style={p.style} aria-hidden="true">
      <circle cx="5" cy="12" r="1.65" />
      <circle cx="12" cy="12" r="1.65" />
      <circle cx="19" cy="12" r="1.65" />
    </svg>
  );
}

export function MuteBell({ size = 15, className }: IconProps) {
  const cutoutId = `pc-mute-bell-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <defs>
        <mask id={cutoutId} maskUnits="userSpaceOnUse" x="0" y="0" width="20" height="20">
          <rect width="20" height="20" fill="#fff" />
          <path d="M3.1 2.4 16.9 17.6" stroke="#000" strokeWidth="4.3" strokeLinecap="round" />
        </mask>
      </defs>
      <g fill="currentColor" mask={`url(#${cutoutId})`}>
        <path d="M10 1.75c-.69 0-1.25.56-1.25 1.25 0 .14.025.275.07.405C6.77 4.0 5.35 5.86 5.35 8.35c0 2.34-.37 3.82-.97 4.82-.39.65.08 1.48.85 1.48h9.54c.77 0 1.24-.83.85-1.48-.6-1-.97-2.48-.97-4.82 0-2.49-1.42-4.35-3.47-4.945A1.25 1.25 0 0 0 10 1.75Z" />
        <path d="M8.02 15.42a2.06 2.06 0 0 0 3.96 0H8.02Z" />
      </g>
      <path d="M3.1 2.4 16.9 17.6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

export function Bolt(p: IconProps) {
  return (
    <svg width={p.size ?? 11} height={p.size ?? 11} viewBox="0 0 24 24" fill="currentColor" className={p.className} style={p.style} aria-hidden="true">
      <path d="M13.6 1.5 4.8 13.2h5.7l-1 9.3 9.5-12.6h-6.1l.7-8.4Z" />
    </svg>
  );
}

export function SignalBars({ level, className }: { level: number; className?: string }) {
  const heights = [4.5, 7, 9.5, 12];
  return (
    <svg className={className} width="18" height="13" viewBox="0 0 18 13" fill="currentColor" aria-hidden="true">
      {heights.map((h, i) => (
        <rect key={h} x={i * 4.7} y={12 - h} width="3.1" height={h} rx="0.9" opacity={i < level ? 1 : 0.22} />
      ))}
    </svg>
  );
}

export function WifiIcon({ bars, size = 19, className }: { bars: number; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size * 0.78} viewBox="0 0 24 19" fill="none" aria-hidden="true">
      <path d="M12 16.8a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4Z" fill="currentColor" />
      <path d="M6.7 10.8a7.5 7.5 0 0 1 10.6 0" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" opacity={bars >= 1 ? 1 : 0.22} />
      <path d="M3 7a12 12 0 0 1 18 0" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" opacity={bars >= 2 ? 1 : 0.22} />
      <path d="M9.8 13.8a3.2 3.2 0 0 1 4.4 0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity={bars >= 3 ? 1 : 0.22} />
    </svg>
  );
}

/**
 * Native chat-toolbar glyphs decoded from the authorized IPA's Assets.car.
 * These are the catalog's own @3x renditions (SwitchToVoice / ToolViewKeyboard),
 * not SVG approximations. The keyboard has a separate white-on-transparent
 * rendition for dark mode; CSS selects it using the phone's theme attribute.
 */
const WECHAT_NATIVE_ICONS = '/wechat-native';

export function VoiceButtonIcon({ size = 28, className }: IconProps) {
  const classes = ['wechat-native-icon', 'wechat-native-voice', className].filter(Boolean).join(' ');
  return (
    <img
      src={`${WECHAT_NATIVE_ICONS}/SwitchToVoice@3x.png`}
      width={size}
      height={size}
      className={classes}
      draggable={false}
      alt=""
      aria-hidden="true"
      data-wechat-rendition="SwitchToVoice@3x"
    />
  );
}

export function KeyboardIcon({ size = 35, className }: IconProps) {
  const classes = ['wechat-native-icon', 'wechat-native-keyboard', className].filter(Boolean).join(' ');
  return (
    <span className={classes} style={{ width: size, height: size }} aria-hidden="true">
      <img
        src={`${WECHAT_NATIVE_ICONS}/ToolViewKeyboard@3x.png`}
        width={size}
        height={size}
        className="wechat-native-keyboard-light"
        draggable={false}
        alt=""
        data-wechat-rendition="ToolViewKeyboard@3x"
      />
      <img
        src={`${WECHAT_NATIVE_ICONS}/ToolViewKeyboard_dark@3x.png`}
        width={size}
        height={size}
        className="wechat-native-keyboard-dark"
        draggable={false}
        alt=""
        data-wechat-rendition="ToolViewKeyboard_dark@3x"
      />
    </span>
  );
}

/**
 * The iOS catalog calls the toolbar smiley/plus through internal glyphs and
 * does not export them as PNG renditions. These two symbols use the original
 * vector geometry from the authorized WeChat APK instead:
 *   res/drawable/smile_regular.xml        (24dp, viewport 24)
 *   res/drawable/plus_circle_regular.xml (24dp, viewport 24)
 * Only the paint is bound to currentColor so light/dark phone styles apply.
 * Keep the path data verbatim; do not replace it with a traced approximation.
 */
export function SmileyIcon({ size = 28, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" data-wechat-vector="smile_regular">
      <path fillRule="evenodd" clipRule="evenodd" d="M12,2C17.523,2 22,6.477 22,12S17.523,22 12,22 2,17.523 2,12 6.477,2 12,2M12,3.2C7.14,3.2 3.2,7.14 3.2,12S7.14,20.8 12,20.8 20.8,16.86 20.8,12 16.86,3.2 12,3.2M8.5,10.5C9.328,10.5 10,9.828 10,9S9.328,7.5 8.5,7.5 7,8.172 7,9 7.672,10.5 8.5,10.5M15.5,10.5C16.328,10.5 17,9.828 17,9S16.328,7.5 15.5,7.5 14,8.172 14,9 14.672,10.5 15.5,10.5M12,18.5C15.314,18.5 18,15.814 18,12.5H6L6.004,12.725C6.122,15.934 8.762,18.5 12,18.5M7.352,13.7H16.648L16.576,13.953C15.96,15.894 14.144,17.3 12,17.3L11.78,17.295C9.662,17.199 7.894,15.729 7.363,13.747z" />
    </svg>
  );
}

export function PlusCircleIcon({ size = 28, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" data-wechat-vector="plus_circle_regular">
      <path d="M2,12C2,17.523 6.477,22 12,22S22,17.523 22,12 17.523,2 12,2 2,6.477 2,12M20.8,12C20.8,16.86 16.86,20.8 12,20.8S3.2,16.86 3.2,12 7.14,3.2 12,3.2 20.8,7.14 20.8,12M17,11.4V12.6H12.6V17H11.4V12.6H7V11.4H11.4V7H12.6V11.4z" />
    </svg>
  );
}

/** Chat-bubble voice wave used inside voice messages. */
export function VoiceWaveIcon({ direction = 'left', width = 22 }: { direction?: 'left' | 'right'; width?: number }) {
  return (
    <svg width={width} height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ transform: direction === 'left' ? 'scaleX(-1)' : undefined }}>
      <path d="M3 8.2a2 2 0 0 1 2-2h2.1a1 1 0 0 0 .8-.4l1.2-1.5a1 1 0 0 1 1.8.7v14a1 1 0 0 1-1.8.7L7.9 18a1 1 0 0 0-.8-.4H5a2 2 0 0 1-2-2V8.2Z" fill="currentColor" />
      <path d="M15.2 8.5c1.9 1.8 1.9 5.2 0 7M18.2 5.8c3.7 3.4 3.7 8.9 0 12.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function RedPacketGlyph({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 46" fill="none" aria-hidden="true">
      <rect x="5" y="2.5" width="32" height="41" rx="4.3" fill="#ffd6b0" />
      <path d="M5 6.8a4.3 4.3 0 0 1 4.3-4.3h23.4A4.3 4.3 0 0 1 37 6.8v9.7c-3 3.3-6.9 5.5-11.2 5.5h-9.6C11.9 22 8 19.8 5 16.5V6.8Z" fill="#f65d44" />
      <circle cx="21" cy="18.2" r="6.4" fill="#ffd56d" />
      <path d="M18.2 18.1c0-.3.5-1.2.9-1.2h3.8c.4 0 .9.9.9 1.2l-2.8 2.3-2.8-2.3Z" fill="#e8a231" />
      <path d="M14.5 32.2h13" stroke="#f2b886" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M17.5 36.4h7" stroke="#f2b886" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function TransferGlyph({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="15.5" stroke="currentColor" strokeWidth="2.1" opacity="0.92" />
      <path d="M21.7 11.5h-8.2m0 0 3.6-3.5m-3.6 3.5 3.6 3.5M14.3 24.5h8.2m0 0-3.6 3.5m3.6-3.5-3.6-3.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MapPinGlyph({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.28} viewBox="0 0 32 41" fill="none" aria-hidden="true">
      <path d="M16 39C16 39 30 25.2 30 15.5 30 7.5 23.7 1.5 16 1.5S2 7.5 2 15.5C2 25.2 16 39 16 39Z" fill="#22b557" stroke="#fff" strokeWidth="2" />
      <circle cx="16" cy="15.3" r="5.4" fill="#fff" />
    </svg>
  );
}

export function Plus(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function Close(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  );
}

export function Check(p: IconProps) {
  return (
    <Svg {...p} strokeWidth={p.strokeWidth ?? 2.3}>
      <path d="m4.5 12.5 5 5L20 6.5" />
    </Svg>
  );
}

export function Trash(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7h16M9.5 7V4.5h5V7m-8 0 .9 12.2a1.8 1.8 0 0 0 1.8 1.7h5.6a1.8 1.8 0 0 0 1.8-1.7L17.5 7M10 11v5.5M14 11v5.5" />
    </Svg>
  );
}

export function Copy(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="8.5" y="8.5" width="11" height="11.5" rx="2" />
      <path d="M15.5 5.5V5a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 5v9A1.5 1.5 0 0 0 6 15.5h.5" />
    </Svg>
  );
}

export function ArrowUp(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 19V5m0 0-5.5 5.5M12 5l5.5 5.5" />
    </Svg>
  );
}

export function ArrowDown(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 5v14m0 0-5.5-5.5M12 19l5.5-5.5" />
    </Svg>
  );
}

export function EditIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m4 20 .9-4.3L16.6 4a1.7 1.7 0 0 1 2.4 0l1 1a1.7 1.7 0 0 1 0 2.4L8.3 19.1 4 20Z" />
      <path d="m14.8 5.8 3.4 3.4" />
    </Svg>
  );
}

export function ImageIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="4" width="18" height="16" rx="2.4" />
      <circle cx="8.4" cy="9.4" r="1.5" />
      <path d="m4 17 4.7-4.7 3.5 3.4 2.4-2.3L20 18" />
    </Svg>
  );
}

export function Smile(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.2 14.2a4.5 4.5 0 0 0 7.6 0" />
      <path d="M9 9.4h.02M15 9.4h.02" strokeWidth={2.6} />
    </Svg>
  );
}

export function Mic(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-3.5 0h7" />
    </Svg>
  );
}

export function Gift(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="9" width="16" height="11.5" rx="1.8" />
      <path d="M3 8.8h18v4H3zM12 4.5c-1.2-2-4.5-1.5-4.5.5 0 1.3 1.5 2.2 4.5 3.8 3-1.6 4.5-2.5 4.5-3.8 0-2-3.3-2.5-4.5-.5ZM12 8.8v11.7" />
    </Svg>
  );
}

export function Transfer(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 8.5h14m0 0-4-4m4 4-4 4M19 15.5H5m0 0 4-4m-4 4 4 4" />
    </Svg>
  );
}

export function MapPin(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 21.5S19 15 19 9.8a7 7 0 1 0-14 0c0 5.2 7 11.7 7 11.7Z" />
      <circle cx="12" cy="9.8" r="2.4" />
    </Svg>
  );
}

export function Clock(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.2l3.4 2.1" />
    </Svg>
  );
}

export function Users(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.8 19.2c.6-3.2 3-5 6.2-5s5.6 1.8 6.2 5M16 5.3a3 3 0 0 1 0 5.6m2 2.6c1.9.5 3 2.1 3.3 4.4" />
    </Svg>
  );
}

export function Layers(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m12 3 9 5-9 5-9-5 9-5ZM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
    </Svg>
  );
}

export function Star({ filled, ...p }: IconProps & { filled?: boolean }) {
  return (
    <Svg {...p} fill={filled ? 'currentColor' : 'none'}>
      <path d="m12 3 2.8 5.8 6.3.9-4.6 4.5 1.1 6.3L12 17.5l-5.6 3 1.1-6.3L2.9 9.7l6.3-.9L12 3Z" />
    </Svg>
  );
}

export function Heart({ filled, ...p }: IconProps & { filled?: boolean }) {
  return (
    <Svg {...p} fill={filled ? 'currentColor' : 'none'}>
      <path d="M12 20.3S3.5 15 3.5 8.9A4.7 4.7 0 0 1 12 6.3a4.7 4.7 0 0 1 8.5 2.6c0 6.1-8.5 11.4-8.5 11.4Z" />
    </Svg>
  );
}

export function Download(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 3.5v11.7m0 0-4.5-4.5m4.5 4.5 4.5-4.5M4.5 17v2.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V17" />
    </Svg>
  );
}

export function Folder(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 7.3V18a1.8 1.8 0 0 0 1.8 1.8h13.4a1.8 1.8 0 0 0 1.8-1.8V8.8a1.8 1.8 0 0 0-1.8-1.8h-6.2L10.6 4.5H5.3a1.8 1.8 0 0 0-1.8 1.8v1Z" />
    </Svg>
  );
}

export function Save(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 3.8h11.2L20 7.5v11.3a1.4 1.4 0 0 1-1.4 1.4H5a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 5 3.8Z" />
      <path d="M7 3.8v5h8v-5M7 20.2v-6.5h10v6.5" />
    </Svg>
  );
}

export function Sparkles(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m11 3 1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8L11 3ZM18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6ZM5.5 16l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7Z" />
    </Svg>
  );
}

export function Shuffle(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7h3.2c5.3 0 4.7 10 10 10H20m0 0-3-3m3 3-3 3M4 17h3.2c1.8 0 2.9-1.1 3.9-2.7M14.2 8.5c.9-.9 1.9-1.5 3-1.5H20m0 0-3-3m3 3-3 3" />
    </Svg>
  );
}

export function Palette(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.4 0 2.1-.8 2.1-1.8 0-1.5-1.6-1.8-1.6-3.3 0-1 .8-1.8 2-1.8h2.1a4.2 4.2 0 0 0 4.2-4.2c0-3.6-3.9-6.5-8.8-6.5Z" />
      <path d="M7.4 11.2h.02M9.5 7.6h.02M14 7.1h.02M17 10.2h.02" strokeWidth={2.8} />
    </Svg>
  );
}

export function ChevronDown(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m5.5 9 6.5 6.5L18.5 9" />
    </Svg>
  );
}

export function Settings(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.4 13.5c.1-.5.1-1 .1-1.5s0-1-.1-1.5l2-1.5-2-3.4-2.4.9c-.8-.6-1.6-1.1-2.5-1.4L14.1 4h-4.2l-.4 2.6c-.9.3-1.8.8-2.5 1.4l-2.4-.9-2 3.4 2 1.5c-.1.5-.1 1-.1 1.5s0 1 .1 1.5l-2 1.5 2 3.4 2.4-.9c.8.6 1.6 1.1 2.5 1.4l.4 2.6h4.2l.4-2.6c.9-.3 1.8-.8 2.5-1.4l2.4.9 2-3.4-2-1.5Z" />
    </Svg>
  );
}

export function Upload(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 16V4.5m0 0L7.5 9M12 4.5 16.5 9M4.5 15.5v3A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </Svg>
  );
}

export function RotateCcw(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 9A8.2 8.2 0 1 1 4 14M4.5 4.5V9H9" />
    </Svg>
  );
}

export function ZoomIn(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="10.7" cy="10.7" r="6.7" />
      <path d="m15.8 15.8 4.4 4.4M8 10.7h5.4M10.7 8v5.4" />
    </Svg>
  );
}

export function ZoomOut(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="10.7" cy="10.7" r="6.7" />
      <path d="m15.8 15.8 4.4 4.4M8 10.7h5.4" />
    </Svg>
  );
}

export function Info(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5h.02" strokeWidth={2.2} />
    </Svg>
  );
}

export function Alert(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10.3 4.2 2.8 17.4A1.8 1.8 0 0 0 4.3 20h15.4a1.8 1.8 0 0 0 1.5-2.6L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4.5M12 16.8h.02" strokeWidth={2.2} />
    </Svg>
  );
}

export function ChevronRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m9 5.5 6.5 6.5L9 18.5" />
    </Svg>
  );
}

/* Compatibility aliases used by the editor shell. */
export const FolderOpen = Folder;
export const SaveIcon = Save;
export const Warning = Alert;

export function Target(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.4" />
      <path d="M12 1.8v3.4M12 18.8v3.4M1.8 12h3.4M18.8 12h3.4" />
    </Svg>
  );
}

export function Phone(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.4" />
      <path d="M10.5 5.3h3M11 18.5h2" />
    </Svg>
  );
}
