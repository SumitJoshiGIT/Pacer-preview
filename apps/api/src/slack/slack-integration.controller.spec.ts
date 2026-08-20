// jwt-auth.guard.ts (imported by permissions.guard.ts via requireUserId)
// imports better-auth.instance.ts, which imports the `better-auth` package —
// ESM-only, unparseable by Jest's default CJS transform. Same fix as
// permissions.guard.spec.ts / retrieval.controller.spec.ts.
jest.mock('../auth/better-auth.instance', () => ({
  jwksUrl: 'https://example.com/api/v1/auth/jwks'
}));

import { SlackIntegrationController } from './slack-integration.controller';
import { SlackService } from './slack.service';

describe('SlackIntegrationController', () => {
  const buildInstallUrl = jest.fn();
  const bindChannel = jest.fn();
  const getConnection = jest.fn();
  let controller: SlackIntegrationController;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new SlackIntegrationController({ buildInstallUrl, bindChannel, getConnection } as unknown as SlackService);
  });

  it('getInstallUrl wraps the service result in { url }', () => {
    buildInstallUrl.mockReturnValue('https://slack.com/oauth/v2/authorize?state=abc');
    expect(controller.getInstallUrl('project-1')).toEqual({ url: 'https://slack.com/oauth/v2/authorize?state=abc' });
    expect(buildInstallUrl).toHaveBeenCalledWith('project-1');
  });

  it('bindChannel delegates to the service and returns { bound: true }', async () => {
    bindChannel.mockResolvedValue(undefined);
    await expect(controller.bindChannel('project-1', { channelId: 'C1' })).resolves.toEqual({ bound: true });
    expect(bindChannel).toHaveBeenCalledWith('project-1', 'C1');
  });

  it('getConnection delegates to the service', () => {
    getConnection.mockReturnValue({ connected: false });
    expect(controller.getConnection('project-1')).toEqual({ connected: false });
    expect(getConnection).toHaveBeenCalledWith('project-1');
  });
});
