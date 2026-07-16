/**
 * Production Usage Examples for MoA Deliberation
 * 
 * Demonstrates real-world patterns and best practices
 */

import { 
  mixtureOfAgents, 
  getMoAStats, 
  MOA_PRESETS,
  createMoAWithCache,
  getRecentTraces
} from '../src/moa';

// ============================================================================
// Example 1: Basic Usage with Caching
// ============================================================================

async function example1_BasicWithCaching() {
  console.log('='.repeat(60));
  console.log('Example 1: Basic Usage with Response Caching');
  console.log('='.repeat(60));
  
  // Create MoA with cache enabled (24-hour TTL)
  const moa = createMoAWithCache({
    cachePath: '/workspace/logs/moa-cache.json',
    defaultTtlHours: 24,
    maxEntries: 1000
  });
  
  const prompt = 'Explain the difference between REST and GraphQL';
  
  // First call - cache miss
  console.log('\n📞 First call (cache miss)...');
  const result1 = await moa.mixtureOfAgents(prompt, 'balanced');
  console.log(`✅ Response in ${result1.durationMs}ms`);
  
  // Second call - cache hit (instant!)
  console.log('\n📞 Second call (cache hit)...');
  const result2 = await moa.mixtureOfAgents(prompt, 'balanced');
  console.log(`✅ Response in ${result2.durationMs}ms (cached!)`);
  
  // Show cache stats
  const stats = moa.getCacheStats();
  console.log('\n📊 Cache Statistics:');
  console.log(`  Size: ${stats.size} entries`);
  console.log(`  Hits: ${stats.hits}, Misses: ${stats.misses}`);
  console.log(`  Hit Rate: ${(stats.hitRate * 100).toFixed(1)}%`);
}

// ============================================================================
// Example 2: Code Review Workflow
// ============================================================================

async function example2_CodeReview() {
  console.log('\n' + '='.repeat(60));
  console.log('Example 2: Code Review Workflow');
  console.log('='.repeat(60));
  
  const codeSnippet = `
function authenticate(user, password) {
  if (password === "admin123") {
    return true;
  }
  return false;
}
`;
  
  const prompt = `Review this code for security issues and best practices:\n\`\`\`typescript\n${codeSnippet}\n\`\`\``;
  
  // Use code review preset with trace enabled
  const result = await mixtureOfAgents(prompt, 'codeReview');
  
  if (result.success) {
    console.log('\n🔍 Code Review Summary:\n');
    console.log(result.content);
    
    const stats = getMoAStats(result);
    console.log(`\n📊 Review involved ${stats.successfulModels} models in ${stats.totalDurationMs}ms`);
  }
}

// ============================================================================
// Example 3: High-Stakes Decision Making
// ============================================================================

async function example3_HighStakesDecision() {
  console.log('\n' + '='.repeat(60));
  console.log('Example 3: High-Stakes Decision (Quality Preset)');
  console.log('='.repeat(60));
  
  const prompt = `Should we migrate our monolithic application to microservices? 
Consider factors like team size (15 engineers), current scale (100k users), 
and growth projections (3x next year). Provide a detailed recommendation.`;
  
  // Use quality preset with trace persistence
  const result = await mixtureOfAgents(prompt, {
    ...MOA_PRESETS.quality,
    saveTrace: true,
    enableCache: true,
    cacheTtlHours: 72 // Cache for 3 days for important decisions
  });
  
  if (result.success) {
    console.log('\n💡 Recommendation:\n');
    console.log(result.content);
    
    // Save trace is automatic when enabled
    console.log('\n✓ Deliberation trace saved for audit');
  }
}

// ============================================================================
// Example 4: Parallel Batch Processing
// ============================================================================

