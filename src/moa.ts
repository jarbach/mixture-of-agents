/**
 * Mixture-of-Agents (MoA) Implementation
 * 
 * Orchestrates multiple models in parallel, then synthesizes their responses
 * through a deliberation/aggregation process.
 * 
 * Based on Hermes v0.18 MoA pattern + OpenClaw parallel-research skill.
 */

import * as fs from 'fs';
import * as path from 'path';
import { MoACache, defaultCache, type CacheConfig, type CacheStats } from './cache';

// OpenClaw exec tool - will be provided at runtime
declare const exec: (params: { command: string; timeout?: number; pty?: boolean }) => Promise<any>;

/**
 * Configuration for a single model participant in MoA
 */
export interface MoAModel {
  /** Model identifier (e.g., 'ollama/qwen3.5:cloud', 'claude-sonnet-4') */
  model: string;
  
  /** Optional system prompt override for this model */
  systemPrompt?: string;
  
  /** Model-specific temperature (default: 0.7) */
  temperature?: number;
  
  /** Weight for this model's response in aggregation (default: 1.0) */
  weight?: number;
  
  /** Skip this model if true (useful for A/B testing) */
  disabled?: boolean;
}

/**
 * MoA deliberation configuration
 */
export interface MoAConfig {
  /** List of models to query in parallel */
  models: MoAModel[];
  
  /** Aggregator model (default: first model in list) */
  aggregatorModel?: string;
  
  /** System prompt for aggregator (optional) */
  aggregatorSystemPrompt?: string;
  
  /** Enable live streaming of aggregator response (default: false) */
  streamAggregator?: boolean;
  
  /** Save deliberation trace to JSONL (default: false) */
  saveTrace?: boolean;
  
  /** Trace file path (default: /workspace/logs/moa-traces.jsonl) */
  tracePath?: string;
  
  /** Enable response caching (default: true) */
  enableCache?: boolean;
  
  /** Cache TTL in hours (default: 24) */
  cacheTtlHours?: number;
  
  /** Timeout per model in seconds (default: 120) */
  timeoutSeconds?: number;
  
  /** Maximum token budget for aggregator (default: 8192) */
  maxTokens?: number;
}

/**
 * Individual model response
 */
export interface ModelResponse {
  /** Model that generated this response */
  model: string;
  
  /** Response content */
  content: string;
  
  /** Generation time in milliseconds */
  durationMs: number;
  
  /** Whether this response was successful */
  success: boolean;
  
  /** Error message if failed */
  error?: string;
  
  /** Token usage (if available) */
  tokens?: {
    prompt: number;
    completion: number;
    total: number;
  };
}

/**
 * Aggregated/synthesized response from MoA deliberation
 */
export interface AggregatedResponse {
  /** Synthesized content from aggregator */
  content: string;
  
  /** All individual model responses */
  individualResponses: ModelResponse[];
  
  /** Aggregation duration in milliseconds */
  durationMs: number;
  
  /** Aggregator model used */
  aggregatorModel: string;
  
  /** Whether aggregation was successful */
  success: boolean;
  
  /** Error message if failed */
  error?: string;
}

/**
 * Deliberation trace for persistence
 */
export interface MoATrace {
  /** Unique trace ID */
  id: string;
  
  /** Timestamp */
  timestamp: string;
  
  /** Original prompt */
  prompt: string;
  
  /** MoA configuration */
  config: MoAConfig;
  
  /** Individual model responses */
  responses: ModelResponse[];
  
  /** Final aggregated response */
  aggregated: AggregatedResponse;
  
  /** Total duration in milliseconds */
  totalDurationMs: number;
}

/**
 * Default MoA presets for common use cases
 */
