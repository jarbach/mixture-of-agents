/**
 * Simple Ollama Integration Test
 * 
 * Direct test of ollama CLI integration for MoA
 * Run from: /Users/ocuser/.openclaw/workspace/skills/mixture-of-agents
 */

const { execSync } = require('child_process');

function runOllama(model, prompt) {
  const escapedPrompt = prompt.replace(/'/g, "'\"'\"'");
  const cmd = `ollama run ${model} '${escapedPrompt}'`;
  
  console.log(`Running: ollama run ${model}`);
  const start = Date.now();
  
  try {
    const output = execSync(cmd, { 
      encoding: 'utf8',
      timeout: 60000,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    
    const duration = Date.now() - start;
    return {
      success: true,
      content: output.trim(),
      durationMs: duration,
      model: model
    };
  } catch (error) {
    const duration = Date.now() - start;
    return {
      success: false,
      error: error.message,
      durationMs: duration,
      model: model
    };
  }
}

function testSingleModel() {
  console.log('\n🧪 Testing single model call...\n');
  
  const result = runOllama('qwen2.5-coder:7b', 'What is 2+2? Answer in one word.');
  
  if (result.success) {
    console.log('✅ Model response received!');
    console.log(`Response: ${result.content}`);
    console.log(`Duration: ${result.durationMs}ms`);
    return true;
  } else {
    console.error('❌ Model call failed:', result.error);
    return false;
  }
}

function testMoASimulation() {
  console.log('\n🎯 Simulating MoA deliberation with 2 models...\n');
  
  const prompt = 'What is the capital of France? Answer in one sentence.';
  console.log('Prompt:', prompt);
  
  const models = ['qwen2.5:7b', 'mistral-nemo:latest'];
  const results = [];
  
  console.log('\nRunning models in parallel...\n');
  
  // Run models "in parallel" (sequentially for this test)
  for (const model of models) {
    console.log(`→ Calling ${model}...`);
    const result = runOllama(model, prompt);
    results.push(result);
    
    if (result.success) {
      console.log(`✅ ${model}: ${result.content.substring(0, 100)}... (${result.durationMs}ms)\n`);
    } else {
      console.log(`❌ ${model}: ${result.error}\n`);
    }
  }
  
  // Synthesize (simple concatenation for demo)
  const successful = results.filter(r => r.success);
  console.log('═'.repeat(60));
  console.log('SYNTHESIZED ANSWER (demo - just first response):');
  console.log('═'.repeat(60));
  if (successful.length > 0) {
    console.log(successful[0].content);
  } else {
    console.log('No successful responses');
  }
  console.log('═'.repeat(60));
  
  console.log('\n📊 STATISTICS:');
  console.log(`Successful: ${successful.length}/${models.length}`);
  const avgDuration = successful.reduce((sum, r) => sum + r.durationMs, 0) / successful.length;
  console.log(`Avg Duration: ${avgDuration.toFixed(0)}ms`);
  
  return successful.length > 0;
}

function main() {
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║     Ollama Integration Test for MoA                     ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');
  
  // Test 1: Check ollama
  console.log('🔍 Checking ollama installation...');
  try {
    const version = execSync('ollama --version', { encoding: 'utf8' }).trim();
    console.log('✅ Ollama found:', version);
  } catch (error) {
    console.error('❌ Ollama not found');
    console.log('Install with: brew install ollama');
    return;
  }
  
  // Test 2: Single model
  const singleWorks = testSingleModel();
  if (!singleWorks) {
    console.log('\n❌ Single model test failed.');
    return;
  }
  
  // Test 3: MoA simulation
  const moaWorks = testMoASimulation();
  if (!moaWorks) {
    console.log('\n❌ MoA simulation failed.');
    return;
  }
  
  console.log('\n✅ All integration tests passed!\n');
  console.log('Next step: Run full MoA via OpenClaw runtime:');
  console.log('  openclaw agent --message "Test MoA with speed preset"');
}

main();
