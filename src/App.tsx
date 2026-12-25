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
import { createQuoteSnapshot } from './model/quotes';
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
import { RightPanel, type InspectorTab } from './ui/RightPanel';
import { PhoneScreen } from './ui/PhoneScreen';
import { ExportModal } from './ui/ExportModal';
import { MaterialsCenter } from './ui/MaterialsCenter';
import { RandomCenter } from './ui/RandomCenter';
import { V11Studio } from './ui/V11Studio';
import type { Notice, NoticeKind, Notify } from './ui/notifier';
import {
  Close,
  Info,
  Warning,
  Check,
} from './ui/icons';
import type { MessageMenuAction } from './ui/PhoneScreen';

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
  const [exportOpen, setExportOpen] = useState(false);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [randomOpen, setRandomOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'open' | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [clearedBackup, setClearedBackup] = useState<Message[] | null>(null);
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
      setExportOpen(false);
      setAdvancedOpen(false);
      setClearedBackup(null);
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
    setExportOpen(false);
    setAdvancedOpen(false);
    setClearedBackup(null);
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

  /** Direct composer send: one click / Enter adds a real text bubble as the active speaker. */
  const sendFromComposer = () => {
    const text = project.chat.inputText.trim();
    if (!text) return;
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条，请先清空或删除部分消息`);
      return;
    }
    if (text.length > LIMITS.maxMessageText) {
      notify('error', `单条文字消息最多 ${LIMITS.maxMessageText} 个字符`);
      return;
    }
    const hadQuote = quoteDraft;
    const message: Message = {
      id: uid('m'),
      kind: 'text',
      senderId: currentSender.id,
      time: clockLabel(project.statusBar),
      text,
      ...(hadQuote ? { quote: hadQuote } : {}),
    };
    if (!dispatch({ type: 'message/add', message })) return;
    dispatch({ type: 'chat/set', patch: { inputText: '' } });
    setQuoteDraft(null);
    setQuoteReplyText('');
    setSelectedId(message.id);
    notify('ok', hadQuote ? `已由「${currentSender.name}」发送引用回复` : `已由「${currentSender.name}」发送消息`);
  };

  /** Inline bubble editing: validate the raw text (including WXGF tokens) and commit once. */
  const commitInlineText = (id: string, text: string): boolean => {
    const target = project.messages.find((message) => message.id === id);
    if (!target || target.kind !== 'text') {
      notify('error', '这条消息已不存在，无法保存修改');
      return false;
    }
    if (text.length > LIMITS.maxMessageText) {
      notify('error', `单条文字消息最多 ${LIMITS.maxMessageText} 个字符，修改未保存`);
      return false;
    }
    if (!dispatch({ type: 'message/update', id, patch: { text } })) {
      notify('error', '文字修改失败，已保留原文');
      return false;
    }
    setSelectedId(id);
    notify('ok', '文字已更新 · 保存项目后写入文件');
    return true;
  };

  /** One-click clear with a single-click undo for the current project session. */
  const clearChatMessages = () => {
    if (project.messages.length === 0) return;
    const snapshot = project.messages;
    if (!dispatch({ type: 'message/clear' })) return;
    setClearedBackup(snapshot);
    setSelectedId(null);
    setQuoteDraft(null);
    setQuoteReplyText('');
    setEmojiOpen(false);
  };

  const undoClearMessages = () => {
    if (!clearedBackup || clearedBackup.length === 0) return;
    const restored = clearedBackup;
    if (!dispatch({ type: 'message/restore', messages: restored })) return;
    setClearedBackup(null);
    setSelectedId(null);
    notify('ok', `已撤销清空，恢复 ${restored.length} 条消息`);
  };

  const openMaterials = () => {
    setAdvancedOpen(false);
    setRandomOpen(false);
    setEmojiOpen(false);
    setMaterialsOpen(true);
  };

  const openLegacyRandom = () => {
    setAdvancedOpen(false);
    setMaterialsOpen(false);
    setEmojiOpen(false);
    setRandomOpen(true);
  };

  const openAdvancedPanel = (tab: InspectorTab) => {
    setMaterialsOpen(false);
    setRandomOpen(false);
    setEmojiOpen(false);
    setInspectorTab(tab);
    setAdvancedOpen(true);
  };

  const quoteMessage = (message: Message) => {
    if (message.kind === 'time') {
      notify('info', '时间分隔线不支持引用');
      return;
    }
    const sender = project.users.find((user) => user.id === message.senderId);
    setQuoteDraft(createQuoteSnapshot(message, sender?.name ?? ''));
    setQuoteReplyText('');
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
      return;
    }
    const newId = uid('m');
    if (!dispatch({ type: 'message/duplicate', id: message.id, newId })) return;
    setSelectedId(newId);
    notify('ok', '已复制消息');
  };

  const deleteMessageFromMenu = (message: Message) => {
    if (!dispatch({ type: 'message/delete', id: message.id })) return;
    if (selectedId === message.id) setSelectedId(null);
    notify('info', '已删除这条消息；已发送内容中的引用快照不受影响');
  };

  const runMessageAction = (message: Message, action: MessageMenuAction) => {
    switch (action) {
      case 'quote':
        quoteMessage(message);
        break;
      case 'edit':
        selectMessage(message.id);
        setInspectorTab('message');
        break;
      case 'duplicate':
        duplicateMessageFromMenu(message);
        break;
      case 'delete':
        deleteMessageFromMenu(message);
        break;
    }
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
  const toastIcon = toast?.kind === 'error'
    ? <Warning size={17} />
    : toast?.kind === 'ok'
      ? <Check size={17} />
      : <Info size={17} />;
  const exportProject = resolveExportRange(project).project;

  return (
    <div className="v11-shell">
      <V11Studio
        project={project}
        exportProject={exportProject}
        dispatch={dispatch}
        notify={notify}
        dirty={dirty}
        filePath={filePath}
        hasUnsavedNew={hasUnsavedNew}
        busy={busy}
        senderId={currentSender.id}
        onSelectSender={(id) => setSenderId(id)}
        emojiOpen={emojiOpen}
        emojiButtonRef={emojiButtonRef}
        emojiInsertTarget={emojiInsertTarget}
        emojiMode={effectiveEmojiMode}
        onEmojiModeChange={setEmojiMode}
        onToggleEmoji={toggleEmojiPanel}
        onCloseEmoji={() => setEmojiOpen(false)}
        onToggleVoiceMode={toggleVoiceMode}
        onSendSticker={sendSticker}
        onSendEmoji={sendEmoji}
        onSendBuiltin={sendBuiltin}
        onSendWxgf={sendWxgf}
        onInsertWxgf={insertWxgfIntoSelectedText}
        onInsertEmoji={insertEmojiIntoSelectedText}
        onSave={() => void saveProject(false)}
        onSaveAs={() => void saveProject(true)}
        onOpenProject={() => void openProject()}
        onNewProject={newProject}
        onExport={() => setExportOpen(true)}
        onOpenMaterials={openMaterials}
        onOpenLegacyRandom={openLegacyRandom}
        onOpenAdvanced={openAdvancedPanel}
        onRandomizeStatus={randomizeStatus}
        onSelectMessage={(id) => selectMessage(id)}
        onMessageAction={runMessageAction}
        quoteDraft={quoteDraft}
        onCancelQuote={() => {
          setQuoteDraft(null);
          setQuoteReplyText('');
          notify('info', '已取消引用');
        }}
        quoteReplyText={quoteReplyText}
        onQuoteReplyTextChange={setQuoteReplyText}
        onQuoteReplySend={sendQuoteReply}
        onComposerChange={(value) => dispatch({ type: 'chat/set', patch: { inputText: value } })}
        onComposerSend={sendFromComposer}
        onInlineTextCommit={commitInlineText}
        clearedBackup={clearedBackup}
        onClearChat={clearChatMessages}
        onUndoClear={undoClearMessages}
      />

      {advancedOpen && (
        <div className="v11-advanced-layer" role="dialog" aria-modal="true" aria-label="高级设置面板">
          <button
            type="button"
            className="v11-advanced-backdrop"
            aria-label="关闭高级设置"
            tabIndex={-1}
            onClick={() => setAdvancedOpen(false)}
          />
          <section className="v11-advanced-drawer" data-testid="advanced-drawer">
            <header className="v11-advanced-head">
              <div>
                <span>完整属性 · 按需展开</span>
                <strong>高级设置</strong>
              </div>
              <button
                type="button"
                className="v11-advanced-close"
                onClick={() => setAdvancedOpen(false)}
                data-testid="close-advanced"
                aria-label="关闭高级设置"
              >
                <Close size={17} />
              </button>
            </header>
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
          </section>
        </div>
      )}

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

      {toast && (
        <div className={`toast toast-${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} data-testid="toast" key={toast.id}>
          <span className="toast-icon">{toastIcon}</span>
          <span className="toast-text">{toast.text}</span>
          <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="关闭提示"><Close size={14} /></button>
        </div>
      )}
    </div>
  );
}

export default App;
