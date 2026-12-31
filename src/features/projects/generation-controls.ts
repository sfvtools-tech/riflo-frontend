import { isNonNegativeNumber, isOneOf, isPositiveInt, isRecord } from '../../shared/lib/validate.ts';
export { formatExactTimestamp, formatTimestamp } from '../../shared/lib/format.ts';
import { formats, isFormat, type Format, type Selection } from './generation-response.ts';

export type ControlValue = string | number | boolean | null;
export type GenerationDefaults = Partial<Record<Format, Record<string, ControlValue>>>;
export type GenerationControls = {
  focus?: string;
  sourceWindow?: { startSeconds: number; endSeconds: number };
  formats?: GenerationDefaults;
};
export type ControlChoices = Record<Format, Record<string, readonly ControlValue[]>>;
export type ControlsOptions = {
  version: 1;
  available: boolean;
  choices: ControlChoices;
  builtins: GenerationDefaults;
};
export type ControlsAvailability = ControlsOptions & {
  threadAvailable?: boolean;
  focusMaxCharacters: number;
  minVideoWindowSeconds?: number;
  defaults: GenerationDefaults;
  defaultsStatus: 'resolved' | 'unavailable';
};
export type ControlsSnapshot = GenerationControls & {
  version: 1;
  status: 'resolved' | 'unavailable';
  formats: GenerationDefaults;
  origins: Partial<Record<Format, Record<string, 'explicit' | 'saved' | 'builtin'>>>;
};
export type ControlsLimits = {
  focusMaxCharacters?: number;
  minVideoWindowSeconds?: number;
};

export const defaultMinVideoWindowSeconds = 10;

const defaultsStatuses = ['resolved', 'unavailable'] as const;
const controlOrigins = ['explicit', 'saved', 'builtin'] as const;

const isControlValue = (value: unknown): value is ControlValue =>
  typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';
// Clip duration is seconds or null (Auto: Riflo picks the length); null is valid but not listed in backend choices.
const nullable = (format: string, key: string) => format === 'short_videos' && key === 'duration';
export const withAuto = (format: string, key: string, choices: readonly ControlValue[]) =>
  nullable(format, key) ? [null, ...choices] : choices;

function invalid(): never {
  throw new Error('Generation settings could not be read.');
}

export function readDefaults(v: unknown, choices?: ControlChoices): GenerationDefaults {
  if (!isRecord(v)) invalid();
  for (const [format, fields] of Object.entries(v)) {
    if (!isFormat(format) || !isRecord(fields)) invalid();
    const allowed = choices?.[format];
    if (choices && !isRecord(allowed)) invalid();
    for (const [key, value] of Object.entries(fields)) {
      if (nullable(format, key) ? value !== null && typeof value !== 'number' : !key || !isControlValue(value)) invalid();
      if (allowed && (!Object.hasOwn(allowed, key) || !withAuto(format, key, allowed[key]).includes(value as ControlValue))) invalid();
    }
  }
  return v as GenerationDefaults;
}

export function readControls(
  v: unknown,
  selection?: Selection,
  limits?: ControlsLimits,
): GenerationControls {
  if (!isRecord(v) || Object.keys(v).some(key => !['focus', 'sourceWindow', 'formats'].includes(key))) {
    invalid();
  }
  if (v.focus !== undefined && (
    typeof v.focus !== 'string' ||
    (limits?.focusMaxCharacters !== undefined && v.focus.length > limits.focusMaxCharacters) ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(v.focus)
  )) {
    invalid();
  }
  if (v.formats !== undefined) {
    readDefaults(v.formats);
    if (selection && Object.keys(v.formats as object).some(key => !selection[key as Format])) {
      invalid();
    }
  }
  if (v.sourceWindow !== undefined) {
    const w = v.sourceWindow;
    const minVideoWindow = limits?.minVideoWindowSeconds ?? defaultMinVideoWindowSeconds;
    if (
      !isRecord(w) ||
      Object.keys(w).length !== 2 ||
      !isNonNegativeNumber(w.startSeconds) ||
      !isNonNegativeNumber(w.endSeconds) ||
      w.endSeconds <= w.startSeconds ||
      (selection?.short_videos && w.endSeconds - w.startSeconds < minVideoWindow)
    ) {
      invalid();
    }
  }
  return v as GenerationControls;
}

