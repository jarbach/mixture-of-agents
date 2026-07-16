# MoA Integration Test Plan

**Status:** Ready for manual testing in OpenClaw session  
**Prerequisites:** ollama installed + models pulled

---

## Quick Start Test

### 1. Verify Ollama Installation

```bash
# Check ollama is running
ollama list

# If empty or error, install and pull models:
brew install ollama
ollama serve  # In background terminal
ollama pull qwen2.5-coder:7b
ollama pull mistral-nemo:latest
```

### 2. Test from OpenClaw Session

Create a test plugin or run in agent session:

```typescript
// In an OpenClaw plugin or skill
import { exec } from 'openclaw/tools';

async function testMoA() {
  console.log('Testing MoA with real models...\n');
  
  // Test 1: Single model call
  const result1 = await exec({
    command: "ollama run qwen2.5-coder:7b 'What is 2+2? Answer briefly.'",
    timeout: 60000,
    pty: false
  });
  
  console.log('Model 1 response:', result1);
  
  // Test 2: Second model
  const result2 = await exec({
    command: "ollama run mistral-nemo:latest 'What is 2+2? Answer briefly.'",
    timeout: 60000,
    pty: false
  });
  
  console.log('Model 2 response:', result2);
  
  console.log('\n✅ Both models responded! MoA ready.');
}

testMoA();
```

### 3. Full MoA Test (Once Integration Complete)

```typescript
import { mixtureOfAgents, getMoAStats } from './skills/mixture-of-agents/src/moa';

async function fullTest() {
  const prompt = 'What are the pros and cons of TypeScript vs JavaScript?';
  
  console.log('Running MoA deliberation...\n');
  
  const result = await mixtureOfAgents(prompt, 'speed'); // 2 models
  
  if (!result.success) {
    console.error('❌ Failed:', result.error);
    return;
  }
  
  console.log('\n✅ SYNTHESIZED ANSWER:\n');
  console.log(result.content);
  
  console.log('\n📊 STATISTICS:\n');
  const stats = getMoAStats(result);
  console.log(`Models: ${stats.successfulModels}/${stats.totalModels}`);
  console.log(`Duration: ${stats.totalDurationMs}ms`);
  console.log(`Avg Response: ${stats.avgDurationMs}ms`);
}

fullTest();
```

---

## Manual Test Checklist

### Prerequisites
- [ ] ollama installed (`brew install ollama`)
- [ ] ollama running (`ollama serve` in background)
- [ ] Models pulled:
  - [ ] `qwen2.5-coder:7b`
  - [ ] `mistral-nemo:latest`
  - [ ] `qwen3.5:cloud` (if available)
  - [ ] `llama-3.1-8b` (optional)

### Basic Tests
- [ ] Single model responds via ollama CLI
- [ ] Multiple models respond in parallel
- [ ] Aggregator synthesizes responses
- [ ] Statistics are calculated correctly

### Integration Tests
- [ ] Works from OpenClaw plugin context
- [ ] Works from OpenClaw skill context
- [ ] Trace persistence saves to `/workspace/logs/moa-traces.jsonl`
- [ ] Traces can be loaded with `getRecentTraces()`

### Preset Tests
- [ ] `speed` preset (2 models, 60s)
- [ ] `balanced` preset (3 models, 120s)
- [ ] `quality` preset (4 models, 180s, saves trace)
- [ ] `codeReview` preset (specialized prompts)

---

## Expected Performance

| Preset | Models | Est. Duration | Use Case |
|--------|--------|---------------|----------|
| Speed | 2 | ~5-10s | Quick iterations |
| Balanced | 3 | ~10-15s | General purpose |
| Quality | 4 | ~15-25s | Complex analysis |
| Code Review | 3 | ~10-20s | Code review |

*Assumes local models. Cloud models will be slower.*

---

## Troubleshooting

### "ollama: command not found"
```bash
brew install ollama
```

### "connection refused" error
```bash
# Start ollama server
ollama serve
```

### "model not found" error
```bash
ollama pull qwen2.5-coder:7b
ollama pull mistral-nemo:latest
```

### Timeout errors
Increase timeout in config:
```typescript
const result = await mixtureOfAgents(prompt, {
  ...MOA_PRESETS.balanced,
  timeoutSeconds: 300 // 5 minutes
});
```

### No output from exec
Check if OpenClaw has exec permissions. May need to run in agent session instead of plugin context.

---

## Next Steps After Testing

1. ✅ Verify basic ollama integration works
2. ✅ Test parallel execution (2+ models simultaneously)
3. ✅ Validate aggregator synthesis
4. ✅ Confirm trace persistence
5. ✅ Test all presets
6. 📝 Document any issues or improvements needed
7. 📝 Create additional examples based on learnings

---

**Last Updated:** 2026-07-15 14:50 PDT  
**Status:** Ready for manual testing