export const MOA_PRESETS: Record<string, MoAConfig> = {
  /** Balanced - Mix of speed and quality */
  balanced: {
    models: [
      { model: 'ollama/qwen3.5:cloud', weight: 1.0 },
      { model: 'ollama/qwen2.5-coder:7b', weight: 1.0 },
      { model: 'ollama/mistral-nemo:latest', weight: 0.8 }
    ],
    aggregatorModel: 'ollama/qwen3.5:cloud',
    timeoutSeconds: 120,
    saveTrace: false
  },
  
  /** Quality - Maximum accuracy, slower */
  quality: {
    models: [
      { model: 'ollama/qwen3.5:cloud', weight: 1.2 },
      { model: 'ollama/qwen2.5-coder:7b', weight: 1.0 },
      { model: 'ollama/mistral-nemo:latest', weight: 0.8 },
      { model: 'ollama/llama-3.1-8b', weight: 0.8 }
    ],
    aggregatorModel: 'ollama/qwen3.5:cloud',
    timeoutSeconds: 180,
    saveTrace: true
  },
  
  /** Speed - Fastest possible, lower quality */
  speed: {
    models: [
      { model: 'ollama/qwen2.5-coder:7b', weight: 1.0 },
      { model: 'ollama/mistral-nemo:latest', weight: 1.0 }
    ],
    aggregatorModel: 'ollama/qwen2.5-coder:7b',
    timeoutSeconds: 60,
    saveTrace: false
  },
  
  /** Code Review - Specialized for code analysis */
  codeReview: {
    models: [
      { model: 'ollama/qwen2.5-coder:7b', weight: 1.2, systemPrompt: 'You are an expert code reviewer. Focus on bugs, security issues, and best practices.' },
      { model: 'ollama/qwen3.5:cloud', weight: 1.0 },
      { model: 'ollama/mistral-nemo:latest', weight: 0.8, systemPrompt: 'Review this code for readability and maintainability.' }
    ],
    aggregatorModel: 'ollama/qwen2.5-coder:7b',
    aggregatorSystemPrompt: 'You are a senior engineer synthesizing code reviews. Identify the most critical issues and provide actionable recommendations.',
    timeoutSeconds: 180,
    saveTrace: true
  }
};

/**
 * Run multiple models in parallel and aggregate their responses
 * 
 * @param prompt - The prompt to send to all models
 * @param config - MoA configuration (or preset name)
 * @returns Aggregated response with individual responses
 */
export async function mixtureOfAgents(
  prompt: string,
  config: MoAConfig | string = 'balanced',
  cache?: MoACache
): Promise<AggregatedResponse> {
  const startTime = Date.now();
  const resolvedConfig: MoAConfig = typeof config === 'string' 
    ? MOA_PRESETS[config] || MOA_PRESETS.balanced
    : config;
  
  const useCache = resolvedConfig.enableCache !== false && cache !== undefined;
  
  // Filter out disabled models
  const activeModels = resolvedConfig.models.filter(m => !m.disabled);
  
  if (activeModels.length === 0) {
    throw new Error('No active models configured for MoA');
  }
  
  // Check cache for full MoA result
  if (useCache && cache) {
    const modelIds = activeModels.map(m => m.model);
    const cachedResult = cache.get(prompt, modelIds);
    
    if (cachedResult) {
      console.log('[MoA] Cache HIT - returning cached result');
      // Parse cached result
      try {
        return JSON.parse(cachedResult);
      } catch (error) {
        console.warn('[MoA] Cache parse error, proceeding with normal execution');
      }
    } else {
      console.log('[MoA] Cache MISS - executing deliberation');
    }
  }
  
  console.log(`[MoA] Querying ${activeModels.length} models in parallel...`);
  
  // Spawn sub-agents for each model (parallel execution)
  const subagentTasks = activeModels.map(async (modelConfig) => {
    const taskStart = Date.now();
    
    try {
      // Build system prompt
      const systemPrompt = modelConfig.systemPrompt || 
        `You are one of ${activeModels.length} models participating in a Mixture-of-Agents deliberation.
Provide your best, most accurate response to the prompt. Your response will be reviewed and synthesized
with others to create the final answer.`;
      
      // For now, we'll use exec to call ollama directly
      // In production, this would use OpenClaw's model API
      const response = await callModelWithOllama(
        modelConfig.model,
        prompt,
        systemPrompt,
        modelConfig.temperature || 0.7,
        resolvedConfig.timeoutSeconds || 120
      );
      
      const duration = Date.now() - taskStart;
      
      return {
        model: modelConfig.model,
        content: response.content,
        durationMs: duration,
        success: true,
        tokens: response.tokens
      } as ModelResponse;
    } catch (error) {
      const duration = Date.now() - taskStart;
      return {
        model: modelConfig.model,
        content: '',
        durationMs: duration,
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      } as ModelResponse;
    }
  });
  
  // Wait for all models to respond
  const individualResponses = await Promise.all(subagentTasks);
  
  console.log(`[MoA] Received ${individualResponses.filter(r => r.success).length}/${individualResponses.length} successful responses`);
  
  // Aggregate responses
  const successfulResponses = individualResponses.filter(r => r.success);
  
  if (successfulResponses.length === 0) {
    return {
      content: '',
      individualResponses,
      durationMs: Date.now() - startTime,
      aggregatorModel: resolvedConfig.aggregatorModel || activeModels[0].model,
      success: false,
      error: 'All models failed to generate responses'
    };
  }
  
  // Run aggregator
  console.log('[MoA] Running aggregator to synthesize responses...');
  const aggregationStart = Date.now();
  
  const aggregatedContent = await runAggregator(
    prompt,
    successfulResponses,
    resolvedConfig
  );
  
  const aggregationDuration = Date.now() - aggregationStart;
  
  const result: AggregatedResponse = {
    content: aggregatedContent.content,
    individualResponses,
    durationMs: Date.now() - startTime,
    aggregatorModel: aggregatedContent.model,
    success: aggregatedContent.success,
    error: aggregatedContent.error
  };
  
  // Save trace if enabled
  if (resolvedConfig.saveTrace) {
    await saveTrace({
      id: `moa-${Date.now()}`,
      timestamp: new Date().toISOString(),
      prompt,
      config: resolvedConfig,
      responses: individualResponses,
      aggregated: result,
      totalDurationMs: Date.now() - startTime
    }, resolvedConfig.tracePath);
  }
  
  console.log(`[MoA] Deliberation complete in ${result.durationMs}ms`);
  
  // Cache result if enabled
  if (useCache && cache) {
    const modelIds = activeModels.map(m => m.model);
    const cacheTtlMs = (resolvedConfig.cacheTtlHours || 24) * 60 * 60 * 1000;
    cache.set(prompt, modelIds, JSON.stringify(result), cacheTtlMs);
    console.log('[MoA] Result cached');
  }
  
  return result;
}

