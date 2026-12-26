import { clientIp } from './client-ip';

describe('clientIp', () => {
  afterEach(() => delete process.env.CLIENT_IP_HEADER);
  const req = { ip: '10.0.0.1', headers: { 'x-real-ip': '203.0.113.7' } };

  it('ignores the header unless the host is said to set it', () => {
    expect(clientIp(req)).toBe('10.0.0.1');
  });

  it('uses the named header, and the connection when it is missing', () => {
    process.env.CLIENT_IP_HEADER = 'X-Real-IP';
    expect(clientIp(req)).toBe('203.0.113.7');
    expect(clientIp({ ip: '10.0.0.1', headers: {} })).toBe('10.0.0.1');
  });
});
