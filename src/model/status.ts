import type {
  NetworkType,
  StatusDraft,
  StatusField,
  StatusLocks,
  StatusRandomRuleKey,
  StatusRandomRules,
} from './types';

export type { StatusDraft } from './types';

export const STATUS_FIELDS: StatusField[] = ['time', 'battery', 'signal', 'network'];
export const STATUS_RANDOM_RULE_KEYS: StatusRandomRuleKey[] = [
  'time',
  'battery',
  'charging',
  'signal',
  'network',
  'muted',
];
export const STATUS_FIELD_LABELS: Record<StatusField, string> = {
  time: '时间',
  battery: '电量',
  signal: '信号',
  network: '网络',
};

function randomInt(min: number, max: number, rng: () => number): number {
  const value = Math.floor(rng() * (max - min + 1)) + min;
  return Math.min(max, Math.max(min, value));
}

const NETWORKS: NetworkType[] = ['5g', '5g', '5g', '4g', '4g', 'wifi', 'wifi'];

/**
 * Random status in sensible ranges: 00:00–23:59, battery 1–100 %, signal 1–4,
 * Wi-Fi 1–3 bars. It returns only the status fields and never touches chat data.
 */
export function randomStatus(rng: () => number = Math.random): StatusDraft {
  const u = () => Math.min(0.999999999, Math.max(0, rng()));
  const hour = randomInt(0, 23, u);
  const minute = randomInt(0, 59, u);
  const battery = randomInt(1, 100, u);
  const charging = u() < 0.22;
  const network = NETWORKS[Math.min(NETWORKS.length - 1, Math.floor(u() * NETWORKS.length))];
  const signal = network === 'wifi' ? randomInt(1, 4, u) : randomInt(2, 4, u);
  const wifiBars = randomInt(1, 3, u);
  const muted = u() < 0.55;
  return { hour, minute, battery, charging, signal, network, wifiBars, muted };
}

export function statusDraftFromConfig(status: StatusDraft): StatusDraft {
  return {
    hour: status.hour,
    minute: status.minute,
    battery: status.battery,
    charging: status.charging,
    signal: status.signal,
    network: status.network,
    wifiBars: status.wifiBars,
    muted: status.muted,
  };
}

/**
 * Randomise only the requested groups. A field omitted from `fields` is never
 * returned, so callers can merge the partial result without touching locked data.
 */
export function randomStatusFields(
  current: StatusDraft,
  fields: readonly StatusField[],
  rng: () => number = Math.random,
): Partial<StatusDraft> {
  const u = () => Math.min(0.999999999, Math.max(0, rng()));
  const result: Partial<StatusDraft> = {};
  if (fields.includes('time')) {
    result.hour = randomInt(0, 23, u);
    result.minute = randomInt(0, 59, u);
  }
  if (fields.includes('battery')) {
    result.battery = randomInt(1, 100, u);
    result.charging = u() < 0.22;
  }
  if (fields.includes('network')) {
    result.network = NETWORKS[Math.min(NETWORKS.length - 1, Math.floor(u() * NETWORKS.length))];
    if (result.network === 'wifi') result.wifiBars = randomInt(1, 3, u);
  }
  if (fields.includes('signal')) {
    result.signal = randomInt(1, 4, u);
    // On Wi-Fi the Wi-Fi bars are the visible signal meter, so randomise both.
    if (current.network === 'wifi' && !fields.includes('network')) result.wifiBars = randomInt(1, 3, u);
  }
  return result;
}

/**
 * Full random when all four groups are unlocked; otherwise only the unlocked
 * groups change. Returns null when every group is locked.
 */
export function randomStatusForUnlocked(
  current: StatusDraft,
  locks: StatusLocks,
  rng: () => number = Math.random,
): Partial<StatusDraft> | null {
  const unlocked = STATUS_FIELDS.filter((field) => !locks[field]);
  if (unlocked.length === 0) return null;
  if (unlocked.length === STATUS_FIELDS.length) return randomStatus(rng);
  return randomStatusFields(current, unlocked, rng);
}

/**
 * Randomise according to the two user-facing layers:
 *  1. `locks` protects the current value of a status group (time / battery / signal / network).
 *  2. `rules` decides which groups participate in a random action at all.
 * A lock always wins; charging follows the battery lock, and mute has no lock.
 * Returns null when no effective switch is enabled, allowing the caller to
 * explain why nothing changed without touching chat content.
 */
export function randomStatusWithOptions(
  current: StatusDraft,
  locks: StatusLocks,
  rules: StatusRandomRules,
  rng: () => number = Math.random,
): Partial<StatusDraft> | null {
  const u = () => Math.min(0.999999999, Math.max(0, rng()));
  const result: Partial<StatusDraft> = {};
  let changed = false;

  if (rules.time && !locks.time) {
    result.hour = randomInt(0, 23, u);
    result.minute = randomInt(0, 59, u);
    changed = true;
  }
  if (rules.battery && !locks.battery) {
    result.battery = randomInt(1, 100, u);
    changed = true;
  }
  // Charging is an independent random switch, but locking battery protects
  // the whole battery group (percentage, charging bolt and energy colour).
  if (rules.charging && !locks.battery) {
    result.charging = u() < 0.22;
    changed = true;
  }

  const canNetwork = rules.network && !locks.network;
  let nextNetwork: NetworkType = current.network;
  if (canNetwork) {
    nextNetwork = NETWORKS[Math.min(NETWORKS.length - 1, Math.floor(u() * NETWORKS.length))];
    result.network = nextNetwork;
    if (nextNetwork === 'wifi') {
      result.wifiBars = randomInt(1, 3, u);
    }
    changed = true;
  }
  if (rules.signal && !locks.signal) {
    result.signal = randomInt(1, 4, u);
    // Wi-Fi has bars instead of cellular dots; keep both readings sensible.
    if (nextNetwork === 'wifi') {
      result.wifiBars = randomInt(1, 3, u);
    }
    changed = true;
  }
  if (rules.muted) {
    result.muted = u() < 0.55;
    changed = true;
  }

  return changed ? result : null;
}

export function describeStatus(status: StatusDraft): string {
  const net = status.network === 'wifi' ? 'Wi-Fi' : status.network.toUpperCase();
  const time = `${String(status.hour).padStart(2, '0')}:${String(status.minute).padStart(2, '0')}`;
  return `${time} · ${net} · 电量 ${status.battery}%${status.charging ? '（充电中）' : ''}`;
}

export function networkLabel(network: NetworkType): string {
  return network === 'wifi' ? 'Wi-Fi' : network.toUpperCase();
}

export function statusSummaryFromDraft(draft: StatusDraft): string {
  return describeStatus(draft);
}