/**
 * Call a model using ollama CLI via exec
 */
async function callModelWithOllama(
  model: string,
  prompt: string,
  systemPrompt: string,
  temperature: number,
  timeoutSeconds: number
): Promise<{ content: string; tokens?: { prompt: number; completion: number; total: number } }> {
  try {
    // Build full prompt with system message
    const fullPrompt = `${systemPrompt}\n\n${prompt}`;
    
    // Escape prompt for shell
    const escapedPrompt = fullPrompt.replace(/'/g, "'\\''");
    
    // Run ollama via exec
    const result = await exec({
      command: `ollama run ${model} '${escapedPrompt}'`,
      timeout: timeoutSeconds * 1000,
      pty: false
    });
    
    const output = typeof result === 'string' ? result : (result as any)?.stdout || '';
    const errorOutput = (result as any)?.stderr || '';
    
    if (errorOutput && !output) {
      throw new Error(errorOutput);
    }
    
    // Estimate tokens (rough: 1 token ≈ 4 chars)
    const promptTokens = Math.ceil(fullPrompt.length / 4);
    const completionTokens = Math.ceil(output.length / 4);
    
    return {
      content: output.trim(),
      tokens: {
        prompt: promptTokens,
        completion: completionTokens,
        total: promptTokens + completionTokens
      }
    };
  } catch (error) {
    throw new Error(`ollama call failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Run aggregator model to synthesize responses
 */
async function runAggregator(
  originalPrompt: string,
  responses: ModelResponse[],
  config: MoAConfig
): Promise<{ content: string; model: string; success: boolean; error?: string }> {
  try {
    const aggregatorModel = config.aggregatorModel || responses[0].model;
    
    // Build aggregation prompt
    const aggregationPrompt = buildAggregationPrompt(originalPrompt, responses);
    
    const systemPrompt = config.aggregatorSystemPrompt || 
      `You are synthesizing responses from ${responses.length} AI models.
Your task is to:
1. Identify areas of agreement and disagreement
2. Extract the best insights from each response
3. Resolve contradictions using reasoning
4. Create a comprehensive, accurate final answer

Be thorough but concise. Cite which models provided key insights when relevant.`;
    
    // Call aggregator model
    const result = await callModelWithOllama(
      aggregatorModel,
      aggregationPrompt,
      systemPrompt,
      0.7, // Fixed temperature for aggregator
      config.timeoutSeconds || 120
    );
    
    return {
      content: result.content,
      model: aggregatorModel,
      success: true
    };
  } catch (error) {
    return {
      content: '',
      model: config.aggregatorModel || 'unknown',
      success: false,
      error: error instanceof Error ? error.message : 'Aggregation failed'
    };
  }
}

/**
 * Build the aggregation prompt from individual responses
 */
export function buildAggregationPrompt(prompt: string, responses: ModelResponse[]): string {
  const responsesText = responses.map((r, i) => 
    `## Response ${i + 1} (${r.model})\n${r.content}`
  ).join('\n\n');
  
  return `Original Prompt:
${prompt}

---

I received ${responses.length} different responses from AI models. Please synthesize them into one comprehensive answer.

${responsesText}

---

Please provide your synthesized response, incorporating the best insights from all models.`;
}

/**
 * Save deliberation trace to JSONL file
 */
async function saveTrace(trace: MoATrace, tracePath?: string): Promise<void> {
  const filePath = tracePath || '/workspace/logs/moa-traces.jsonl';
  const dir = path.dirname(filePath);
  
  // Ensure directory exists
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  // Append to file
  const line = JSON.stringify(trace) + '\n';
  fs.appendFileSync(filePath, line, 'utf-8');
  
  console.log(`[MoA] Trace saved to ${filePath}`);
}

/**
 * Get statistics from a completed MoA run
 */
export function getMoAStats(result: AggregatedResponse): {
  totalModels: number;
  successfulModels: number;
  failedModels: number;
  avgDurationMs: number;
  avgTokens: number;
  aggregatorDurationMs: number;
  totalDurationMs: number;
} {
  const successful = result.individualResponses.filter(r => r.success);
  const failed = result.individualResponses.filter(r => !r.success);
  
  const avgDuration = successful.reduce((sum, r) => sum + r.durationMs, 0) / successful.length || 0;
  const avgTokens = successful.reduce((sum, r) => sum + (r.tokens?.total || 0), 0) / successful.length || 0;
  
  const individualTotalDuration = result.individualResponses.reduce((sum, r) => sum + r.durationMs, 0);
  const aggregatorDuration = result.durationMs - individualTotalDuration;
  
  return {
    totalModels: result.individualResponses.length,
    successfulModels: successful.length,
    failedModels: failed.length,
    avgDurationMs: Math.round(avgDuration),
    avgTokens: Math.round(avgTokens),
    aggregatorDurationMs: Math.round(aggregatorDuration),
    totalDurationMs: result.durationMs
  };
}

/**
 * Load traces from JSONL file
 */
export function loadTraces(tracePath?: string): MoATrace[] {
  const filePath = tracePath || '/workspace/logs/moa-traces.jsonl';
  
  if (!fs.existsSync(filePath)) {
    return [];
  }
  
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.trim().split('\n').filter(line => line.length > 0);
  
  return lines.map(line => JSON.parse(line) as MoATrace);
}

/**
 * Get recent traces (last N entries)
 */
export function getRecentTraces(count: number = 10, tracePath?: string): MoATrace[] {
  const traces = loadTraces(tracePath);
  return traces.slice(-count);
}

/**
 * Create MoA instance with custom cache configuration
 */
export function createMoAWithCache(config: CacheConfig = {}): {
  mixtureOfAgents: (prompt: string, moaConfig?: MoAConfig | string) => Promise<AggregatedResponse>;
  getCacheStats: () => CacheStats;
  clearCache: () => void;
  pruneCache: () => number;
} {
  const cache = new MoACache(config);
  
  return {
    mixtureOfAgents: (prompt: string, moaConfig?: MoAConfig | string) => 
      mixtureOfAgents(prompt, moaConfig, cache),
    
    getCacheStats: () => cache.getStats(),
    
    clearCache: () => cache.clear(),
    
    pruneCache: () => cache.pruneExpired()
  };
}

// Re-export cache types and classes
export { MoACache, defaultCache } from './cache';
export type { CacheStats, CacheConfig } from './cache';
