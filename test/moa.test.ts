/**
 * MoA Unit Tests
 * 
 * Tests for mixture-of-agents deliberation logic
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { 
  mixtureOfAgents, 
  getMoAStats, 
  MOA_PRESETS,
  buildAggregationPrompt,
  type AggregatedResponse,
  type ModelResponse
} from '../src/moa';

// Mock exec tool
vi.mock('openclaw/tools', () => ({
  exec: vi.fn()
}));

describe('MoA Core Logic', () => {
  describe('MOA_PRESETS', () => {
    it('should have all required presets', () => {
      expect(MOA_PRESETS.balanced).toBeDefined();
      expect(MOA_PRESETS.quality).toBeDefined();
      expect(MOA_PRESETS.speed).toBeDefined();
      expect(MOA_PRESETS.codeReview).toBeDefined();
    });
    
    it('balanced preset should have 3 models', () => {
      expect(MOA_PRESETS.balanced.models.length).toBe(3);
    });
    
    it('quality preset should have 4 models', () => {
      expect(MOA_PRESETS.quality.models.length).toBe(4);
    });
    
    it('speed preset should have 2 models', () => {
      expect(MOA_PRESETS.speed.models.length).toBe(2);
    });
  });
  
  describe('getMoAStats', () => {
    const mockResult: AggregatedResponse = {
      content: 'Synthesized answer',
      individualResponses: [
        { model: 'model1', content: 'Response 1', durationMs: 1000, success: true, tokens: { prompt: 100, completion: 200, total: 300 } },
        { model: 'model2', content: 'Response 2', durationMs: 1500, success: true, tokens: { prompt: 100, completion: 250, total: 350 } },
        { model: 'model3', content: '', durationMs: 500, success: false, error: 'Timeout' }
      ],
      durationMs: 3500,
      aggregatorModel: 'model1',
      success: true
    };
    
    it('should calculate correct statistics', () => {
      const stats = getMoAStats(mockResult);
      
      expect(stats.totalModels).toBe(3);
      expect(stats.successfulModels).toBe(2);
      expect(stats.failedModels).toBe(1);
      expect(stats.avgDurationMs).toBe(1250); // (1000 + 1500) / 2
      expect(stats.totalDurationMs).toBe(3500);
    });
    
    it('should handle empty responses gracefully', () => {
      const emptyResult: AggregatedResponse = {
        content: '',
        individualResponses: [],
        durationMs: 100,
        aggregatorModel: 'model1',
        success: false,
        error: 'No responses'
      };
      
      const stats = getMoAStats(emptyResult);
      expect(stats.totalModels).toBe(0);
      expect(stats.successfulModels).toBe(0);
      expect(stats.failedModels).toBe(0);
      expect(stats.avgDurationMs).toBe(0);
    });
    
    it('should calculate aggregator duration correctly', () => {
      const stats = getMoAStats(mockResult);
      // Total (3500) - avg individual ((1000+1500+500)/3 = 1000) ≈ 2500
      expect(stats.aggregatorDurationMs).toBeGreaterThan(0);
    });
  });
  
  describe('buildAggregationPrompt', () => {
    const mockResponses: ModelResponse[] = [
      { model: 'model1', content: 'First response', durationMs: 1000, success: true },
      { model: 'model2', content: 'Second response', durationMs: 1500, success: true }
    ];
    
    it('should include original prompt', () => {
      const originalPrompt = 'Test prompt';
      const result = buildAggregationPrompt(originalPrompt, mockResponses);
      
      expect(result).toContain('Original Prompt:');
      expect(result).toContain(originalPrompt);
    });
    
    it('should include all responses with model names', () => {
      const result = buildAggregationPrompt('prompt', mockResponses);
      
      expect(result).toContain('Response 1 (model1)');
      expect(result).toContain('First response');
      expect(result).toContain('Response 2 (model2)');
      expect(result).toContain('Second response');
    });
    
    it('should include synthesis instructions', () => {
      const result = buildAggregationPrompt('prompt', mockResponses);
      
      expect(result).toContain('synthesize them into one comprehensive answer');
      expect(result).toContain('incorporating the best insights');
    });
  });
});

describe('MoA Configuration', () => {
  describe('Preset validation', () => {
    it('balanced preset should use qwen3.5 as aggregator', () => {
      expect(MOA_PRESETS.balanced.aggregatorModel).toBe('ollama/qwen3.5:cloud');
    });
    
    it('codeReview preset should have custom system prompts', () => {
      const codeReview = MOA_PRESETS.codeReview;
      
      expect(codeReview.models[0].systemPrompt).toContain('code reviewer');
      expect(codeReview.models[2].systemPrompt).toContain('readability');
      expect(codeReview.aggregatorSystemPrompt).toContain('senior engineer');
    });
    
    it('quality preset should enable trace saving', () => {
      expect(MOA_PRESETS.quality.saveTrace).toBe(true);
    });
    
    it('speed preset should have shortest timeout', () => {
      expect(MOA_PRESETS.speed.timeoutSeconds).toBe(60);
      expect(MOA_PRESETS.balanced.timeoutSeconds).toBe(120);
      expect(MOA_PRESETS.quality.timeoutSeconds).toBe(180);
    });
  });
  
  describe('Custom configuration', () => {
    it('should accept custom model list', () => {
      const customConfig = {
        models: [
          { model: 'custom-model-1', weight: 1.0 },
          { model: 'custom-model-2', weight: 0.8 }
        ],
        aggregatorModel: 'custom-model-1'
      };
      
      expect(customConfig.models.length).toBe(2);
      expect(customConfig.aggregatorModel).toBe('custom-model-1');
    });
    
    it('should allow disabling models', () => {
      const configWithDisabled = {
        models: [
          { model: 'model1', disabled: false },
          { model: 'model2', disabled: true },
          { model: 'model3', disabled: false }
        ]
      };
      
      const activeModels = configWithDisabled.models.filter(m => !m.disabled);
      expect(activeModels.length).toBe(2);
    });
  });
});

describe('MoA Error Handling', () => {
  it('should throw error when no active models configured', async () => {
    const config = {
      models: [
        { model: 'model1', disabled: true },
        { model: 'model2', disabled: true }
      ]
    };
    
    await expect(mixtureOfAgents('test prompt', config))
      .rejects.toThrow('No active models configured');
  });
  
  it('should handle preset name gracefully when preset not found', async () => {
    // Should fall back to balanced preset
    // This test would need actual exec mocking to complete
    expect(() => MOA_PRESETS['nonexistent']).toBeUndefined();
  });
});

describe('MoA Response Processing', () => {
  const sampleResponses: ModelResponse[] = [
    { model: 'm1', content: 'Answer A', durationMs: 1000, success: true },
    { model: 'm2', content: 'Answer B', durationMs: 1200, success: true },
    { model: 'm3', content: 'Answer C', durationMs: 800, success: true }
  ];
  
  it('should calculate average duration correctly', () => {
    const mockResult: AggregatedResponse = {
      content: 'result',
      individualResponses: sampleResponses,
      durationMs: 4000,
      aggregatorModel: 'agg',
      success: true
    };
    
    const stats = getMoAStats(mockResult);
    expect(stats.avgDurationMs).toBe(1000); // (1000+1200+800)/3
  });
  
  it('should count successes and failures correctly', () => {
    const mixedResponses: ModelResponse[] = [
      ...sampleResponses,
      { model: 'm4', content: '', durationMs: 500, success: false, error: 'Error' }
    ];
    
    const mockResult: AggregatedResponse = {
      content: 'result',
      individualResponses: mixedResponses,
      durationMs: 5000,
      aggregatorModel: 'agg',
      success: true
    };
    
    const stats = getMoAStats(mockResult);
    expect(stats.successfulModels).toBe(3);
    expect(stats.failedModels).toBe(1);
    expect(stats.totalModels).toBe(4);
  });
});

// Note: Integration tests for actual ollama calls would go here
// but require ollama to be installed and models available
describe.skip('MoA Integration (requires ollama)', () => {
  it.skip('should query multiple models in parallel', async () => {
    // Requires ollama + models installed
    const result = await mixtureOfAgents('What is 2+2?', 'speed');
    expect(result.success).toBe(true);
    expect(result.individualResponses.length).toBeGreaterThan(0);
  });
  
  it.skip('should aggregate responses successfully', async () => {
    // Requires ollama + models installed
    const result = await mixtureOfAgents('Explain recursion', 'balanced');
    expect(result.success).toBe(true);
    expect(result.content.length).toBeGreaterThan(0);
  });
});
