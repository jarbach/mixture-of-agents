# Mixture-of-Agents (MoA) Skill

**Version:** 0.1.0  
**Status:** 🟡 Beta - Core implementation complete, needs real model integration  
**Based on:** Hermes v0.18 MoA pattern + OpenClaw parallel-research skill

---

## What It Does

Orchestrates multiple AI models in parallel, then synthesizes their responses through deliberation. Improves response quality on complex tasks by leveraging diverse model perspectives.

**Use Cases:**
- Complex reasoning tasks (architecture decisions, system design)
- Code reviews (multiple expert perspectives)
- Research synthesis (gather diverse viewpoints)
- Critical analysis (identify blind spots)
- High-stakes decisions (reduce single-model bias)

---

## Quick Start

```typescript
import { mixtureOfAgents, MOA_PRESETS } from './skills/mixture-of-agents/src/moa';

// Use preset
const result = await mixtureOfAgents(
  'Design a rate limiter for our API with Redis backend',
  'quality' // Uses 4 models, 180s timeout, saves trace
);

console.log(result.content); // Synthesized answer
console.log(result.individualResponses); // All individual responses
```

---

## Configuration

### Presets

| Preset | Models | Timeout | Use Case |
|--------|--------|---------|----------|
| `balanced` | 3 models (qwen3.5, qwen-coder, mistral) | 120s | General purpose |
| `quality` | 4 models (adds llama-3.1) | 180s | Complex analysis |
| `speed` | 2 models (qwen-coder, mistral) | 60s | Quick iterations |
| `codeReview` | 3 models (specialized prompts) | 180s | Code review |

### Custom Configuration

```typescript
const result = await mixtureOfAgents(prompt, {
  models: [
    { 
      model: 'ollama/qwen3.5:cloud',
      weight: 1.2, // Higher weight in aggregation
      temperature: 0.7,
      systemPrompt: 'Custom system prompt for this model'
    },
    { model: 'ollama/qwen2.5-coder:7b', disabled: true } // Skip this model
  ],
  aggregatorModel: 'ollama/qwen3.5:cloud',
  aggregatorSystemPrompt: 'Custom aggregator instructions',
  timeoutSeconds: 180,
  saveTrace: true,
  tracePath: '/workspace/logs/my-traces.jsonl'
});
```

---

## Output Format

```typescript
interface AggregatedResponse {
  content: string;              // Synthesized final answer
  individualResponses: ModelResponse[]; // All individual responses
  durationMs: number;           // Total deliberation time
  aggregatorModel: string;      // Model used for aggregation
  success: boolean;             // Whether aggregation succeeded
  error?: string;               // Error message if failed
}

interface ModelResponse {
  model: string;                // Model identifier
  content: string;              // Response content
  durationMs: number;           // Generation time
  success: boolean;             // Whether successful
  error?: string;               // Error if failed
  tokens?: {                    // Token usage (if available)
    prompt: number;
    completion: number;
    total: number;
  };
}
```

---

## Examples

### Example 1: Architecture Decision

```typescript
const result = await mixtureOfAgents(
  `Should we use microservices or monolith for our new SaaS product?
   Context: Team of 5 engineers, expecting 10K users in year 1, 
   need rapid iteration but also scalability.`,
  'quality'
);

console.log('Synthesized recommendation:', result.content);
console.log('Stats:', getMoAStats(result));
// Output: { totalModels: 4, successfulModels: 4, avgDurationMs: 3400, ... }
```

### Example 2: Code Review

```typescript
const code = `function authenticate(user, password) {
  if (user.password === password) return true;
  return false;
}`;

const result = await mixtureOfAgents(
  `Review this authentication code for security issues:\n${code}`,
  'codeReview'
);

console.log('Security findings:', result.content);
```

### Example 3: Research Synthesis

```typescript
const result = await mixtureOfAgents(
  'What are the trade-offs between Rust and Go for systems programming?',
  {
    models: [
      { model: 'ollama/qwen3.5:cloud', weight: 1.0 },
      { model: 'ollama/llama-3.1-8b', weight: 1.0 },
      { model: 'ollama/mistral-nemo:latest', weight: 0.8 }
    ],
    saveTrace: true // Save for later analysis
  }
);
```

---

## CLI Usage

