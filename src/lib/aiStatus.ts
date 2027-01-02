import type { AIStatusResponse } from '../types/domain';

const INVALID_MODEL_TOKENS = new Set(['undefined', 'null', 'nan', 'none']);

export function sanitizeModelName(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (INVALID_MODEL_TOKENS.has(trimmed.toLowerCase())) return null;
  if (/\s/.test(trimmed)) return null;
  return trimmed;
}

export function formatAiProviderLabel(
  aiStatus: AIStatusResponse | null | undefined,
  localPreviewMode: boolean
): string {
  if (localPreviewMode) return 'Local preview parser active';
  if (!aiStatus) return 'Checking AI configuration...';

  const hasExternalAi = Boolean(aiStatus.groqConfigured || aiStatus.openRouterConfigured);
  if (!hasExternalAi || aiStatus.activeProvider === 'none') {
    return 'External AI keys missing';
  }

  if (aiStatus.activeProvider === 'groq') {
    const model = sanitizeModelName(aiStatus.groqModel);
    return model ? `Groq AI (${model})` : 'Groq AI — Configuration incomplete';
  }

  if (aiStatus.activeProvider === 'openrouter') {
    const model = sanitizeModelName(aiStatus.openRouterModel);
    return model ? `OpenRouter (${model})` : 'OpenRouter — Configuration incomplete';
  }

  return 'Configuration incomplete';
}

export function formatModelBadge(raw: string | null | undefined): string {
  return sanitizeModelName(raw) ?? 'Configuration incomplete';
}

export function isAiProviderReady(aiStatus: AIStatusResponse | null | undefined): boolean {
  if (!aiStatus) return false;
  if (aiStatus.activeProvider === 'groq') {
    return Boolean(aiStatus.groqConfigured && sanitizeModelName(aiStatus.groqModel));
  }
  if (aiStatus.activeProvider === 'openrouter') {
    return Boolean(aiStatus.openRouterConfigured && sanitizeModelName(aiStatus.openRouterModel));
  }
  return false;
}
