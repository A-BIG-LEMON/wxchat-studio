import { useCallback, useEffect, useReducer, useRef, useState, type Reducer } from 'react';
import {
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  LIMITS,
  findMe,
  isEmojiCharacter,
  type Board,
  type MarkerPosition,
  type Message,
  type MessageQuote,
  type Project,
  type Sticker,
} from './model/types';
import { boardReducer, isDirty, type AppDispatch, type BoardAction } from './model/reducer';
import {
  clockLabel,
  createBlankProject,
  createDemoProject,
  createMessage,
  uid,
} from './model/defaults';
import { parseProjectJson } from './model/validation';
import { resolveExportRange } from './model/exportRange';
import { formatBytes, projectBudgetError, projectSerializedBytes } from './model/files';
import { randomStatusWithOptions, statusDraftFromConfig } from './model/status';
import { createQuoteSnapshot, quoteSummary, supportsQuote } from './model/quotes';
import type { EmojiAsset } from './emoji/registry';
import {
  makeWxgfInlineToken,
  WXGF_EMOJI_BY_ID,
  type WxgfAsset,
} from './wxgf/registry';
import {
  baseName,
  openProjectFileDialog,
  persistProjectFile,
  suggestedProjectName,
} from './desktop';
import { LeftPanel } from './ui/LeftPanel';
import { RightPanel, type InspectorTab } from './ui/RightPanel';
import { PhoneScreen } from './ui/PhoneScreen';
import { EmojiPickerOverlay } from './ui/EmojiPickerOverlay';
import { ExportModal } from './ui/ExportModal';
import { MaterialsCenter } from './ui/MaterialsCenter';
import { RandomCenter } from './ui/RandomCenter';
import type { Notice, NoticeKind, Notify } from './ui/notifier';
import {
  Close,
  Copy,
  Download,
  EditIcon,
  FolderOpen,
  Info,
  Plus,
  SaveIcon,
  Shuffle,
  Sparkles,
  Trash,
  Warning,
  Check,
} from './ui/icons';

export interface AppProps {
  initialProject?: Project;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function BrandMark() {
  return (
    <svg viewBox="0 0 44 44" className="brand-svg" aria-hidden="true">
      <defs>
        <linearGradient id="brandGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2fe28f" />
          <stop offset="1" stopColor="#07b567" />
        </linearGradient>
      </defs>
      <rect width="44" height="44" rx="13" fill="url(#brandGrad)" />
      <path d="M10.5 17.5c0-4.2 4-7.5 9.5-7.5s9.5 3.3 9.5 7.5-4 7.5-9.5 7.5c-1.1 0-2.2-.15-3.2-.42L12 27.5l1.3-4.3c-1.8-1.37-2.8-3.33-2.8-5.7Z" fill="#fff" />
      <circle cx="16" cy="17.6" r="1.6" fill="#13c776" />
      <circle cx="20.2" cy="17.6" r="1.6" fill="#13c776" />
      <circle cx="24.4" cy="17.6" r="1.6" fill="#13c776" />
      <path d="M20 20.5c0-2.9 2.9-5.2 6.6-5.2s6.6 2.3 6.6 5.2-2.9 5.2-6.6 5.2c-.7 0-1.4-.08-2-.25l-3.2 1.65.8-2.75A4.9 4.9 0 0 1 20 20.5Z" fill="#d9ffec" />
      <circle cx="24.6" cy="20.5" r="1" fill="#08a85c" />
      <circle cx="27.5" cy="20.5" r="1" fill="#08a85c" />
      <circle cx="30.4" cy="20.5" r="1" fill="#08a85c" />
    </svg>
  );
}

function QuoteGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M10.2 6.5H5.8A1.8 1.8 0 0 0 4 8.3v3.4a1.8 1.8 0 0 0 1.8 1.8h2.3c-.2 1.8-1.3 2.9-3 3.5l.8 1.9c3.4-1.1 5.3-3.7 5.3-7.7V8.3a1.8 1.8 0 0 0-1-1.8Zm9.2 0h-4.4A1.8 1.8 0 0 0 13.2 8.3v3.4a1.8 1.8 0 0 0 1.8 1.8h2.2c-.2 1.8-1.3 2.9-3 3.5l.8 1.9c3.4-1.1 5.3-3.7 5.3-7.7V8.3a1.8 1.8 0 0 0-.9-1.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Only actions that can embed or duplicate large payloads need a full size check. */
function mayAddEmbeddedContent(action: BoardAction): boolean {
  switch (action.type) {
    case 'message/add':
    case 'message/duplicate':
    case 'user/add':
    case 'sticker/addBatch':
    case 'board/replace':
      return true;
    case 'message/update':
      return 'image' in action.patch || 'content' in action.patch || 'location' in action.patch;
    case 'user/update':
      return 'avatar' in action.patch;
    case 'appearance/set':
      return 'background' in action.patch;
    default:
      return false;
  }
}

const MARKER_POSITIONS: { value: MarkerPosition; label: string }[] = [
  { value: 'top-left', label: '左上' },
  { value: 'top-center', label: '顶部居中' },
  { value: 'top-right', label: '右上' },
  { value: 'bottom-left', label: '左下' },
  { value: 'bottom-center', label: '底部居中' },
  { value: 'bottom-right', label: '右下' },
];

export function App({ initialProject }: AppProps) {
  const [board, applyAction] = useReducer(
    boardReducer as Reducer<Board, Parameters<typeof boardReducer>[1]>,
    undefined,
    (): Board => {
      const project = initialProject ?? createDemoProject();
      return { project, revision: 0, savedRevision: 0 };
    },
  );
  const project = board.project;
  const boardRef = useRef(board);
  boardRef.current = board;
  const liveProjectIdRef = useRef(project.meta.id);
  liveProjectIdRef.current = project.meta.id;
  const [filePath, setFilePath] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [senderId, setSenderId] = useState<string>(() => findMe(project).id);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('message');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiMode, setEmojiMode] = useState<'insert' | 'send'>('send');
  const emojiButtonRef = useRef<HTMLDivElement>(null);
  const [quoteDraft, setQuoteDraft] = useState<MessageQuote | null>(null);
  const [quoteReplyText, setQuoteReplyText] = useState('');
  const [contextMenu, setContextMenu] = useState<{ messageId: string; x: number; y: number } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [randomOpen, setRandomOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'open' | null>(null);
  // Project ids are not unique across re-creations of the demo or repeated
  // opens of the same file, so an App-local session token invalidates every
  // async handler from before a board replacement.
  const [projectSession, setProjectSession] = useState(0);
  const sessionRef = useRef(0);
  const serializedBytesRef = useRef<number | null>(null);
  const [toast, setToast] = useState<(Notice & { id: number }) | null>(null);
  const toastTimer = useRef<number | null>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const toastCounter = useRef(0);
  const notifyRef = useRef<Notify>(() => {});

  const notify = useCallback<Notify>((kind, text) => {
    toastCounter.current += 1;
    setToast({ kind, text, id: toastCounter.current });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, kind === 'error' ? 7000 : 4200);
  }, []);
  notifyRef.current = notify;