export function readControlsOptions(v: unknown): ControlsOptions {
  if (!isRecord(v) || v.version !== 1 || typeof v.available !== 'boolean' || !isRecord(v.choices)) {
    invalid();
  }
  if (Object.keys(v.choices).some(format => !isFormat(format))) invalid();
  for (const [format] of formats) {
    const fields = v.choices[format];
    if (!isRecord(fields)) invalid();
    for (const [key, values] of Object.entries(fields)) {
      if (!key || !Array.isArray(values) || !values.every(isControlValue)) invalid();
    }
  }
  readDefaults(v.builtins, v.choices as ControlChoices);
  return v as ControlsOptions;
}

export function readControlsAvailability(v: unknown): ControlsAvailability {
  const options = readControlsOptions(v);
  const item = v as ControlsAvailability;
  if (
    !isOneOf(item.defaultsStatus, defaultsStatuses) ||
    !isPositiveInt(item.focusMaxCharacters)
  ) {
    invalid();
  }
  if (
    item.minVideoWindowSeconds !== undefined &&
    (!isNonNegativeNumber(item.minVideoWindowSeconds) || item.minVideoWindowSeconds <= 0)
  ) {
    invalid();
  }
  if (item.threadAvailable !== undefined && typeof item.threadAvailable !== 'boolean') {
    invalid();
  }
  readDefaults(item.defaults, options.choices);
  return item;
}

export function readControlsSnapshot(v: unknown): ControlsSnapshot {
  if (
    !isRecord(v) ||
    v.version !== 1 ||
    !isOneOf(v.status, defaultsStatuses) ||
    !isRecord(v.formats) ||
    !isRecord(v.origins)
  ) {
    invalid();
  }
  readControls({
    ...(v.focus !== undefined ? { focus: v.focus } : {}),
    ...(v.sourceWindow !== undefined ? { sourceWindow: v.sourceWindow } : {}),
    formats: v.formats,
  });
  for (const [format, fields] of Object.entries(v.origins)) {
    if (!isFormat(format) || !isRecord(fields)) invalid();
    for (const [field, origin] of Object.entries(fields)) {
      if (!field || !isOneOf(origin, controlOrigins)) {
        invalid();
      }
    }
  }
  const snapshotFormats = v.formats as GenerationDefaults;
  for (const [format, fields] of Object.entries(snapshotFormats)) {
    const origins = v.origins[format];
    if (
      !fields ||
      !isRecord(origins) ||
      Object.keys(fields).some(field => !Object.hasOwn(origins, field)) ||
      Object.keys(origins).some(field => !Object.hasOwn(fields, field))
    ) {
      invalid();
    }
  }
  if (Object.keys(v.origins).some(format => !Object.hasOwn(snapshotFormats, format))) invalid();
  return v as ControlsSnapshot;
}

export function rebaseDefaults(
  previous: GenerationDefaults,
  latest: GenerationDefaults,
  current: GenerationDefaults,
): GenerationDefaults {
  const result: GenerationDefaults = {};
  const formatKeys = new Set([
    ...Object.keys(previous),
    ...Object.keys(latest),
    ...Object.keys(current),
  ]) as Set<Format>;
  for (const format of formatKeys) {
    const prevFields = previous[format] ?? {};
    const latestFields = latest[format] ?? {};
    const currentFields = current[format] ?? {};
    const fieldKeys = new Set([
      ...Object.keys(prevFields),
      ...Object.keys(latestFields),
      ...Object.keys(currentFields),
    ]);
    const merged: Record<string, ControlValue> = {};
    for (const field of fieldKeys) {
      const value = currentFields[field] === prevFields[field] ? latestFields[field] : currentFields[field];
      if (value !== undefined) merged[field] = value;
    }
    if (Object.keys(merged).length) result[format] = merged;
  }
  return result;
}

export function resolvedFields(
  format: Format,
  options: Pick<ControlsAvailability, 'defaults' | 'builtins'>,
  edits: GenerationDefaults = {},
) {
  return {
    ...options.builtins[format],
    ...options.defaults[format],
    ...edits[format],
  } as Record<string, ControlValue>;
}

export function threadMaximum(
  format: Format,
  options: ControlsAvailability | undefined,
  edits: GenerationDefaults,
): number | null {
  if (format !== 'x_posts' || !options?.available) return 1;
  const fields = resolvedFields(format, options, edits);
  return fields.mode !== 'thread'
    ? 1
    : typeof fields.maxPosts === 'number' && fields.numbering ? fields.maxPosts : null;
}

