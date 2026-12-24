// Explicit opt-in template for the managed GPT-6.3 Astra deployment.
// Apply only after confirming model availability, regional capacity, quota,
// pricing, approval and the impact of creating this new deployment.
// This template does not update, rename, or delete existing deployments.
targetScope = 'resourceGroup'

@minLength(2)
@description('Existing Azure OpenAI account. The account itself is not changed.')
param openAiAccountName string

@minValue(1)
@description('GlobalStandard capacity units for GPT-6.3 Astra. Confirm quota and capacity before deployment.')
param gpt63AstraCapacity int

resource openAiAccount 'Microsoft.CognitiveServices/accounts@2025-06-01' existing = {
  name: openAiAccountName
}

resource gpt63Astra 'Microsoft.CognitiveServices/accounts/deployments@2025-06-01' = {
  parent: openAiAccount
  name: 'gpt-6.3-astra'
  sku: {
    name: 'GlobalStandard'
    capacity: gpt63AstraCapacity
  }
  properties: {
    model: {
      format: 'OpenAI'
      name: 'gpt-6.3-astra'
      version: '2026-12-11'
    }
    raiPolicyName: 'Microsoft.DefaultV2'
    versionUpgradeOption: 'NoAutoUpgrade'
  }
}

output gpt63AstraDeploymentId string = gpt63Astra.id