async function example4_BatchProcessing() {
  console.log('\n' + '='.repeat(60));
  console.log('Example 4: Parallel Batch Processing');
  console.log('='.repeat(60));
  
  const questions = [
    'What is the time complexity of quicksort?',
    'Explain dependency injection',
    'What are ACID properties in databases?',
    'Difference between TCP and UDP'
  ];
  
  console.log(`\n📚 Processing ${questions.length} technical questions...\n`);
  
  // Process all questions in parallel
  const promises = questions.map(async (q, i) => {
    console.log(`[${i + 1}/${questions.length}] Processing: ${q.substring(0, 40)}...`);
    
    const result = await mixtureOfAgents(q, 'speed');
    
    return {
      question: q,
      answer: result.content,
      duration: result.durationMs,
      success: result.success
    };
  });
  
  const results = await Promise.all(promises);
  
  console.log('\n📊 Batch Results:');
  const successful = results.filter(r => r.success);
  console.log(`  Completed: ${successful.length}/${questions.length}`);
  const avgTime = successful.reduce((sum, r) => sum + r.duration, 0) / successful.length;
  console.log(`  Avg Time: ${avgTime.toFixed(0)}ms per question`);
}

// ============================================================================
// Example 5: Custom Model Configuration
// ============================================================================

async function example5_CustomModels() {
  console.log('\n' + '='.repeat(60));
  console.log('Example 5: Custom Model Configuration');
  console.log('='.repeat(60));
  
  const customConfig = {
    models: [
      { 
        model: 'ollama/qwen2.5-coder:7b', 
        weight: 1.2,
        systemPrompt: 'You are a senior software architect. Focus on practical, production-ready advice.'
      },
      { 
        model: 'ollama/mistral-nemo:latest', 
        weight: 0.9,
        systemPrompt: 'You are a technical writer. Ensure clarity and completeness.'
      },
      { 
        model: 'ollama/qwen3.5:cloud', 
        weight: 1.0,
        temperature: 0.8 // More creative responses
      }
    ],
    aggregatorModel: 'ollama/qwen3.5:cloud',
    aggregatorSystemPrompt: 'You are a principal engineer synthesizing expert opinions. Provide actionable, prioritized recommendations.',
    timeoutSeconds: 120,
    enableCache: true,
    cacheTtlHours: 48
  };
  
  const prompt = 'What is the best database schema design for a multi-tenant SaaS application?';
  
  const result = await mixtureOfAgents(prompt, customConfig);
  
  if (result.success) {
    console.log('\n🏗️ Database Design Recommendations:\n');
    console.log(result.content);
    
    const stats = getMoAStats(result);
    console.log(`\n📊 Deliberation stats:`);
    console.log(`  Models: ${stats.successfulModels}/${stats.totalModels}`);
    console.log(`  Duration: ${stats.totalDurationMs}ms`);
    console.log(`  Aggregator time: ${stats.aggregatorDurationMs}ms`);
  }
}

// ============================================================================
// Example 6: Trace Analysis and Audit
// ============================================================================

async function example6_TraceAnalysis() {
  console.log('\n' + '='.repeat(60));
  console.log('Example 6: Trace Analysis and Audit');
  console.log('='.repeat(60));
  
  // Get recent traces
  const traces = getRecentTraces(5);
  
  if (traces.length === 0) {
    console.log('\nℹ️ No traces found yet. Run some deliberations with saveTrace: true');
    return;
  }
  
  console.log(`\n📋 Recent ${traces.length} deliberations:\n`);
  
  traces.forEach((trace, i) => {
    const date = new Date(trace.timestamp).toLocaleString();
    const successCount = trace.responses.filter(r => r.success).length;
    
    console.log(`${i + 1}. ${date}`);
    console.log(`   Prompt: ${trace.prompt.substring(0, 60)}...`);
    console.log(`   Models: ${successCount}/${trace.responses.length} successful`);
    console.log(`   Duration: ${trace.totalDurationMs}ms`);
    console.log();
  });
}

// ============================================================================
// Main Runner
// ============================================================================

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║     MoA Production Usage Examples                       ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');
  
  // Run examples (comment out ones you don't want to run)
  
  await example1_BasicWithCaching();
  // await example2_CodeReview();
  // await example3_HighStakesDecision();
  // await example4_BatchProcessing();
  // await example5_CustomModels();
  // await example6_TraceAnalysis();
  
  console.log('\n✅ Examples complete!\n');
}

// Run examples
main().catch(console.error);