  // Every edit goes through here. Async handlers keep the dispatch from the
  // render that started them, so comparing against the live project id makes
  // stale image reads harmless after a project switch. Large uploads are also
  // checked against the same 200 MB budget the Rust side enforces.
  const dispatchProjectId = project.meta.id;
  const dispatchSession = projectSession;
  const dispatch = useCallback<AppDispatch>(
    (action: BoardAction): boolean => {
      if (dispatchSession !== sessionRef.current) return false;
      if (liveProjectIdRef.current !== dispatchProjectId) return false;
      const current = boardRef.current;
      if (current.project.meta.id !== dispatchProjectId) return false;
      const next = boardReducer(current, action);
      if (next === current) return true;
      if (next.project !== current.project) {
        const baseline = serializedBytesRef.current ?? projectSerializedBytes(current.project);
        serializedBytesRef.current = baseline;
        // Uploads always get an exact check. Small text edits far below the
        // ceiling skip repeated serialisation; once within 4 MB we check every
        // project mutation, so ordinary edits can never make it unsaveable.
        const nearLimit = baseline > LIMITS.maxProjectBytes - 4 * 1024 * 1024;
        if (mayAddEmbeddedContent(action) || nearLimit) {
          const nextBytes = projectSerializedBytes(next.project);
          if (nextBytes > LIMITS.maxProjectBytes) {
            notifyRef.current('error', projectBudgetError(nextBytes));
            return false;
          }
          serializedBytesRef.current = nextBytes;
        }
      }
      boardRef.current = next;
      applyAction(action);
      return true;
    },
    [dispatchProjectId, dispatchSession],
  );

  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
  }, []);

  // Close the message context menu on outside clicks, Escape, resize or when
  // the referenced list changes underneath it.
  useEffect(() => {
    if (!contextMenu) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.message-context-menu')) return;
      setContextMenu(null);
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    const closeOnResize = () => setContextMenu(null);
    window.addEventListener('pointerdown', closeOutside, true);
    window.addEventListener('keydown', closeOnKey);
    window.addEventListener('resize', closeOnResize);
    window.addEventListener('blur', closeOnResize);
    return () => {
      window.removeEventListener('pointerdown', closeOutside, true);
      window.removeEventListener('keydown', closeOnKey);
      window.removeEventListener('resize', closeOnResize);
      window.removeEventListener('blur', closeOnResize);
    };
  }, [contextMenu]);

  // Keep local selections valid after external project replacement or user deletion.
  useEffect(() => {
    if (!project.users.some((user) => user.id === senderId)) {
      setSenderId(findMe(project).id);
    }
  }, [project, senderId]);

  useEffect(() => {
    if (selectedId && !project.messages.some((message) => message.id === selectedId)) {
      setSelectedId(null);
    }
  }, [project.messages, selectedId]);

  const dirty = isDirty(board);
  const hasUnsavedNew = filePath === null && board.revision > 0;
  const guardUnsaved = useCallback(
    (action: string): boolean => {
      if (!dirty && !hasUnsavedNew) return true;
      return window.confirm(`当前项目${dirty ? '有未保存的更改' : '还没有保存到磁盘'}。${action}会丢弃这些更改，确定继续吗？`);
    },
    [dirty, hasUnsavedNew],
  );

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty && !hasUnsavedNew) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty, hasUnsavedNew]);

  const selectMessage = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id !== null) setInspectorTab('message');
  }, []);

  const saveProject = useCallback(
    async (saveAs: boolean): Promise<boolean> => {
      if (busy) return false;
      let validated: Project;
      const snapshotRevision = board.revision;
      const snapshotProjectId = project.meta.id;
      const contents = JSON.stringify(project);
      try {
        validated = parseProjectJson(contents);
      } catch (error) {
        notify('error', `无法保存，请先修正项目中的无效内容：${errorText(error)}`);
        return false;
      }
      setBusy('save');
      try {
        const saved = await persistProjectFile(
          JSON.stringify(validated),
          suggestedProjectName(project.meta.name),
          saveAs ? null : filePath,
          saveAs,
        );
        if (!saved) return false;
        dispatch({
          type: 'board/markSaved',
          revision: snapshotRevision,
          savedAt: new Date().toISOString(),
          projectId: snapshotProjectId,
        });
        setFilePath(saved.path);
        notify('ok', `项目已保存：${saved.fileName}（${formatBytes(saved.bytes)}）`);
        return true;
      } catch (error) {
        notify('error', `保存项目失败：${errorText(error)}`);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [board.revision, busy, filePath, notify, project],
  );

  const saveRef = useRef(saveProject);
  saveRef.current = saveProject;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      void saveRef.current(event.shiftKey);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const openProject = async () => {
    if (busy) return;
    if (!guardUnsaved('打开其他项目')) return;
    setBusy('open');
    try {
      const opened = await openProjectFileDialog();
      if (!opened) return;
      let parsed: Project;
      try {
        parsed = parseProjectJson(opened.contents);
      } catch (error) {
        notify('error', `项目文件校验失败，未打开：${errorText(error)}`);
        return;
      }
      if (!dispatch({ type: 'board/replace', project: parsed })) return;
      sessionRef.current += 1;
      setProjectSession(sessionRef.current);
      setFilePath(opened.path);
      setSelectedId(null);
      setSenderId(findMe(parsed).id);
      setInspectorTab('message');
      setEmojiOpen(false);
      setQuoteDraft(null);
      setQuoteReplyText('');
      setContextMenu(null);
      setExportOpen(false);
      notify('ok', `已打开项目：${baseName(opened.path)}（${parsed.messages.length} 条消息）`);
    } catch (error) {
      notify('error', `打开项目失败：${errorText(error)}`);
    } finally {
      setBusy(null);
    }
  };

  const newProject = (kind: 'blank' | 'demo') => {
    if (busy) return;
    if (!guardUnsaved(kind === 'demo' ? '载入示例项目' : '新建空白项目')) return;
    const next = kind === 'demo' ? createDemoProject() : createBlankProject();
    if (!dispatch({ type: 'board/replace', project: next })) return;
    sessionRef.current += 1;
    setProjectSession(sessionRef.current);
    setFilePath(null);
    setSelectedId(null);
    setSenderId(findMe(next).id);
    setInspectorTab('message');
    setEmojiOpen(false);
    setQuoteDraft(null);
    setQuoteReplyText('');
    setContextMenu(null);
    setExportOpen(false);
    notify('info', kind === 'demo' ? '已载入示例项目：周末小聚 🍲' : '已创建空白项目，开始添加你的第一条消息吧');
  };

  const randomizeStatus = () => {
    const fields = randomStatusWithOptions(
      statusDraftFromConfig(project.statusBar),
      project.statusLocks,
      project.statusRandomRules,
    );
    if (!fields) {
      const anyRule = Object.values(project.statusRandomRules).some(Boolean);
      notify(
        anyRule ? 'info' : 'error',
        anyRule
          ? '当前开启的随机项都被锁定，状态栏未改动。请先在「状态栏 → 随机规则与锁定」里解锁或开启其他规则'
          : '随机规则已全部关闭，状态栏未改动。请先在「状态栏 → 随机规则与锁定」里开启至少一项',
      );
      return;
    }
    if (!dispatch({ type: 'status/randomFields', fields })) return;
    const labels: string[] = [];
    const { statusLocks: locks, statusRandomRules: rules } = project;
    if (rules.time && !locks.time) labels.push('时间');
    if ((rules.battery || rules.charging) && !locks.battery) labels.push(rules.battery && rules.charging ? '电量与充电状态' : rules.battery ? '电量' : '充电状态');
    if (rules.network && !locks.network) labels.push('网络');
    if (rules.signal && !locks.signal) labels.push('信号');
    if (rules.muted) labels.push('静音状态');
    notify('ok', `已随机：${labels.join('、')}；未开启或已锁定的项目与聊天内容保持不变`);
  };

  const appendStickerMessage = (message: Extract<Project['messages'][number], { kind: 'sticker' }>): boolean => {
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条，请先删除不需要的消息`);
      return false;
    }
    const outgoing = quoteDraft ? { ...message, quote: quoteDraft } : message;
    if (!dispatch({ type: 'message/add', message: outgoing })) return false;
    setQuoteDraft(null);
    setQuoteReplyText('');
    setSelectedId(message.id);
    // 连续发表情时保持表情面板打开；切回「消息」页签即可编辑刚发送的那一条。
    return true;
  };

  const currentSender = project.users.find((user) => user.id === senderId) ?? findMe(project);

  const sendSticker = (sticker: Sticker): boolean => {
    const ok = appendStickerMessage({
      id: uid('m'),
      kind: 'sticker',
      senderId: currentSender.id,
      time: clockLabel(project.statusBar),
      source: 'custom',
      content: sticker.dataUrl,
      name: sticker.name,
    });
    if (ok) notify('ok', `已发送表情包「${sticker.name}」`);
    return ok;
  };

  const sendBuiltin = (asset: EmojiAsset): boolean => {
    const ok = appendStickerMessage({
      id: uid('m'),
      kind: 'sticker',
      senderId: currentSender.id,
      time: clockLabel(project.statusBar),
      source: 'custom',
      content: '',
      name: asset.name,
      stickerId: asset.id,
    });
    if (ok) notify('ok', `已发送原创表情「${asset.name}」`);
    return ok;
  };

  const sendEmoji = (emoji: string): boolean => {
    if (!isEmojiCharacter(emoji)) {
      notify('error', '请选择有效的 Unicode Emoji 表情');
      return false;
    }
    const ok = appendStickerMessage({
      id: uid('m'),
      kind: 'sticker',
      senderId: currentSender.id,
      time: clockLabel(project.statusBar),
      source: 'emoji',
      content: emoji,
      name: emoji,
    });
    if (ok) notify('ok', `已发送表情 ${emoji}`);
    return ok;
  };

  /** Send a WXGF expression from the unified iOS-style library. */
  const sendWxgf = (asset: WxgfAsset): boolean => {
    if (!WXGF_EMOJI_BY_ID.has(asset.id)) {
      notify('error', '该 WXGF 表情不在本地索引中');
      return false;
    }
    const ok = appendStickerMessage({
      id: uid('m'),
      kind: 'sticker',
      senderId: currentSender.id,
      time: clockLabel(project.statusBar),
      source: 'wxgf',
      content: '',
      name: asset.name,
      stickerId: asset.id,
      wxgfSize: project.wxgfStickerSize,
      wxgfFrame: 0,
    });
    if (!ok) return false;
    dispatch({ type: 'wxgf/recordRecent', id: asset.id });
    notify(
      'ok',
      asset.kind === 'animated'
        ? `已发送动态微信表情「${asset.name}」· ${asset.frames.length} 帧循环播放`
        : `已发送微信表情「${asset.name}」· ${project.wxgfStickerSize}px`,
    );
    return true;
  };

  /** Insert a validated inline WXGF token into the selected text message. */
  const insertWxgfIntoSelectedText = (asset: WxgfAsset): boolean => {
    if (!WXGF_EMOJI_BY_ID.has(asset.id)) {
      notify('error', '该 WXGF 表情不在本地索引中');
      return false;
    }
    const index = project.messages.findIndex((message) => message.id === selectedId);
    const target = index >= 0 ? project.messages[index] : null;
    if (!target || target.kind !== 'text') {
      notify('error', '请先在左侧选中一条文字消息，或切换到「单独发送」');
      return false;
    }
    const token = makeWxgfInlineToken(asset.id, project.wxgfInlineSize);
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="message-text-input"]');
    const start = textarea && typeof textarea.selectionStart === 'number'
      ? Math.min(Math.max(textarea.selectionStart, 0), target.text.length)
      : target.text.length;
    const end = textarea && typeof textarea.selectionEnd === 'number'
      ? Math.min(Math.max(textarea.selectionEnd, start), target.text.length)
      : start;
    const nextText = target.text.slice(0, start) + token + target.text.slice(end);
    if (nextText.length > LIMITS.maxMessageText) {
      notify('error', `文字消息最多 ${LIMITS.maxMessageText} 个字符，无法继续插入微信表情`);
      return false;
    }
    if (!dispatch({ type: 'message/update', id: target.id, patch: { text: nextText } })) return false;
    dispatch({ type: 'wxgf/recordRecent', id: asset.id });
    const caret = start + token.length;
    window.requestAnimationFrame(() => {
      const input = document.querySelector<HTMLTextAreaElement>('[data-testid="message-text-input"]');
      if (!input) return;
      input.focus({ preventScroll: true });
      input.setSelectionRange(caret, caret);
    });
    notify('ok', `已插入微信表情「${asset.name}」到第 ${index + 1} 条文字消息（${project.wxgfInlineSize}px）`);
    return true;
  };

  /** Insert a Unicode emoji into the selected text message at the textarea caret. */
  const insertEmojiIntoSelectedText = (emoji: string): boolean => {
    if (!isEmojiCharacter(emoji)) {
      notify('error', '请选择有效的 Unicode Emoji 表情');
      return false;
    }
    const index = project.messages.findIndex((message) => message.id === selectedId);
    const target = index >= 0 ? project.messages[index] : null;
    if (!target || target.kind !== 'text') {
      notify('error', '请先在左侧选中一条文字消息，或切换到「单独发送」');
      return false;
    }
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="message-text-input"]');
    const start = textarea && typeof textarea.selectionStart === 'number'
      ? Math.min(Math.max(textarea.selectionStart, 0), target.text.length)
      : target.text.length;
    const end = textarea && typeof textarea.selectionEnd === 'number'
      ? Math.min(Math.max(textarea.selectionEnd, start), target.text.length)
      : start;
    const nextText = target.text.slice(0, start) + emoji + target.text.slice(end);
    if (nextText.length > LIMITS.maxMessageText) {
      notify('error', `文字消息最多 ${LIMITS.maxMessageText} 个字符，无法继续插入表情`);
      return false;
    }
    if (!dispatch({ type: 'message/update', id: target.id, patch: { text: nextText } })) return false;
    const caret = start + emoji.length;
    window.requestAnimationFrame(() => {
      const input = document.querySelector<HTMLTextAreaElement>('[data-testid="message-text-input"]');
      if (!input) return;
      input.focus({ preventScroll: true });
      input.setSelectionRange(caret, caret);
    });
    notify('ok', `已插入表情 ${emoji} 到第 ${index + 1} 条文字消息；可继续点选，或切换「单独发送」`);
    return true;
  };

  const toggleEmojiPanel = () => {
    if (emojiOpen) {
      setEmojiOpen(false);
      return;
    }
    // Editing an existing text message defaults to insertion; otherwise a tap
    // sends a standalone sticker. The mode can always be switched in the panel.
    const selected = project.messages.find((message) => message.id === selectedId);
    setEmojiMode(selected?.kind === 'text' ? 'insert' : 'send');
    setEmojiOpen(true);
    // Keep the composer and the anchored picker together at the bottom of the preview.
    window.requestAnimationFrame(() => {
      const scroller = previewScrollRef.current;
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
  };

  const sendQuoteReply = () => {
    const text = quoteReplyText.trim();
    if (!text) {
      notify('error', '引用回复内容不能为空');
      return;
    }
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条，请先删除不需要的消息`);
      return;
    }
    const message: Message = {
      id: uid('m'),
      kind: 'text',
      senderId: currentSender.id,
      time: clockLabel(project.statusBar),
      text,
      ...(quoteDraft ? { quote: quoteDraft } : {}),
    };
    if (!dispatch({ type: 'message/add', message })) return;
    setQuoteDraft(null);
    setQuoteReplyText('');
    setSelectedId(message.id);
    notify('ok', quoteDraft ? `已发送引用回复（引用 ${quoteDraft.senderName || '该消息'}）` : '已发送文字消息');
  };

  const quoteMessage = (message: Message) => {
    if (message.kind === 'time') {
      notify('info', '时间分隔线不支持引用');
      return;
    }
    const sender = project.users.find((user) => user.id === message.senderId);
    setQuoteDraft(createQuoteSnapshot(message, sender?.name ?? ''));
    setQuoteReplyText('');
    setContextMenu(null);
    setEmojiOpen(false);
    setInspectorTab('message');
    setSelectedId(message.id);
    notify('info', '已引用这条消息：可在手机输入栏上方直接回复，或从左侧添加文字/表情消息；引用保存为快照');
    window.setTimeout(() => {
      previewScrollRef.current?.scrollTo({ top: previewScrollRef.current.scrollHeight, behavior: 'smooth' });
      document.querySelector<HTMLInputElement>('[data-testid="quote-reply-input"]')?.focus({ preventScroll: true });
    }, 60);
  };

  const duplicateMessageFromMenu = (message: Message) => {
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条`);
      setContextMenu(null);
      return;
    }
    const newId = uid('m');
    if (!dispatch({ type: 'message/duplicate', id: message.id, newId })) return;
    setSelectedId(newId);
    setContextMenu(null);
    notify('ok', '已复制消息');
  };

  const deleteMessageFromMenu = (message: Message) => {
    if (!dispatch({ type: 'message/delete', id: message.id })) return;
    if (selectedId === message.id) setSelectedId(null);
    setContextMenu(null);
    notify('info', '已删除这条消息；已发送内容中的引用快照不受影响');
  };

  const setAppearancePatch = (patch: Partial<Project['appearance']>) => {
    dispatch({ type: 'appearance/set', patch });
  };

  const adjustFontScale = (delta: number) => {
    const next = Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, Math.round((project.appearance.fontScale + delta) * 100) / 100));
    setAppearancePatch({ fontScale: next });
  };

  useEffect(() => {
    if (project.messages.length === 0) return;
    const scroller = previewScrollRef.current;
    if (!scroller) return;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
  }, [project.messages.length]);

  const focusChatField = (fieldId: string) => {
    setInspectorTab('chat');
    window.setTimeout(() => document.getElementById(fieldId)?.focus(), 80);
  };

  const toggleVoiceMode = () => {
    const next = project.chat.inputMode === 'voice' ? 'text' : 'voice';
    if (!dispatch({ type: 'chat/set', patch: { inputMode: next } })) return;
    notify('info', next === 'voice' ? '已切换为「按住说话」输入栏样式' : '已切换为「键盘输入」输入栏样式');
  };

  const fileStatusLabel = filePath
    ? (dirty ? '有未保存更改' : '已保存到本地')
    : (hasUnsavedNew ? '有未保存更改 · 尚未保存到磁盘' : '新项目 · 尚未保存到磁盘');
  const chipClass = dirty || hasUnsavedNew ? 'unsaved' : filePath ? 'saved' : 'fresh';
  const activeMarkerPosition = project.appearance.markerPosition ?? 'bottom-center';
  const selectedTextIndex = project.messages.findIndex(
    (message) => message.id === selectedId && message.kind === 'text',
  );
  const emojiInsertTarget = selectedTextIndex >= 0 ? { index: selectedTextIndex + 1 } : null;
  const effectiveEmojiMode = emojiMode === 'insert' && emojiInsertTarget ? 'insert' : 'send';
  const menuMessage = contextMenu ? project.messages.find((message) => message.id === contextMenu.messageId) ?? null : null;
  const menuSender = menuMessage && menuMessage.kind !== 'time'
    ? project.users.find((user) => user.id === menuMessage.senderId)
    : undefined;
  const menuSummary = menuMessage ? quoteSummary(createQuoteSnapshot(menuMessage, menuSender?.name ?? '')) : '';
  const toastIcon = toast?.kind === 'error'
    ? <Warning size={17} />
    : toast?.kind === 'ok'
      ? <Check size={17} />
      : <Info size={17} />;
  const exportProject = resolveExportRange(project).project;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-block">
          <BrandMark />
          <div className="brand-copy">
            <h1>微聊工坊 <span className="brand-version">2.0</span></h1>
            <p>iOS 微信聊天模拟生成器</p>
          </div>
        </div>

        <div className={`project-chip chip-${chipClass}`} title={filePath ?? '项目尚未保存到磁盘'}>
          <span className="chip-dot" />
          <div className="project-chip-copy">
            <strong>{project.meta.name}</strong>
            <span>{fileStatusLabel}</span>
          </div>
        </div>

        <div className="header-actions" role="toolbar" aria-label="项目管理与导出">
          <button
            type="button"
            className="btn btn-ghost v2-entry"
            onClick={() => { setMaterialsOpen(true); setRandomOpen(false); }}
            disabled={busy !== null}
            title="素材管理中心：头像池、昵称池、背景池、表情与模板"
            data-testid="open-materials"
          >
            📚 素材
          </button>
          <button
            type="button"
            className="btn btn-ghost v2-entry"
            onClick={() => { setRandomOpen(true); setMaterialsOpen(false); }}
            disabled={busy !== null}
            title="随机事件中心：随机人物、背景、权重、锁定、历史与模板"
            data-testid="open-random"
          >
            🎲 随机
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void saveProject(false)}
            disabled={busy !== null}
            title="保存项目 (Ctrl+S)"
            data-testid="save-project"
          >
            <SaveIcon size={16} /> 保存项目 <kbd>Ctrl S</kbd>
          </button>
          <button
            type="button"
            className="btn btn-soft"
            onClick={() => void saveProject(true)}
            disabled={busy !== null}
            title="另存为新项目文件 (Ctrl+Shift+S)"
            data-testid="save-project-as"
          >
            另存为
          </button>
          <span className="header-divider" aria-hidden="true" />
          <button type="button" className="btn btn-soft" onClick={() => void openProject()} disabled={busy !== null} title="打开本地项目文件" data-testid="open-project">
            <FolderOpen size={15} /> 打开
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => newProject('blank')} disabled={busy !== null} title="新建空白项目" data-testid="new-project">
            <Plus size={15} /> 新建
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => newProject('demo')} disabled={busy !== null} title="载入内置示例项目" data-testid="load-demo">
            <Sparkles size={15} /> 示例
          </button>
          <span className="header-divider" aria-hidden="true" />
          <button type="button" className="btn btn-ghost" onClick={randomizeStatus} disabled={busy !== null} title="随机生成状态栏，不影响聊天内容" data-testid="header-random-status">
            <Shuffle size={15} /> 随机状态栏
          </button>
          <button type="button" className="btn btn-accent" onClick={() => setExportOpen(true)} disabled={busy !== null} title="导出完整聊天 PNG" data-testid="open-export">
            <Download size={16} /> 导出 PNG
          </button>
        </div>
      </header>

      <main className="workspace">
        <LeftPanel
          project={project}
          dispatch={dispatch}
          selectedId={selectedId}
          senderId={senderId}
          onSelectMessage={selectMessage}
          onSenderChange={setSenderId}
          onSendSticker={sendSticker}
          onSendEmoji={sendEmoji}
          onSendBuiltin={sendBuiltin}
          quoteDraft={quoteDraft}
          onQuoteConsumed={() => {
            setQuoteDraft(null);
            setQuoteReplyText('');
          }}
          notify={notify}
        />

        <section className="center-stage" aria-label="iOS 微信实时预览">
          <div className="stage-header">
            <div>
              <span className="eyebrow">LIVE PREVIEW</span>
              <h2>实时预览</h2>
            </div>
            <div className="stage-actions">
              <span className="stage-chip"><span className="live-dot" /> 与导出共用同一渲染画布</span>
              <button
                type="button"
                className={`btn btn-ghost btn-sm preview-quick-btn${project.appearance.theme === 'dark' ? ' is-active' : ''}`}
                aria-pressed={project.appearance.theme === 'dark'}
                aria-label="切换 iOS 深色模式"
                title={project.appearance.theme === 'dark' ? '切换到浅色模式' : '切换到 iOS 深色模式'}
                data-testid="quick-theme-toggle"
                onClick={() => {
                  const next = project.appearance.theme === 'dark' ? 'light' : 'dark';
                  setAppearancePatch({ theme: next });
                  notify('ok', next === 'dark' ? '已开启 iOS 深色模式' : '已切换浅色模式');
                }}
              >
                {project.appearance.theme === 'dark' ? '深色' : '浅色'}
              </button>
              <div className="preview-font-quick" role="group" aria-label="快捷调整微信字体大小">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm preview-quick-btn"
                  aria-label="减小微信字体"
                  disabled={project.appearance.fontScale <= MIN_FONT_SCALE}
                  onClick={() => adjustFontScale(-0.05)}
                  data-testid="quick-font-decrease"
                >
                  A−
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm preview-quick-btn preview-font-value"
                  title="点击恢复标准字号 100%"
                  onClick={() => setAppearancePatch({ fontScale: 1 })}
                  data-testid="quick-font-reset"
                >
                  {Math.round(project.appearance.fontScale * 100)}%
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm preview-quick-btn"
                  aria-label="增大微信字体"
                  disabled={project.appearance.fontScale >= MAX_FONT_SCALE}
                  onClick={() => adjustFontScale(0.05)}
                  data-testid="quick-font-increase"
                >
                  A+
                </button>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => previewScrollRef.current?.scrollTo({ top: previewScrollRef.current.scrollHeight, behavior: 'smooth' })}
                title="滚动到聊天底部"
              >
                回到底部
              </button>
            </div>
          </div>
          <div className="preview-marker-toolbar" data-testid="preview-marker-toolbar" aria-label="模拟内容标识设置">
            <div className="marker-tool-label" title="模拟内容标识只出现在聊天气泡区域，不会进入状态栏或编辑器界面">
              <span className="marker-tool-icon"><QuoteGlyph size={15} /></span>
              <span className="marker-tool-copy">
                <strong>模拟标识</strong>
                <small>裁剪时仍保留</small>
              </span>
            </div>
            <label className="marker-switch" title="显示或隐藏聊天区中的模拟内容标识">
              <input
                type="checkbox"
                role="switch"
                checked={project.appearance.showSimulationMark}
                onChange={(event) => {
                  const on = event.target.checked;
                  setAppearancePatch({ showSimulationMark: on });
                  notify('info', on ? '已显示模拟内容标识；导出与预览同步' : '已隐藏模拟内容标识；聊天内容不变');
                }}
                data-testid="simulation-mark-toggle"
              />
              <span className="marker-switch-track" aria-hidden="true"><span /></span>
              <span className="marker-switch-text">{project.appearance.showSimulationMark ? '显示中' : '已隐藏'}</span>
            </label>
            <div className="marker-text-wrap">
              <span className="marker-input-prefix" aria-hidden="true">文案</span>
              <input
                type="text"
                className="marker-text-input"
                aria-label="模拟标识文字"
                data-testid="marker-text-input"
                value={project.appearance.markerText}
                maxLength={50}
                placeholder="输入模拟标识文案"
                onChange={(event) => setAppearancePatch({ markerText: event.target.value })}
              />
              <span className="marker-char-count">{project.appearance.markerText.length}/50</span>
            </div>
            <div className="marker-pos-group" role="group" aria-label="模拟标识位置">
              <span className="marker-pos-caption">位置</span>
              {MARKER_POSITIONS.map((position, index) => (
                <button
                  key={position.value}
                  type="button"
                  className={`marker-pos-btn${activeMarkerPosition === position.value ? ' active' : ''}`}
                  aria-label={`标识位置：${position.label}`}
                  aria-pressed={activeMarkerPosition === position.value}
                  title={position.label}
                  data-testid={`marker-position-${position.value}`}
                  onClick={() => setAppearancePatch({ markerPosition: position.value })}
                >
                  <span className={`marker-pos-dot pos-${index}`} aria-hidden="true" />
                </button>
              ))}
            </div>
            <button
              type="button"
              className="marker-reset-btn"
              title="恢复默认标识：显示、默认文案、底部居中"
              onClick={() => {
                setAppearancePatch({
                  showSimulationMark: true,
                  markerText: '模拟内容 · 仅供创作',
                  markerPosition: 'bottom-center',
                });
                notify('info', '已重置模拟标识为默认样式');
              }}
            >
              重置
            </button>
          </div>
          <div className="preview-scroll" ref={previewScrollRef} data-testid="preview-scroll">
            <div className="preview-backdrop">
              <div className="phone-showcase">
                <div className="phone-frame">
                  <div className="phone-notch" aria-hidden="true" />
                  <div className="phone-screen-mask">
                    <PhoneScreen
                      project={project}
                      interactive
                      emojiButtonRef={emojiButtonRef}
                      emojiOpen={emojiOpen}
                      onMessageContextMenu={(message, x, y) => {
                        setContextMenu({ messageId: message.id, x, y });
                      }}
                      onMessageClick={(message) => {
                        setSelectedId(message.id);
                        setInspectorTab('message');
                      }}
                      quoteDraft={quoteDraft}
                      onCancelQuote={() => {
                        setQuoteDraft(null);
                        setQuoteReplyText('');
                        notify('info', '已取消引用');
                      }}
                      quoteReplyText={quoteReplyText}
                      onQuoteReplyTextChange={setQuoteReplyText}
                      onQuoteReplySend={sendQuoteReply}
                      onStatusClick={() => setInspectorTab('status')}
                      onTitleClick={() => focusChatField('chat-title')}
                      onMoreClick={() => focusChatField('chat-title')}
                      onVoiceClick={toggleVoiceMode}
                      onInputClick={() => focusChatField(project.chat.inputMode === 'voice' ? 'chat-input-text' : 'chat-title')}
                      onEmojiClick={toggleEmojiPanel}
                      onPlusClick={() => window.dispatchEvent(new Event('wxchat:focus-composer'))}
                    />
                    {emojiOpen && (
                      <EmojiPickerOverlay
                        project={project}
                        dispatch={dispatch}
                        notify={notify}
                        anchorRef={emojiButtonRef}
                        onSendBuiltin={sendBuiltin}
                        onSendSticker={sendSticker}
                        onSendEmoji={sendEmoji}
                        onSendWxgf={sendWxgf}
                        onInsertWxgf={insertWxgfIntoSelectedText}
                        insertTarget={emojiInsertTarget}
                        mode={effectiveEmojiMode}
                        onModeChange={setEmojiMode}
                        onInsertEmoji={insertEmojiIntoSelectedText}
                        onManage={() => {
                          setEmojiOpen(false);
                          setInspectorTab('stickers');
                        }}
                        onClose={() => setEmojiOpen(false)}
                      />
                    )}
                  </div>
                </div>
                <div className="preview-caption">
                  <span>iPhone 逻辑视口 390 × 844</span>
                  <span className="caption-sep">/</span>
                  <span>长聊天自动延展，可滚动预览</span>
                </div>
              </div>
            </div>
          </div>
          <div className="stage-footer">
            <div className="stage-tip"><Info size={15} /> 点击手机里的状态栏、导航栏或输入栏，可直接打开对应编辑项。</div>
            <div className="stage-status-mini">
              <span className="status-mini-dot" />
              {project.messages.length} 条消息 · 状态栏 {project.statusBar.source === 'random' ? '随机' : '手动'} · {project.appearance.showSimulationMark ? '模拟标识已开' : '模拟标识已关'}
            </div>
          </div>
        </section>

        <RightPanel
          project={project}
          dispatch={dispatch}
          selectedId={selectedId}
          senderId={senderId}
          tab={inspectorTab}
          onTabChange={setInspectorTab}
          onSelectMessage={selectMessage}
          onSendSticker={sendSticker}
          onSendEmoji={sendEmoji}
          onSendBuiltin={sendBuiltin}
          onRandomizeStatus={randomizeStatus}
          notify={notify}
        />
      </main>

      {/* Offscreen full-height PhoneScreen used for pixel-accurate PNG export. */}
      <div className="export-stage" aria-hidden="true">
        <PhoneScreen project={exportProject} exportStill />
      </div>

      {exportOpen && (
        <ExportModal
          project={project}
          dispatch={dispatch}
          onClose={() => setExportOpen(false)}
          notify={notify}
        />
      )}

      {materialsOpen && (
        <MaterialsCenter
          project={project}
          dispatch={dispatch}
          notify={notify}
          onClose={() => setMaterialsOpen(false)}
          onOpenRandom={() => { setMaterialsOpen(false); setRandomOpen(true); }}
        />
      )}

      {randomOpen && (
        <RandomCenter
          project={project}
          dispatch={dispatch}
          notify={notify}
          onClose={() => setRandomOpen(false)}
          onOpenMaterials={() => { setRandomOpen(false); setMaterialsOpen(true); }}
        />
      )}

      {contextMenu && menuMessage && (
        <div
          className="message-context-menu"
          role="menu"
          aria-label="消息操作"
          data-testid="message-context-menu"
          style={{
            left: Math.max(12, Math.min(contextMenu.x, window.innerWidth - 236)),
            top: Math.max(12, Math.min(contextMenu.y, window.innerHeight - 268)),
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="message-context-head">
            <span className="message-context-eyebrow">{supportsQuote(menuMessage.kind) ? '引用 / 编辑消息' : '时间分隔线'}</span>
            <p>{menuSummary.length > 38 ? `${menuSummary.slice(0, 37)}…` : menuSummary || '空消息'}</p>
          </div>
          {supportsQuote(menuMessage.kind) && (
            <button type="button" role="menuitem" className="message-context-item is-primary" onClick={() => quoteMessage(menuMessage)} data-testid="context-quote">
              <QuoteGlyph size={15} />
              <span>引用消息</span>
              <span className="context-hint">回复带快照</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="message-context-item"
            onClick={() => {
              selectMessage(menuMessage.id);
              setContextMenu(null);
            }}
            data-testid="context-edit"
          >
            <EditIcon size={15} />
            <span>编辑消息</span>
          </button>
          <button type="button" role="menuitem" className="message-context-item" onClick={() => duplicateMessageFromMenu(menuMessage)} data-testid="context-duplicate">
            <Copy size={15} />
            <span>复制消息</span>
          </button>
          <div className="message-context-divider" />
          <button type="button" role="menuitem" className="message-context-item is-danger" onClick={() => deleteMessageFromMenu(menuMessage)} data-testid="context-delete">
            <Trash size={15} />
            <span>删除消息</span>
          </button>
        </div>
      )}

      {toast && (
        <div className={`toast toast-${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} data-testid="toast" key={toast.id}>
          <span className="toast-icon">{toastIcon}</span>
          <span className="toast-text">{toast.text}</span>
          <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="关闭提示"><Close size={14} /></button>
        </div>
      )}

      {busy === 'open' && (
        <div className="busy-banner" role="status"><span className="spinner" /> 正在打开项目文件…</div>
      )}
    </div>
  );
}

export default App;
