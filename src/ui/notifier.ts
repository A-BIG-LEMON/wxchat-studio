export type NoticeKind = 'ok' | 'info' | 'error';
export interface Notice {
  kind: NoticeKind;
  text: string;
}
export type Notify = (kind: NoticeKind, text: string) => void;
