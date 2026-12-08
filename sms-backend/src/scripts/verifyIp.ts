import { getOutboundIp } from '../services/ipVerifier.js';

async function main() {
  console.log('------------------------------------------------------------');
  console.log('MileMarket SMS Proxy - Outbound IPv4 Verification Utility');
  console.log('------------------------------------------------------------');
  console.log('Querying authoritative IP reflectors...');

  const result = await getOutboundIp(true);

  console.log(`Outbound IPv4:     ${result.outboundIp}`);
  console.log(`Is Valid IPv4:     ${result.isIpv4 ? 'YES' : 'NO'}`);
  console.log(`Verified At:       ${result.verifiedAt}`);
  console.log(`Source Reflector:  ${result.sourceReflector}`);
  if (result.error) {
    console.error(`Error:             ${result.error}`);
  }

  console.log('------------------------------------------------------------');
  console.log('ACTION REQUIRED:');
  console.log(`Log in to your SMS provider dashboard (e.g. Beem Africa, NextSMS)`);
  console.log(`and whitelist: ${result.outboundIp}`);
  console.log('------------------------------------------------------------');
}

main().catch(err => {
  console.error('Failed to verify outbound IP:', err);
  process.exit(1);
});