export function parseTimeInput(raw: string): number {
  const value = raw.trim();
  if (!value) return Number.NaN;
  if (!value.includes(':')) {
    if (!/^\d+(?:\.\d+)?$/.test(value)) return Number.NaN;
    const seconds = Number(value);
    return Number.isFinite(seconds) ? seconds : Number.NaN;
  }
  const parts = value.split(':');
  if (parts.length !== 2 && parts.length !== 3) return Number.NaN;
  const secondsPart = parts.at(-1)!;
  if (!/^\d{1,2}(?:\.\d+)?$/.test(secondsPart)) return Number.NaN;
  const [seconds, fraction = '0'] = secondsPart.split('.');
  if (Number(seconds) >= 60) return Number.NaN;
  let whole: number;
  if (parts.length === 2) {
    if (!/^\d+$/.test(parts[0]!)) return Number.NaN;
    whole = Number(parts[0]!) * 60 + Number(seconds);
  } else {
    if (!/^\d+$/.test(parts[0]!) || !/^\d{1,2}$/.test(parts[1]!)) return Number.NaN;
    const minutes = Number(parts[1]!);
    if (minutes >= 60) return Number.NaN;
    whole = Number(parts[0]!) * 3600 + minutes * 60 + Number(seconds);
  }
  // Parse whole seconds and typed decimals as one literal: 60 + 1.029 drifts, "61.029" does not.
  return Number(`${whole}.${fraction}`);
}

// Exact times come from a moment or saved clip; editing that field clears them.
export type SourceDraft = { focus: string; start: string; end: string; exactStart?: number; exactEnd?: number };

/** Which Step 2 field a buildControls error belongs to, so it renders inline there. */
export type ControlErrorField = 'focus' | 'window';
const fieldError = (field: ControlErrorField, message: string) => Object.assign(new Error(message), { field });
export const controlErrorField = (cause: unknown): ControlErrorField | undefined =>
  cause instanceof Error && 'field' in cause ? cause.field as ControlErrorField : undefined;

export function buildControls(
  format: Format,
  edits: GenerationDefaults,
  source: SourceDraft,
  duration: number | null,
  limits?: ControlsLimits & Partial<Pick<ControlsAvailability, 'builtins' | 'defaults'>>,
): GenerationControls {
  let formatEdits = edits[format];
  if (format === 'x_posts' && formatEdits) {
    const resolvedMode = formatEdits.mode ?? limits?.defaults?.x_posts?.mode ?? limits?.builtins?.x_posts?.mode;
    const hasDefaults = limits !== undefined && ('builtins' in limits || 'defaults' in limits);
    if ((resolvedMode !== undefined || hasDefaults) && resolvedMode !== 'thread' &&
        (Object.hasOwn(formatEdits, 'maxPosts') || Object.hasOwn(formatEdits, 'numbering'))) {
      const { maxPosts: _maxPosts, numbering: _numbering, ...rest } = formatEdits;
      formatEdits = Object.keys(rest).length ? rest : undefined;
    }
  }
  const controls: GenerationControls = {
    ...(source.focus.trim() ? { focus: source.focus.trim() } : {}),
    ...(formatEdits ? { formats: { [format]: formatEdits } } : {}),
  };
  try {
    readControls(controls.focus ? { focus: controls.focus } : {}, undefined, limits);
  } catch {
    throw fieldError('focus', `Keep the focus${limits?.focusMaxCharacters ? ` under ${limits.focusMaxCharacters} characters` : ''} and remove special characters.`);
  }
  const start = source.start.trim();
  const end = source.end.trim();
  if (start !== '' || end !== '') {
    if (!start || !end) {
      throw fieldError('window', 'Enter both source window times.');
    }
    const startSeconds = source.exactStart ?? parseTimeInput(start);
    const endSeconds = source.exactEnd ?? parseTimeInput(end);
    if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) {
      throw fieldError('window', 'Enter times as mm:ss (e.g. 1:30) or seconds.');
    }
    controls.sourceWindow = { startSeconds, endSeconds };
    if (duration === null || controls.sourceWindow.endSeconds > duration) {
      throw fieldError('window', 'The source window must fit within the original video.');
    }
  }
  const minWindow = limits?.minVideoWindowSeconds ?? defaultMinVideoWindowSeconds;
  try {
    readControls(controls, { [format]: 1 }, limits);
  } catch {
    throw fieldError('window',
      format === 'short_videos'
        ? `Video windows must span at least ${minWindow === 10 ? 'ten' : minWindow} seconds.`
        : 'End time must be after start time.',
    );
  }
  return controls;
}
