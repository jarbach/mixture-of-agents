/**
 * Basic MoA Example
 * 
 * Demonstrates simple usage of mixture-of-agents deliberation
 */

import { mixtureOfAgents, getMoAStats, MOA_PRESETS } from '../src/moa';

async function main() {
  console.log('=== Mixture-of-Agents Basic Example ===\n');
  
  const prompt = `What are the key considerations when designing a rate limiter for a high-traffic API?
  
Please cover:
1. Algorithm choice (token bucket, sliding window, etc.)
2. Storage backend (Redis, in-memory, etc.)
3. Distributed vs single-instance
4. Edge cases and failure modes`;

  console.log('Prompt:', prompt);
  console.log('\nUsing "balanced" preset (3 models, 120s timeout)...\n');
  
  try {
    // Run MoA with balanced preset
    const result = await mixtureOfAgents(prompt, 'balanced');
    
    if (!result.success) {
      console.error('❌ MoA failed:', result.error);
      return;
    }
    
    console.log('\n✅ Deliberation Complete!\n');
    console.log('=== SYNTHESIZED ANSWER ===\n');
    console.log(result.content);
    
    console.log('\n\n=== STATISTICS ===\n');
    const stats = getMoAStats(result);
    console.log(`Total Models: ${stats.totalModels}`);
    console.log(`Successful: ${stats.successfulModels}`);
    console.log(`Failed: ${stats.failedModels}`);
    console.log(`Avg Response Time: ${stats.avgDurationMs}ms`);
    console.log(`Avg Tokens: ${stats.avgTokens}`);
    console.log(`Aggregator Time: ${stats.aggregatorDurationMs}ms`);
    console.log(`Total Duration: ${stats.totalDurationMs}ms`);
    
    console.log('\n\n=== INDIVIDUAL RESPONSES ===\n');
    result.individualResponses.forEach((resp, i) => {
      console.log(`--- Model ${i + 1}: ${resp.model} ---`);
      console.log(`Status: ${resp.success ? '✅' : '❌'} | Duration: ${resp.durationMs}ms`);
      if (resp.error) {
        console.log(`Error: ${resp.error}`);
      } else {
        console.log(`Content (first 200 chars): ${resp.content.substring(0, 200)}...`);
      }
      console.log();
    });
    
  } catch (error) {
    console.error('❌ Error running MoA:', error instanceof Error ? error.message : error);
  }
}

// Run example
main().catch(console.error);
