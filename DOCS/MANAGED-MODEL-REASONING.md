# Managed Model Reasoning Settings

GPT-6.3 Astra is the only managed model. Set a global reasoning effort in the
AI settings popover, then optionally override it for architecture generation,
validation, deployment guidance, or blueprint diagrams.

## Supported Efforts

| Managed model | Default | Supported efforts | API |
|---|---|---|---|
| GPT-6.3 Astra | `low` | `low`, `medium`, `high`, `xhigh`, `max` | Azure OpenAI Responses |

Saved GPT-6.2 Astra, Sol and older managed preferences migrate to GPT-6.3 Astra.
Unsupported saved efforts such as `none` and `minimal` normalize to `low`; explicit
unsupported requests are rejected rather than silently lowered during
dispatch. BYO profiles instead use their configured capabilities, effort, and
output limit.

## Adjusting Settings

Choose **Default** for a feature to inherit the global effort.
Managed preferences persist in browser storage.
Compatible reasoning preferences are preserved during migration. Historical
diagram and review metadata is not rewritten. Reasoning is controlled by the
settings store, not `VITE_REASONING_EFFORT`.

Higher efforts can affect latency and token consumption, but the application
does not guarantee timing, cost, or output quality for any level. Astra uses a
64,000-token output ceiling at `max`, and 32,000 at other efforts.
This includes internal reasoning, not just visible text. Review generated architecture and
deployment guidance before use.

## Request Fidelity

The browser sends requests through `/api/openai`. Astra is bound to its
approved Azure OpenAI deployment and calls `/openai/v1/responses`. Reasoning
uses the Responses API shape:

```json
{
  "reasoning": { "effort": "low" },
  "max_output_tokens": 32000
}
```

Eligible rate-limit retries retain the submitted prompt, deployment, reasoning
effort, and output limit. The application does not silently lower the requested
effort or switch models or API formats to recover an error.

Provider failures, timeouts, budget exhaustion, and incomplete responses are
reported explicitly. Correct configuration and request shape do not by
themselves demonstrate upstream inference availability.

Generation uses [asynchronous jobs](ASYNC-AI-JOBS.md), with separate status and
result requests and a 15-minute processing limit per job. This removes the
former 210-second synchronous deadline without lowering the selected effort.

## References

- [Application setup](../README.md#-getting-started)
- [Server runtime policy](../server/SECURITY.md)
- [Foundry model catalog: version, vision and Responses support](https://ai.azure.com/catalog/models/gpt-6.3-astra)
- [GPT-6.3 Astra fixed reasoning efforts](https://developers.openai.com/api/docs/models/gpt-6.3-astra)
- [Azure OpenAI reasoning models](https://learn.microsoft.com/azure/foundry/openai/how-to/reasoning)
