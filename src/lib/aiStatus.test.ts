import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAiProviderLabel,
  formatModelBadge,
  isAiProviderReady,
  sanitizeModelName,
} from './aiStatus.ts';
import type { AIStatusResponse } from '../types/domain.ts';

test('sanitizeModelName rejects undefined, null, empty, and literal invalid strings', () => {
  assert.equal(sanitizeModelName(undefined), null);
  assert.equal(sanitizeModelName(null), null);
  assert.equal(sanitizeModelName(''), null);
  assert.equal(sanitizeModelName('   '), null);
  assert.equal(sanitizeModelName('undefined'), null);
  assert.equal(sanitizeModelName('NULL'), null);
  assert.equal(sanitizeModelName('bad model name'), null);
  assert.equal(sanitizeModelName('openai/gpt-oss-20b'), 'openai/gpt-oss-20b');
  assert.equal(sanitizeModelName('  llama-3.3-70b-versatile  '), 'llama-3.3-70b-versatile');
});

test('formatAiProviderLabel never outputs undefined for missing or invalid models', () => {
  const missingGroqModel: AIStatusResponse = {
    groqConfigured: true,
    openRouterConfigured: false,
    groqModel: null,
    openRouterModel: null,
    activeProvider: 'groq',
    modelConfigured: false,
    message: 'Config incomplete',
  };
  const label = formatAiProviderLabel(missingGroqModel, false);
  assert.equal(label, 'Groq AI — Configuration incomplete');
  assert.equal(label.includes('undefined'), false);

  const literalUndefined: AIStatusResponse = {
    ...missingGroqModel,
    groqModel: 'undefined',
  };
  assert.equal(formatAiProviderLabel(literalUndefined, false), 'Groq AI — Configuration incomplete');
  assert.equal(isAiProviderReady(literalUndefined), false);

  const validGroq: AIStatusResponse = {
    ...missingGroqModel,
    groqModel: 'openai/gpt-oss-20b',
    modelConfigured: true,
  };
  assert.equal(formatAiProviderLabel(validGroq, false), 'Groq AI (openai/gpt-oss-20b)');
  assert.equal(isAiProviderReady(validGroq), true);
});

test('formatAiProviderLabel handles OpenRouter, preview mode, and unconfigured states', () => {
  const orMissing: AIStatusResponse = {
    groqConfigured: false,
    openRouterConfigured: true,
    groqModel: null,
    openRouterModel: '',
    activeProvider: 'openrouter',
    message: '',
  };
  assert.equal(formatAiProviderLabel(orMissing, false), 'OpenRouter — Configuration incomplete');
  assert.equal(isAiProviderReady(orMissing), false);

  const orValid: AIStatusResponse = {
    ...orMissing,
    openRouterModel: 'openrouter/free',
  };
  assert.equal(formatAiProviderLabel(orValid, false), 'OpenRouter (openrouter/free)');
  assert.equal(isAiProviderReady(orValid), true);

  assert.equal(formatAiProviderLabel(orMissing, true), 'Local preview parser active');
  assert.equal(
    formatAiProviderLabel(
      {
        groqConfigured: false,
        openRouterConfigured: false,
        groqModel: null,
        openRouterModel: null,
        activeProvider: 'none',
        message: '',
      },
      false
    ),
    'External AI keys missing'
  );
  assert.equal(formatModelBadge(undefined), 'Configuration incomplete');
});