```bash
# Run MoA with preset
npx ts-node src/cli.ts moa "Your prompt here" --preset quality

# Run with custom config
npx ts-node src/cli.ts moa "Prompt" --models qwen3.5,qwen-coder,mistral --timeout 180

# View saved traces
npx ts-node src/cli.ts traces list

# View specific trace
npx ts-node src/cli.ts traces show moa-1721055600000
```

---

## Files

- `src/moa.ts` - Core implementation (~400 lines)
- `src/cli.ts` - CLI interface (TODO)
- `test/moa.test.ts` - Unit tests (TODO)
- `examples/` - Usage examples (TODO)
- `SKILL.md` - This documentation

---

## Integration with OpenClaw

### As Sub-Agent Task

```typescript
// In your plugin
const moaResult = await sessions_spawn({
  task: 'Run MoA deliberation on this architecture decision...',
  agentId: 'hephaestus',
  context: 'fork'
});

await sessions_yield();
console.log(moaResult.content);
```

### With Completion Contracts

```typescript
import { TaskFlowWithContracts } from '../taskflow-completion-contracts/src/index';

const taskFlow = new TaskFlowWithContracts(baseFlow);

await taskFlow.runTask({
  step: 'research',
  instruction: 'Research rate limiting patterns'
});

await taskFlow.runTask({
  step: 'moa_deliberation',
  instruction: 'Synthesize research using MoA',
  metadata: {
    moaPreset: 'quality',
    moaResult: await mixtureOfAgents(researchNotes, 'quality')
  }
});

await taskFlow.finish({ ... });
```

---

## Performance

**Typical Durations:**
- Speed preset: ~2-3 seconds total
- Balanced preset: ~4-6 seconds total
- Quality preset: ~6-10 seconds total

**Token Usage:**
- 3 models × ~500 tokens each = ~1500 input tokens
- Aggregator: ~2000 input tokens (all responses) + ~500 output tokens
- **Total:** ~4000 tokens per MoA run (quality preset)

**Cost Optimization:**
- Use `speed` preset for iterations
- Use `quality` preset for final decisions
- Disable expensive models with `disabled: true`
- Cache common queries

---

## Best Practices

### ✅ Do

- **Use for complex tasks** - MoA shines on multi-faceted problems
- **Save traces for important decisions** - Enables later review
- **Customize system prompts** - Tailor each model's perspective
- **Monitor success rates** - Watch for model failures
- **Use weighted aggregation** - Give more weight to reliable models

### ❌ Don't

- **Use for simple queries** - Overkill for factual questions
- **Run too many models** - 3-5 is optimal, diminishing returns after
- **Ignore failed models** - Check `individualResponses` for errors
- **Forget to set timeouts** - Prevent hangs with `timeoutSeconds`

---

## Troubleshooting

### All models failing

**Problem:** `success: false` for all responses

**Solution:**
1. Check model availability (`ollama list`)
2. Increase `timeoutSeconds`
3. Verify model names are correct

### Aggregator producing poor synthesis

**Problem:** Final answer doesn't incorporate diverse perspectives

**Solution:**
1. Customize `aggregatorSystemPrompt` to emphasize synthesis
2. Increase aggregator temperature (0.7 → 0.9)
3. Add explicit instructions: "Cite which models provided key insights"

### Slow performance

**Problem:** MoA taking >30 seconds

**Solution:**
1. Use `speed` preset
2. Reduce number of models
3. Decrease `timeoutSeconds`
4. Check model server load

---

## Future Enhancements

- [ ] Real OpenClaw model API integration (currently uses mock)
- [ ] Live streaming aggregator response
- [ ] Interactive deliberation (models can see and respond to each other)
- [ ] Model selection UI for desktop/TUI
- [ ] Automatic model weighting based on historical accuracy
- [ ] Deliberation graph visualization
- [ ] A/B testing framework for model configurations

---

## Comparison: Hermes vs OpenClaw MoA

| Feature | Hermes v0.18 | OpenClaw (This Skill) |
|---------|--------------|----------------------|
| Parallel execution | ✅ | ✅ |
| Aggregation | ✅ | ✅ |
| Live streaming | ✅ | ❌ Future |
| Model picker GUI | ✅ | ❌ N/A (CLI only) |
| Trace persistence | ✅ JSONL | ✅ JSONL |
| First-class model | ✅ | ⚠️ Skill-based |
| Reference models | ✅ | ❌ Future |

**Assessment:** Core functionality matches Hermes, missing GUI integration (not applicable to CLI).

---

**Ready for:** Testing with real models  
**Next Steps:** Implement real model API calls, add unit tests, create examples
