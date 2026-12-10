export interface DeploymentSource {
  ref?: string;
  repository?: string;
  expectedCommit?: string;
  checkedOutCommit?: string;
  token?: string;
}

export function verifyDeploymentSource(
  source: DeploymentSource,
  fetchMain?: typeof fetch,
  allowSuperseded?: false,
): Promise<string>;
export function verifyDeploymentSource(
  source: DeploymentSource,
  fetchMain: typeof fetch,
  allowSuperseded: true,
): Promise<string | null>;
